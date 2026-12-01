// ProjectService (P2 spec 2.3, P2-plan Tasks 8 and 10): which project is open in the window, the recent-projects
// list, the job that opens a folder, the open project's watch and status, and closing it. Browser-safe, like the rest
// of packages/runtime, so the desktop app and the browser's mock transport serve it alike (P1b-plan ruling 9);
// ../features.ts lists its factory and hands it its seams (the version step, where git is, the version readings).
//
// `project.open` has two steps. "Reading the folder" builds the folder's ProjectFs with the host's factory and asks
// detectProject what it is (reads only; never a process, never a write). A folder that is not an OAK project
// answers `notAProject` and changes nothing. "Finding the OAK version" opens the new project's scope with that same
// ProjectFs and calls the version seam (`resolveVersion`: KernelService.resolve, wired in ../features.ts), whose
// answer (the version, a note and the frameworks) the recent entry keeps. Then, when another project is open and
// has jobs running, the person is asked whether to close it (`confirmClose`, the host's prompt: a native dialog on
// the desktop); "stay" answers `stayed`, closes the new scope again and leaves the open project as it was. Only then
// does the job commit (its point of no return: `job.cancel` is refused from there). Then the project that was open
// is closed (below), the new one made current and watched, its recent entry written (best effort: a failed write is
// logged, never a failed open) and `domain.changed` announced for `project`. So a cancel or a failure in either step
// opens nothing and leaves the open project as it was (a scope opened for step 2 is closed again). Opening the
// project that is already open keeps its scope (its jobs, sessions and watch run on), runs step 2 again and moves
// it to the top of the recent list; a `project.close` of it during step 2 ends that open as cancelled, since the
// scope is checked again just before the commit.
//
// Closing (`project.close`, or the switch above): only the window's project; any other id is refused with
// `project.notOpen` (a folder still being opened has a scope, but its open job owns it). With jobs of the project
// running that may be cancelled, or one that survives quit, the person is asked first (`confirmClose`). On "close"
// the scope is disposed, which cancels its jobs (a job that has committed is waited for, never cancelled) and stops
// its sessions and its watch; that is waited for QUIT_WAIT_MS at most, then the scope is closed whatever is left,
// and what was left is logged. Its recorded commands are dropped (a command still running gets no final event: the
// renderer's command store clears a closed project's records itself) and its version is cleared from the capability
// checker.
//
// Watching (rulings 13 and 20): while the project is open its folder is watched through the Watcher port, which hands
// over paths relative to the root. Every batch emits `domain.changed` for `files` with the project's id (no path
// crosses the bridge). A batch naming the top-level `pyproject.toml` or `uv.lock` starts a `kernel.resolve` job,
// unless one is already waiting to start (one more after a running one, never a parallel one); one naming
// `.git/HEAD` reads the branch again. `project.status` reports the folder (`displayRoot` with the home folder as
// `~`), the git branch (`git rev-parse --abbrev-ref HEAD` through CommandRunner, only when the toolchain found git
// and the folder has `.git`; masked; first read in the background when the first status is asked for, which answers at once without it and
// announces the branch when it lands (a hung git never delays the status), cached, and read again on a `.git/HEAD`
// batch) and whether
// the Studio is in step with the files (a project with no branch yet is read again when `toolchain.detect` ends, since
// it may now have found git): `reading` while a batch is handled or any `kernel.resolve` of the project is queued or running
// (whoever started it: a batch, or the renderer), then
// `inSync`, or `unreadable` (with the file) when the last version reading found `pyproject.toml` unreadable. Each
// change of the status is announced as `domain.changed` for `project` with the project's id.
//
// The recent list lives in the RecentStore port (the app's data folder; never the project): most recently opened
// first, one entry per folder, 20 at most. Its writes are taken one at a time. `project.recent` checks one thing on
// disk per entry, whether its folder is still there (`missing`); Welcome reads no project's files. Which project is
// open is held here, in the main process, so a reloaded window comes back to it (ruling 20).
import {
	ERROR_CODES,
	type FileSync,
	type HandlerInputOf,
	type HandlerResultOf,
	type Job,
	type JobResultOf,
	type KernelVersionState,
	type Operations,
	type Project,
	type ProjectId,
	RECENT_PROJECTS_LIMIT,
	type RecentVersionNote,
	StudioFailure,
} from "@ak-studio/contract";
import type { FeatureDeps, FeatureService } from "../features";
import { type JobContext, QUIT_WAIT_MS } from "../jobs";
import type { RecentEntry } from "../ports/recentStore";
import type { RequestRegistrar } from "../registry";
import type { ProjectScope } from "../scope";
import { strings } from "../strings";
import { detectProject } from "./detect";
import {
	folderName,
	normaliseRoot,
	parseRecentEntries,
	projectIdOf,
	withOpened,
	withoutRoot,
} from "./recent";
import { projectStrings } from "./strings";

