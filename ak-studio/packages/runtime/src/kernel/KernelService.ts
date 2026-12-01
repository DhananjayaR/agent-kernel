// KernelService (P2 spec 2.4 and 2.5; P2-plan Task 9, rulings 10, 11 and 15): which OAK version an open project uses,
// where that answer came from, its Python and frameworks, and the pieces of its agentkernel line an upgrade command
// keeps (kernel-catalog's upgradeCommand builds the command, for any `since`). Browser-safe, like the
// rest of packages/runtime, so the desktop app and the browser's mock serve it alike; ../features.ts lists its
// factory and hands `resolve` to ProjectService as `project.open`'s version step.
//
// `resolve` answers fast first, then with the truth (ruling 15); the fast answer is only for the first resolve after the
// project opens. A re-resolve (after an edit, or a `kernel.resolve` job) publishes none: the last final answer
// (version, source, installed, read-only) stands until the re-resolve's own final answer, and still stands when it is
// cancelled or fails (P2 Task 15 fix round 1). It reads `pyproject.toml` and `uv.lock` through the
// scope's ProjectFs (milliseconds) and publishes that answer; then it runs the project's own interpreter
// (`.venv/bin/python -I -c PROBE_SCRIPT`, `.venv\Scripts\python.exe` on Windows; never `uv run`, `uv sync` or pip)
// through CommandRunner, visibly, with a 15-second limit, and publishes again. The final precedence is the spec's:
// the installed package, then `uv.lock`, then the constraint's lower bound. An interpreter that is not there, exits
// with an error, is stopped, or prints nothing usable gives no answer, and the lock or constraint stands (but see
// `readOnly` below for one that answered before). A `pyproject.toml` that cannot be read or parsed is `unknown`
// naming the file, the interpreter is not asked, and what the environment said last is kept.
//
// Each answer is published three ways: into the capability checker (gates compare `gateVersion`), into the scope's
// `readOnly` flag (ruling 11), and as `domain.changed` for `kernel` with the project's id. Any answer below the
// floor raises `readOnly`; only a final answer (the interpreter was asked and answered, or there is none and the
// lock or constraint stands) lowers it. An interpreter that is there but gives no answer, after one that answered
// with an installed version, lowers nothing: the installed package has not changed because it could not be read
// this time. Resolves of one project run one at a time (P2 Task 10), whoever starts them, and a listener
// (ProjectService) hears each reading. The fast answer, an `unknown` one and a resolve cancelled mid-probe never
// lower it either, so an installed version below the floor is never left writable by a lock that says otherwise.
// `kernel.version` answers the last one (`resolving` before the first). When the project's scope is disposed its
// answer is forgotten and the checker cleared.
import type {
	HandlerInputOf,
	JobResultOf,
	KernelReading,
	KernelVersionState,
	Operations,
	ProjectId,
	PythonEnvironment,
	RecentVersionNote,
} from "@ak-studio/contract";
import {
	effectiveVersion,
	FLOOR,
	KNOWN_UP_TO,
	lowerBound,
	parseVersion,
	supportOf,
	upgradeDependency,
} from "@ak-studio/kernel-catalog";
import type { CommandResult } from "../commands/CommandRunner";
import type { FeatureDeps, FeatureService } from "../features";
import type { JobContext } from "../jobs";
import type { ProjectFs } from "../ports/projectFs";
import type { RequestRegistrar } from "../registry";
import type { ProjectScope } from "../scope";
import { readLockedVersion } from "./lockfile";
import { PROBE_SCRIPT, type ProbeAnswer, parseProbe } from "./probe";
import { type Dependency, parseRequirement, readDependency } from "./pyproject";
import { kernelStrings } from "./strings";

/** How long the project's interpreter may take to answer (ruling 15). */
export const PROBE_TIMEOUT_MS = 15_000;

/** The largest `pyproject.toml` read; a bigger one reads as unreadable. */
const MAX_PYPROJECT_BYTES = 1024 * 1024;
/** The largest `uv.lock` read; a bigger one is passed over (the constraint answers). */
const MAX_LOCK_BYTES = 16 * 1024 * 1024;