/**
 * The seam `project.open`'s second step calls: finds the OAK version of the project whose scope was just opened
 * (P2 Task 9 passes KernelService.resolve). It gets the job's context, so it reports into the job and stops on its
 * signal. A rejection fails the open, and the new scope is closed again. FEATURE_SERVICES builds this service with
 * `(deps) => new ProjectService(deps)` only (the generator's shape), so Task 9 hands the seam over with
 * `setVersionResolver` in `registerFeatureServices` (../features.ts), once KernelService is built; tests may pass
 * it to the constructor instead.
 */
export type ResolveVersion = (
	projectId: ProjectId,
	ctx: JobContext,
) => Promise<VersionFound | undefined>;

/** What the version step found, as the recent entry keeps it (KernelService's `recentVersionOf`). */
export interface VersionFound {
	version?: string;
	versionNote?: RecentVersionNote;
	/** The dependency's specifier, when the version came from it alone. */
	constraint?: string;
	frameworks: readonly string[];
}

/** A version seam that finds nothing (tests; the app's is KernelService.resolve, wired in ../features.ts). */
export const NO_VERSION_RESOLVER: ResolveVersion = async () => undefined;

export interface ProjectServiceOptions {
	/** `project.open`'s second step (default: NO_VERSION_RESOLVER). */
	resolveVersion?: ResolveVersion;
	/** Where the toolchain found git, or undefined (default: never found; ../features.ts asks ToolchainService). */
	gitPath?: () => string | undefined;
}

/**
 * The host's answer to "close this project while these jobs run?" (P2-plan ruling 7): `toCancel` are jobs the close
 * cancels, `blocking` started jobs that survive quit (killing them risks damage). The desktop asks with a native
 * dialog (apps/desktop's closeGate, Wait the default when a job blocks); the mock answers from a script.
 */
export type ClosePrompt = (plan: {
	toCancel: Job[];
	blocking: Job[];
}) => Promise<"close" | "stay">;

/** `project.open`'s two steps. */
const OPEN_STEPS = 2;

/** The longest git branch name `project.status` answers (git itself allows longer; the status bar shows less). */
export const MAX_BRANCH_LENGTH = 255;
/** How long `git rev-parse` may take. */
const GIT_TIMEOUT_MS = 10_000;
/** A job that has not ended. */
const LIVE_JOB_STATES: ReadonlySet<Job["state"]> = new Set([
	"queued",
	"running",
	"waiting-for-user",
]);
/** The file whose reading `unreadable` names. */
const PYPROJECT = "pyproject.toml";

/** What ProjectService keeps for an open project: its watch's state, its branch and its file-sync state. */
interface Tracked {
	/** Batches being handled. */
	batches: number;
	/** `kernel.resolve` jobs a batch started that have not ended. */
	resolves: Set<string>;
	/** The last settled version reading found `pyproject.toml` unreadable. */
	unreadable: boolean;
	/** Whether the branch has been read (git found); `branch` is its answer. */
	branchKnown: boolean;
	branch: string | undefined;
	/** The first read of the branch, while it runs (a status waits for it). */
	branchRead: Promise<void> | undefined;
	/** Counts reads, so an older read never lands after a newer one. */
	branchReads: number;
	/** The status last announced, to announce only changes. */
	announced: string;
}

/**
 * `root` as the status bar shows it: the home folder (`home`, on a whole-segment boundary, a trailing separator
 * ignored) as `~`; any other folder as it is.
 */
export function displayRootOf(root: string, home: string): string {
	const base = home.replace(/[\\/]+$/, "");
	if (base === "") return root;
	if (root === base) return "~";
	for (const separator of ["/", "\\"]) {
		if (root.startsWith(`${base}${separator}`))
			return `~${root.slice(base.length)}`;
	}
	return root;
}

export class ProjectService implements FeatureService {
	readonly #deps: FeatureDeps;
	#resolveVersion: ResolveVersion;
	#gitPath: () => string | undefined;
	/** The project open in this window. */
	#current: Project | undefined;
	/** Each open project's watch, branch and file-sync state. */
	readonly #tracked = new Map<ProjectId, Tracked>();
	/** The last recent-list write; the next one waits for it. */
	#recentWrites: Promise<unknown> = Promise.resolve();

	constructor(deps: FeatureDeps, options: ProjectServiceOptions = {}) {
		this.#deps = deps;
		this.#resolveVersion = options.resolveVersion ?? NO_VERSION_RESOLVER;
		this.#gitPath = options.gitPath ?? (() => undefined);
	}

	/** Gives `project.open`'s second step its version lookup (P2 Task 9: KernelService.resolve). */
	setVersionResolver(resolve: ResolveVersion): void {
		this.#resolveVersion = resolve;
	}

	/** Says where the toolchain found git (P2 Task 10: ToolchainService's last answer). */
	setGitPath(gitPath: () => string | undefined): void {
		this.#gitPath = gitPath;
	}

	/**
	 * Hears a version reading of an open project (KernelService's listener, wired in ../features.ts): a settled one
	 * says whether `pyproject.toml` could be read, which `project.status` reports.
	 */
	noteVersion(
		projectId: ProjectId,
		version: KernelVersionState,
		settled: boolean,
	): void {
		const tracked = this.#tracked.get(projectId);
		if (!tracked) return;
		// A reading comes from a resolve: one the renderer started is counted from its first answer.
		this.#adoptResolves(projectId, tracked);
		if (!settled) return;
		tracked.unreadable =
			version.state === "unknown" && version.cause === "unreadable";
		this.#announce(projectId, tracked);
	}

	/** Answers `project.current`: the project open in this window, if any. */
	current(): HandlerResultOf<Operations["project.current"]> {
		return this.#current === undefined ? {} : { project: { ...this.#current } };
	}