/** What the project's files say, or that `pyproject.toml` cannot be read. */
type Files =
	| { unreadable: true }
	| { unreadable: false; dependency?: Dependency; locked?: string };

/** What the interpreter said: whether there is one that answered, and its answer. */
interface Probe {
	environment: PythonEnvironment;
	answer?: ProbeAnswer;
}

/** The interpreter of the project's `.venv`, as an absolute path on the app's platform. */
export function interpreterOf(root: string, platform: string): string {
	const windows = platform === "win32";
	const separator = windows ? "\\" : "/";
	const tail = windows ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";
	return root.endsWith(separator)
		? `${root}${tail}`
		: `${root}${separator}${tail}`;
}

/**
 * What the recent-projects list keeps of a reading: the version shown, a note (read-only below the floor, then newer
 * than the Studio knows, then not installed), the constraint's text when the version came from it alone, and the
 * installed frameworks. Nothing but frameworks when unknown.
 */
export function recentVersionOf(reading: KernelReading): {
	version?: string;
	versionNote?: RecentVersionNote;
	constraint?: string;
	frameworks: string[];
} {
	const frameworks = [...reading.frameworks];
	const state = reading.version;
	if (state.state !== "resolved") return { frameworks };
	const note: RecentVersionNote | undefined =
		state.support === "belowFloor"
			? "readOnly"
			: state.support === "newer"
				? "newer"
				: state.installed
					? undefined
					: "notInstalled";
	return {
		version: state.version,
		...(note === undefined ? {} : { versionNote: note }),
		// From the constraint alone, its text (">=0.10") says what the lower bound cannot.
		...(state.source === "constraint" && state.constraint !== undefined
			? { constraint: state.constraint }
			: {}),
		frameworks,
	};
}

/**
 * Hears each reading KernelService publishes for a project: `settled` is true for the last one of a resolve (the
 * environment's answer, or an unreadable `pyproject.toml`), false for the fast answer before it.
 */
export type ReadingListener = (
	projectId: ProjectId,
	reading: KernelReading,
	settled: boolean,
) => void;

export class KernelService implements FeatureService {
	readonly #deps: FeatureDeps;
	/** Each open project's last reading. */
	readonly #readings = new Map<ProjectId, KernelReading>();
	/** The projects whose last reading came from a resolve that ended (a final answer, or an unreadable file). */
	readonly #settled = new Set<ProjectId>();
	/**
	 * The projects whose interpreter last answered with an installed version: a probe that then fails, times out or
	 * prints nothing usable leaves `readOnly` as it was (the installed package has not changed), rather than letting
	 * the lock lower it. Cleared by an answer with no installed version, by no interpreter, and when the scope is
	 * disposed.
	 */
	readonly #installedSeen = new Set<ProjectId>();
	/** The scopes whose disposal already forgets their reading. */
	readonly #watched = new WeakSet<ProjectScope>();
	/** Each project's resolves, one at a time: settles when the last one queued has ended. */
	readonly #lanes = new Map<ProjectId, Promise<void>>();
	#listener: ReadingListener = () => {};

	constructor(deps: FeatureDeps) {
		this.#deps = deps;
	}

	/** Sets who hears each reading as it is published (ProjectService's file-sync state; wired in ../features.ts). */
	onReading(listener: ReadingListener): void {
		this.#listener = listener;
	}

	/** Answers `kernel.version` for an open project (`project.notOpen` otherwise): the last reading, or resolving. */
	version({
		projectId,
	}: HandlerInputOf<Operations["kernel.version"]>): KernelReading {
		this.#deps.scopes.require(projectId);
		return copyOf(this.#readings.get(projectId) ?? RESOLVING);
	}

	/**
	 * Finds the OAK version of the open project `projectId` (ruling 15): publishes the answer of `uv.lock` and
	 * `pyproject.toml`, then the environment's, and answers the last. With a job's `ctx` the interpreter runs as the
	 * job's command (stopped with it, and a cancel ends the job); without one it runs as the project's own.
	 * Resolves of one project run one at a time, whoever asks (`project.open`'s step, a `kernel.resolve` job): a
	 * second waits for the first to end, so an older answer is never published after a newer one. A job cancelled
	 * while it waits ends cancelled and runs nothing.
	 */
	async resolve(
		projectId: ProjectId,
		ctx?: JobContext,
	): Promise<KernelReading> {
		this.#deps.scopes.require(projectId);
		const before = this.#lanes.get(projectId) ?? Promise.resolve();
		let done: () => void = () => {};
		const mine = new Promise<void>((resolve) => {
			done = resolve;
		});
		const tail = Promise.all([before, mine]).then(() => {});
		this.#lanes.set(projectId, tail);
		void tail.then(() => {
			if (this.#lanes.get(projectId) === tail) this.#lanes.delete(projectId);
		});
		try {
			await turn(before, ctx?.signal);
			if (ctx?.signal.aborted) ctx.cancel();
			return await this.#resolve(projectId, ctx);
		} finally {
			done();
		}
	}

	/** One resolve, once it is this project's turn. */
	async #resolve(
		projectId: ProjectId,
		ctx: JobContext | undefined,
	): Promise<KernelReading> {
		// Asked again: the project may have closed while this resolve waited its turn.
		const scope = this.#deps.scopes.require(projectId);
		this.#forgetOnDispose(scope);
		const previous = this.#readings.get(projectId) ?? RESOLVING;
		const files = await readFiles(scope.fs);
		if (files.unreadable) {
			const reading: KernelReading = {
				...previous,
				version: unknown(
					"unreadable",
					kernelStrings.reasons.unreadable("pyproject.toml"),
				),
			};
			this.#publish(scope, reading, "raiseOnly", true);
			return copyOf(reading);
		}
		// The line's pieces an upgrade command keeps, filtered here so only safe text crosses the bridge.
		const dependency =
			files.dependency === undefined
				? undefined
				: upgradeDependency(
						files.dependency.extras,
						parseRequirement(files.dependency.line)?.marker,
					);
		const base = {
			extras: [...(files.dependency?.extras ?? [])],
			...(dependency === undefined ? {} : { dependency }),
			knownUpTo: KNOWN_UP_TO,
			floor: FLOOR,
		};
		if (this.#settled.has(projectId)) {
			// A re-resolve (P2 Task 15 fix round 1): no fast answer. The lock's answer would say "not installed" (or
			// below the floor, raising read-only) about a project whose environment answered, for as long as the probe
			// runs, and would stand if the resolve were cancelled. The last final answer stands until this resolve's
			// own; the listener still hears that a resolve started (ProjectService reads it as "reading").
			this.#tell(projectId, previous, false);
		} else {
			this.#publish(
				scope,
				{
					// The first resolve after open (ruling 15): the files' answer first. What the environment said last
					// stands until the probe answers; the line's pieces are this read's.
					pythonEnvironment: previous.pythonEnvironment,
					frameworks: previous.frameworks,
					...(previous.pythonVersion === undefined
						? {}
						: { pythonVersion: previous.pythonVersion }),
					...base,
					version: versionFrom(files, undefined),
				},
				"raiseOnly",
				false,
			);
		}

		const probe = await this.#probe(scope, ctx);
		if (ctx?.signal.aborted) ctx.cancel();
		const reading: KernelReading = {
			...base,
			version: versionFrom(files, probe.answer),
			pythonEnvironment: probe.environment,
			frameworks: [...(probe.answer?.frameworks ?? [])],
			...(probe.answer === undefined
				? {}
				: { pythonVersion: probe.answer.python }),
		};
		// Only an interpreter that answers, or none at all, decides `readOnly` from here; one that is there but gives no
		// answer after an earlier answer may raise it but not lower it (final review M2).
		const kept =
			probe.environment === "unreadable" && this.#installedSeen.has(projectId);
		if (probe.environment !== "unreadable") {
			const installed =
				reading.version.state === "resolved" &&
				reading.version.source === "environment";
			if (installed) this.#installedSeen.add(projectId);
			else this.#installedSeen.delete(projectId);
		}
		this.#publish(scope, reading, kept ? "raiseOnly" : "final", true);
		return copyOf(reading);
	}