	/** Answers `project.recent`: the stored list, each entry with whether its folder is gone. */
	async recent(): Promise<HandlerResultOf<Operations["project.recent"]>> {
		await this.#recentWrites.catch(() => {});
		const entries = parseRecentEntries(await this.#deps.recent.read()).slice(
			0,
			RECENT_PROJECTS_LIMIT,
		);
		const projects = await Promise.all(
			entries.map(async (entry) => {
				const displayRoot = displayRootOf(entry.root, this.#deps.home);
				return {
					...entry,
					frameworks: [...entry.frameworks],
					missing: await this.#isMissing(entry.root),
					...(displayRoot === entry.root ? {} : { displayRoot }),
				};
			}),
		);
		return { projects };
	}

	/** Answers `project.removeRecent`: drops the folder's entry (none is not an error) and announces the change. */
	async removeRecent({
		root,
	}: HandlerInputOf<Operations["project.removeRecent"]>): Promise<
		HandlerResultOf<Operations["project.removeRecent"]>
	> {
		const folder = normaliseRoot(root);
		await this.#updateRecent((entries) => withoutRoot(entries, folder));
		this.#deps.events.emit({ type: "domain.changed", domain: "project" });
		return {};
	}

	/**
	 * Runs one `project.open` job: reads the folder, then (an OAK project) opens its scope and finds its OAK version,
	 * then closes the project that was open, makes this one current, writes its recent entry and announces it. A
	 * folder that is not an OAK project answers `notAProject`; a cancel or failure opens nothing.
	 */
	async open(
		{ path }: HandlerInputOf<Operations["project.open"]>,
		ctx: JobContext,
	): Promise<JobResultOf<"project.open">> {
		const { scopes, events } = this.#deps;
		const root = normaliseRoot(path);

		ctx.step(1, OPEN_STEPS, projectStrings.steps.reading);
		const fs = this.#deps.projectFs(root);
		const detection = await detectProject(fs, ctx.signal);
		if (ctx.signal.aborted) ctx.cancel();
		if (detection.kind !== "oak") {
			return { outcome: "notAProject", kind: detection.kind };
		}
		const project: Project = {
			id: await projectIdOf(root),
			root,
			name: folderName(root),
			signal: detection.signal,
		};

		ctx.step(2, OPEN_STEPS, projectStrings.steps.version);
		const previous = this.#current;
		const reopening = previous?.id === project.id;
		if (!reopening) this.#track(scopes.open(project.id, { root, fs }));
		let found: VersionFound | undefined;
		let stay = false;
		try {
			found = await this.#resolveVersion(project.id, ctx);
			// Asked before the point of no return, so "stay" (or a cancel meanwhile) leaves the open project as it was.
			stay =
				previous !== undefined &&
				!reopening &&
				!(await this.#mayClose(previous.id));
			// The project was closed meanwhile (a `project.close` of the project being opened again, during the version
			// step): its scope is gone, so committing would leave the window on a project with nothing open. The open
			// ends as cancelled, and the window keeps what the close left (no project).
			const scope = scopes.get(project.id);
			if (!stay && (scope === undefined || scope.disposed)) ctx.cancel();
			// The point of no return: a job cancelled before it throws here, and from here `job.cancel` is refused,
			// so the switch below is never left half done.
			if (!stay) ctx.commit();
		} catch (err) {
			if (!reopening) await this.#discard(project.id);
			throw err;
		}
		if (stay) {
			await this.#discard(project.id);
			return { outcome: "stayed" };
		}

		if (previous && !reopening) await this.#close(previous.id);
		this.#current = project;
		if (!reopening) this.#watch(scopes.require(project.id));
		// Best effort: the project is open whatever happens to its entry in the list.
		try {
			await this.#updateRecent((entries) =>
				withOpened(entries, {
					root,
					name: project.name,
					lastOpenedAt: this.#deps.clock.now(),
					...(found?.version === undefined ? {} : { version: found.version }),
					...(found?.versionNote === undefined
						? {}
						: { versionNote: found.versionNote }),
					...(found?.constraint === undefined
						? {}
						: { constraint: found.constraint }),
					frameworks: [...(found?.frameworks ?? [])],
				}),
			);
		} catch (err) {
			this.#deps.log(
				`could not write the recent-projects list after opening ${project.name}: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
		events.emit({ type: "domain.changed", domain: "project" });
		return { outcome: "opened", project: { ...project } };
	}

	/**
	 * Answers `project.close`: asks first when the project has jobs running (`stayed` if the person keeps it), then
	 * closes it; the window then has no project open. Only the window's project closes: any other id (a folder whose
	 * open has not committed yet, whose scope its open job owns) is refused with `project.notOpen`.
	 */
	async close({
		projectId,
	}: HandlerInputOf<Operations["project.close"]>): Promise<
		HandlerResultOf<Operations["project.close"]>
	> {
		this.#deps.scopes.require(projectId);
		if (this.#current?.id !== projectId) {
			throw new StudioFailure({
				code: ERROR_CODES.projectNotOpen,
				message: strings.projectNotOpen,
				detail: projectId,
			});
		}
		if (!(await this.#mayClose(projectId))) return { outcome: "stayed" };
		await this.#close(projectId);
		if (this.#current?.id === projectId) {
			this.#current = undefined;
			this.#deps.events.emit({ type: "domain.changed", domain: "project" });
		}
		return { outcome: "closed" };
	}

	/** Answers `project.status` for an open project (`project.notOpen` otherwise). */
	async status({
		projectId,
	}: HandlerInputOf<Operations["project.status"]>): Promise<
		HandlerResultOf<Operations["project.status"]>
	> {
		const scope = this.#deps.scopes.require(projectId);
		const tracked = this.#tracked.get(projectId) ?? this.#track(scope);
		// The branch is read in the background: the status answers at once (a hung git never delays it), and the
		// branch arrives through #announce when it lands.
		if (!tracked.branchKnown && tracked.branchRead === undefined) {
			tracked.branchRead = this.#readBranch(scope, tracked)
				.catch((err: unknown) => {
					this.#deps.log(
						`reading the git branch of project ${projectId} failed: ${err instanceof Error ? err.message : String(err)}`,
					);
				})
				.finally(() => {
					tracked.branchRead = undefined;
				});
		}
		// A resolve the renderer started (not by a batch) reads as reading too, until it ends.
		this.#adoptResolves(projectId, tracked);
		const unreadable = fileSyncOf(tracked) === "unreadable";
		return {
			root: scope.root,
			displayRoot: displayRootOf(scope.root, this.#deps.home),
			...(tracked.branch === undefined ? {} : { gitBranch: tracked.branch }),
			fileSync: fileSyncOf(tracked),
			...(unreadable ? { unreadableFile: PYPROJECT } : {}),
		};
	}

	/**
	 * Whether the project may close: true when none of its jobs needs asking about (a committed job is only waited
	 * for, a job that does not ask before stopping is cancelled with no question), else the person's answer through
	 * `confirmClose`.
	 */
	async #mayClose(projectId: ProjectId): Promise<boolean> {
		const { toCancel, blocking } = this.#deps.jobs.projectPlan(projectId);
		if (toCancel.length === 0 && blocking.length === 0) return true;
		return (await this.#deps.confirmClose({ toCancel, blocking })) === "close";
	}

	/**
	 * Closes a project: its scope is disposed (its jobs cancelled, its sessions and watch stopped), waiting
	 * QUIT_WAIT_MS at most, then closed whatever is left (logged); its commands are dropped and its version cleared.
	 */
	async #close(projectId: ProjectId): Promise<void> {
		const { scopes, clock, jobs } = this.#deps;
		const stopWaiting = new AbortController();
		const deadline = clock.sleep(QUIT_WAIT_MS, stopWaiting.signal).then(
			() => true,
			() => false,
		);
		const closing = scopes.close(projectId, { deadline });
		const finished = await Promise.race([
			closing.then(() => true),
			deadline.then(() => false),
		]);
		stopWaiting.abort();
		if (!finished) {
			const plan = jobs.projectPlan(projectId);
			const left = [
				...plan.toCancel,
				...plan.blocking,
				...plan.finishing,
				...plan.cancelSilently,
			];
			this.#deps.log(
				`closed project ${projectId} before everything stopped (after ${QUIT_WAIT_MS / 1000} s): jobs [${left.map((job) => job.title).join(", ")}]`,
			);
			await closing;
		}
		this.#deps.commandRunner.dropProject(projectId);
		this.#deps.capabilities.clear(projectId);
	}

	/**
	 * Closes the scope of a project that was never committed (a declined or cancelled open), and drops what it
	 * recorded meanwhile (its version step's probe), so nothing of it shows when that folder is opened later.
	 */
	async #discard(projectId: ProjectId): Promise<void> {
		await this.#deps.scopes.close(projectId);
		this.#deps.commandRunner.dropProject(projectId);
		this.#deps.capabilities.clear(projectId);
	}

	/**
	 * The toolchain was checked again (`toolchain.detect` ended; wired in ../features.ts): reads the branch of each
	 * open project that has none yet, now that git may have been found, and announces it.
	 */
	async toolchainChecked(): Promise<void> {
		await Promise.all(
			[...this.#tracked].map(async ([projectId, tracked]) => {
				const scope = this.#deps.scopes.get(projectId);
				if (!scope || scope.disposed || tracked.branch !== undefined) return;
				await this.#readBranch(scope, tracked);
			}),
		);
	}

	/** Starts keeping a project's state, until its scope is disposed. */
	#track(scope: ProjectScope): Tracked {
		const tracked: Tracked = {
			batches: 0,
			resolves: new Set(),
			unreadable: false,
			branchKnown: false,
			branch: undefined,
			branchRead: undefined,
			branchReads: 0,
			announced: "",
		};
		tracked.announced = statusKey(tracked);
		this.#tracked.set(scope.projectId, tracked);
		scope.onDispose(() => {
			if (this.#tracked.get(scope.projectId) === tracked)
				this.#tracked.delete(scope.projectId);
		});
		return tracked;
	}

	/** Watches the project's folder for as long as its scope lives. */
	#watch(scope: ProjectScope): void {
		const stop = this.#deps.watcher.watch(scope.root, (paths) => {
			void this.#onBatch(scope, paths);
		});
		scope.onDispose(stop);
	}

	/** Handles one batch of changed paths (relative to the root). */
	async #onBatch(scope: ProjectScope, paths: readonly string[]): Promise<void> {
		const { projectId } = scope;
		const tracked = this.#tracked.get(projectId);
		if (scope.disposed || !tracked) return;
		const names = new Set(paths.map((path) => path.replaceAll("\\", "/")));
		this.#deps.events.emit({
			type: "domain.changed",
			domain: "files",
			projectId,
		});
		const version = names.has(PYPROJECT) || names.has("uv.lock");
		// A re-read also when the first read is still running: the newer read wins (#readBranch's counter).
		const branch =
			names.has(".git/HEAD") &&
			(tracked.branchKnown || tracked.branchRead !== undefined);
		// Only a batch with something to read shows as reading.
		if (!version && !branch) return;
		tracked.batches += 1;
		this.#announce(projectId, tracked);
		try {
			if (version) await this.#startResolve(projectId, tracked);
			if (branch) await this.#readBranch(scope, tracked);
		} catch (err) {
			this.#deps.log(
				`handling a change in project ${projectId} failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		} finally {
			tracked.batches -= 1;
			this.#announce(projectId, tracked);
		}
	}

	/** Starts a `kernel.resolve` job for the project, unless one is already waiting to start. */
	async #startResolve(projectId: ProjectId, tracked: Tracked): Promise<void> {
		const { jobs } = this.#deps;
		const waiting = jobs
			.list()
			.some(
				(job) =>
					job.kind === "kernel.resolve" &&
					job.projectId === projectId &&
					job.state === "queued",
			);
		// One waiting already (the renderer's, say): it reads the change, and the status reads until it ends.
		if (waiting) {
			this.#adoptResolves(projectId, tracked);
			return;
		}
		const { jobId } = await jobs.handler("kernel.resolve")({ projectId });
		this.#follow(projectId, tracked, jobId);
	}

	/**
	 * Counts every live `kernel.resolve` of the project into `tracked.resolves` (whoever started it: a batch, the
	 * renderer), so the status reads `reading` until each has ended, and announces when one ends.
	 */
	#adoptResolves(projectId: ProjectId, tracked: Tracked): void {
		for (const job of this.#deps.jobs.list()) {
			if (
				job.kind === "kernel.resolve" &&
				job.projectId === projectId &&
				LIVE_JOB_STATES.has(job.state) &&
				!tracked.resolves.has(job.id)
			)
				this.#follow(projectId, tracked, job.id);
		}
	}

	/** Keeps `jobId` in `tracked.resolves` until it ends, then announces the status. */
	#follow(projectId: ProjectId, tracked: Tracked, jobId: string): void {
		if (tracked.resolves.has(jobId)) return;
		tracked.resolves.add(jobId);
		this.#announce(projectId, tracked);
		void this.#deps.jobs.ended(jobId).then(() => {
			tracked.resolves.delete(jobId);
			this.#announce(projectId, tracked);
		});
	}

	/**
	 * Reads the branch (when the toolchain found git and the folder has `.git`) into `tracked`; nothing is kept when
	 * git was not found, so a later status asks again. An older read never lands after a newer one.
	 */
	async #readBranch(scope: ProjectScope, tracked: Tracked): Promise<void> {
		const git = this.#gitPath();
		if (git === undefined) return;
		tracked.branchReads += 1;
		const read = tracked.branchReads;
		const branch = await this.#gitBranch(scope, git);
		if (scope.disposed || read !== tracked.branchReads) return;
		tracked.branch = branch;
		tracked.branchKnown = true;
		this.#announce(scope.projectId, tracked);
	}

	/** `git rev-parse --abbrev-ref HEAD` in the project, through CommandRunner; undefined when it gives no branch. */
	async #gitBranch(
		scope: ProjectScope,
		git: string,
	): Promise<string | undefined> {
		try {
			if (!(await scope.fs.exists(".git"))) return undefined;
		} catch {
			return undefined;
		}
		const result = await this.#deps.commandRunner.run({
			executable: git,
			args: ["rev-parse", "--abbrev-ref", "HEAD"],
			cwd: scope.root,
			projectId: scope.projectId,
			timeoutMs: GIT_TIMEOUT_MS,
		});
		if (result.notFound || result.stopped || result.exitCode !== 0)
			return undefined;
		// Text a process printed crosses the bridge only masked (a branch can be named like anything).
		const line = this.#deps.masker
			.mask((result.stdout.split(/\r?\n/)[0] ?? "").trim())
			.slice(0, MAX_BRANCH_LENGTH);
		return line === "" ? undefined : line;
	}

	/** Announces the project's status when it has changed since last announced. */
	#announce(projectId: ProjectId, tracked: Tracked): void {
		if (this.#tracked.get(projectId) !== tracked) return;
		const key = statusKey(tracked);
		if (key === tracked.announced) return;
		tracked.announced = key;
		this.#deps.events.emit({
			type: "domain.changed",
			domain: "project",
			projectId,
		});
	}

	/** Reads, changes and writes the recent list, one change at a time. */
	#updateRecent(
		change: (entries: RecentEntry[]) => RecentEntry[],
	): Promise<void> {
		const next = this.#recentWrites
			.catch(() => {})
			.then(async () => {
				const entries = parseRecentEntries(await this.#deps.recent.read());
				await this.#deps.recent.write(change(entries));
			});
		this.#recentWrites = next;
		return next;
	}

	/** Whether a recent folder is gone: the one check on disk. A folder that cannot be checked is not called gone. */
	async #isMissing(root: string): Promise<boolean> {
		try {
			return !(await this.#deps.projectFs(root).exists(""));
		} catch {
			return false;
		}
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("project.current", () => this.current());
		registry.handle("project.recent", () => this.recent());
		registry.handle("project.removeRecent", (input) =>
			this.removeRecent(input),
		);
		this.#deps.jobs.define("project.open", (input, ctx) =>
			this.open(input, ctx),
		);
		registry.handle("project.open", this.#deps.jobs.handler("project.open"));
		registry.handle("project.status", (input) => this.status(input));
		registry.handle("project.close", (input) => this.close(input));
	}
}

/** Whether the Studio is in step with the project's files. */
function fileSyncOf(tracked: Tracked): FileSync {
	if (tracked.batches > 0 || tracked.resolves.size > 0) return "reading";
	return tracked.unreadable ? "unreadable" : "inSync";
}

/** What `project.status` answers that can change, as one string. */
function statusKey(tracked: Tracked): string {
	return JSON.stringify([fileSyncOf(tracked), tracked.branch ?? null]);
}