	/** Runs one `kernel.resolve` job: reads the version again; its result is the last answer. */
	async resolveJob(
		{ projectId }: HandlerInputOf<Operations["kernel.resolve"]>,
		ctx: JobContext,
	): Promise<JobResultOf<"kernel.resolve">> {
		const reading = await this.resolve(projectId, ctx);
		return { version: reading.version };
	}

	/** Asks the project's interpreter; no interpreter, a failure, a stop or unusable output is no answer. */
	async #probe(
		scope: ProjectScope,
		ctx: JobContext | undefined,
	): Promise<Probe> {
		// The project's command, also when the job's own input names no project (project.open's is a path): it is
		// listed with the project and dropped when the project closes.
		const request = {
			executable: interpreterOf(scope.root, this.#deps.app.platform),
			args: ["-I", "-c", PROBE_SCRIPT],
			cwd: scope.root,
			timeoutMs: PROBE_TIMEOUT_MS,
			projectId: scope.projectId,
		};
		const result: CommandResult = ctx
			? await ctx.run(request)
			: await this.#deps.commandRunner.run(request);
		if (result.notFound) return { environment: "none" };
		if (result.stopped || result.exitCode !== 0)
			return { environment: "unreadable" };
		const answer = parseProbe(result.stdout);
		if (answer === undefined) return { environment: "unreadable" };
		// Text a process printed crosses the bridge only masked (ruling 8): the interpreter is the project's, so its
		// `python` field can say anything. The version is parsed as a version, and frameworks are known names.
		return {
			environment: "ready",
			answer: { ...answer, python: this.#deps.masker.mask(answer.python) },
		};
	}

	/**
	 * Records a reading and announces it: the checker, the read-only flag, `domain.changed`, then the listener. A
	 * `final` reading sets `readOnly` either way; a `raiseOnly` one (the fast answer, an unknown one) may set it but
	 * never clear it. `settled` says it is the resolve's last.
	 */
	#publish(
		scope: ProjectScope,
		reading: KernelReading,
		kind: "final" | "raiseOnly",
		settled: boolean,
	): void {
		// A scope closed meanwhile (a cancelled open) keeps nothing.
		if (scope.disposed) return;
		const { projectId } = scope;
		this.#readings.set(projectId, reading);
		this.#deps.capabilities.set(projectId, reading.version);
		const belowFloor =
			reading.version.state === "resolved" &&
			reading.version.support === "belowFloor";
		scope.readOnly =
			kind === "final" ? belowFloor : scope.readOnly || belowFloor;
		if (settled) this.#settled.add(projectId);
		this.#deps.events.emit({
			type: "domain.changed",
			domain: "kernel",
			projectId,
		});
		this.#tell(projectId, reading, settled);
	}

	/** Tells the listener a reading (it may not throw into a resolve). */
	#tell(projectId: ProjectId, reading: KernelReading, settled: boolean): void {
		try {
			this.#listener(projectId, copyOf(reading), settled);
		} catch (err) {
			this.#deps.log(
				`a kernel reading listener failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}

	/** Forgets the project's reading, and clears the checker, when its scope is disposed (once per scope). */
	#forgetOnDispose(scope: ProjectScope): void {
		if (this.#watched.has(scope)) return;
		this.#watched.add(scope);
		scope.onDispose(() => {
			this.#readings.delete(scope.projectId);
			this.#settled.delete(scope.projectId);
			this.#installedSeen.delete(scope.projectId);
			this.#deps.capabilities.clear(scope.projectId);
		});
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("kernel.version", (input) => this.version(input));
		this.#deps.jobs.define("kernel.resolve", (input, ctx) =>
			this.resolveJob(input, ctx),
		);
		registry.handle(
			"kernel.resolve",
			this.#deps.jobs.handler("kernel.resolve"),
		);
	}
}

/** Resolves once `before` has (the previous resolve of the project ended), or at once when `signal` aborts. */
function turn(
	before: Promise<void>,
	signal: AbortSignal | undefined,
): Promise<void> {
	if (signal === undefined) return before;
	return new Promise<void>((resolve) => {
		if (signal.aborted) {
			resolve();
			return;
		}
		const onAbort = () => resolve();
		signal.addEventListener("abort", onAbort, { once: true });
		void before.then(() => {
			signal.removeEventListener("abort", onAbort);
			resolve();
		});
	});
}

/** The reading before the first answer. */
const RESOLVING: KernelReading = {
	version: { state: "resolving" },
	pythonEnvironment: "none",
	frameworks: [],
	extras: [],
	knownUpTo: KNOWN_UP_TO,
	floor: FLOOR,
};

function copyOf(reading: KernelReading): KernelReading {
	return {
		...reading,
		version: { ...reading.version },
		frameworks: [...reading.frameworks],
		extras: [...reading.extras],
		...(reading.dependency === undefined
			? {}
			: {
					dependency: {
						...reading.dependency,
						extras: [...reading.dependency.extras],
					},
				}),
	};
}

function unknown(
	cause: "noDependency" | "noLowerBound" | "unreadable",
	reason: string,
): KernelVersionState {
	return { state: "unknown", cause, reason };
}

/**
 * The version state from what was found, in the spec's order: the installed package, `uv.lock`, the constraint's
 * lower bound. A version that does not parse is no answer from its source.
 */
function versionFrom(
	files: Extract<Files, { unreadable: false }>,
	answer: ProbeAnswer | undefined,
): KernelVersionState {
	const constraint =
		files.dependency?.specifier === undefined ||
		files.dependency.specifier === ""
			? {}
			: { constraint: files.dependency.specifier };
	const resolved = (
		version: string | undefined,
		source: "environment" | "lock" | "constraint",
	): KernelVersionState | undefined => {
		if (version === undefined || parseVersion(version) === undefined)
			return undefined;
		return {
			state: "resolved",
			version,
			source,
			installed: source === "environment",
			...constraint,
			support: supportOf(version),
			gateVersion: effectiveVersion(version),
		};
	};
	const found =
		resolved(answer?.version, "environment") ?? resolved(files.locked, "lock");
	if (found) return found;
	if (files.dependency === undefined) {
		return unknown("noDependency", kernelStrings.reasons.noDependency);
	}
	return (
		resolved(lowerBound(files.dependency.specifier), "constraint") ??
		unknown("noLowerBound", kernelStrings.reasons.noLowerBound)
	);
}

/**
 * Reads `pyproject.toml` (its agentkernel line) and `uv.lock` (agentkernel's locked version). A missing
 * `pyproject.toml` has no line; one that cannot be read, is too big or is not TOML is unreadable. A `uv.lock` that
 * is missing, unreadable, too big or not TOML is passed over.
 */
async function readFiles(fs: ProjectFs): Promise<Files> {
	let dependency: Dependency | undefined;
	try {
		if (await fs.exists("pyproject.toml")) {
			if ((await fs.stat("pyproject.toml")).size > MAX_PYPROJECT_BYTES)
				return { unreadable: true };
			dependency = readDependency((await fs.read("pyproject.toml")).content);
		}
	} catch {
		return { unreadable: true };
	}
	let locked: string | undefined;
	try {
		if (
			(await fs.exists("uv.lock")) &&
			(await fs.stat("uv.lock")).size <= MAX_LOCK_BYTES
		) {
			locked = readLockedVersion((await fs.read("uv.lock")).content);
		}
	} catch {
		locked = undefined;
	}
	return {
		unreadable: false,
		...(dependency === undefined ? {} : { dependency }),
		...(locked === undefined ? {} : { locked }),
	};
}
