// ToolchainService: finds the tools a person needs (P2 ruling 16): Python 3.12 or 3.13, uv, git, Claude Code,
// Terraform, Docker and the AWS, Azure and Google Cloud CLIs, each found, missing or (Python only) on the wrong
// version. `toolchain.detect` runs one visible command per tool through the job's `ctx.run`, so every check is in
// the Commands panel; at most four run at once, each for ten seconds, and cancelling the job stops the running ones.
// `toolchain.status` answers the last result, kept in memory only. Python is looked for as python3.13, python3.12,
// python3 and python on the path, then, when uv was found, with `uv python find` (owner decision D); a Python that is
// not 3.12 or 3.13 does not end the search. Browser-safe, like the rest of the runtime, so the desktop app and the
// browser's mock transport serve it alike (P1b-plan ruling 9); ../features.ts lists its factory.
import type {
	HandlerInputOf,
	HandlerResultOf,
	JobResultOf,
	Operations,
	ToolState,
} from "@ak-studio/contract";
import type { FeatureDeps, FeatureService } from "../features";
import type { JobContext } from "../jobs";
import { displayRootOf } from "../project/ProjectService";
import type { RequestRegistrar } from "../registry";
import { toolchainStrings } from "./strings";
import {
	isSupportedPython,
	parseVersion,
	TOOL_CONCURRENCY,
	TOOLS,
	type ToolSpec,
	UV_PYTHON_FIND_ARGS,
} from "./tools";

/** At most `limit` holders at once; waiters go in the order they asked. */
class Slots {
	#free: number;
	readonly #waiting: (() => void)[] = [];

	constructor(limit: number) {
		this.#free = limit;
	}

	async acquire(): Promise<void> {
		if (this.#free > 0) {
			this.#free -= 1;
			return;
		}
		await new Promise<void>((resolve) => this.#waiting.push(resolve));
	}

	release(): void {
		const next = this.#waiting.shift();
		if (next) next();
		else this.#free += 1;
	}
}

/** How one command ended: `ran` only when the program was found, was not stopped and exited with 0. */
interface Ran {
	ran: boolean;
	stdout: string;
	/** The file the launcher resolved, when it said. */
	executablePath?: string;
}

/** The file the launcher resolved, else the program's name (a launcher that resolves nothing, or a path too long to show). */
function resolvedPath(answer: Ran, executable: string): string {
	const file = answer.executablePath;
	return file !== undefined && file.length <= 1000 ? file : executable;
}

type Found = Pick<ToolState, "version" | "path" | "via">;

export class ToolchainService implements FeatureService {
	readonly #deps: FeatureDeps;
	#last: { tools: ToolState[]; checkedAt: number } | undefined;
	#onChecked: () => void = () => {};

	constructor(deps: FeatureDeps) {
		this.#deps = deps;
	}

	/** Answers `toolchain.status`: the last check's tools, or none (and no `checkedAt`) before the first. */
	status(): HandlerResultOf<Operations["toolchain.status"]> {
		if (!this.#last) return { tools: [] };
		return {
			tools: this.#last.tools.map((tool) => ({ ...tool })),
			checkedAt: this.#last.checkedAt,
		};
	}

	/**
	 * Runs one `toolchain.detect` job: every tool is checked at once, held to four commands at a time. The result
	 * is kept for `toolchain.status`, then `domain.changed` is announced for `toolchain`. A cancelled job keeps and
	 * announces nothing.
	 */
	async detect(
		_input: HandlerInputOf<Operations["toolchain.detect"]>,
		ctx: JobContext,
	): Promise<JobResultOf<"toolchain.detect">> {
		const slots = new Slots(TOOL_CONCURRENCY);
		let done = 0;

		/** One visible command, as a list and without a shell, once a slot is free. */
		const run = async (
			executable: string,
			args: readonly string[],
			tool: Pick<ToolSpec, "timeoutMs" | "env">,
		): Promise<Ran> => {
			await slots.acquire();
			try {
				if (ctx.signal.aborted) return { ran: false, stdout: "" };
				const result = await ctx.run({
					executable,
					args,
					cwd: this.#deps.home,
					timeoutMs: tool.timeoutMs,
					...(tool.env === undefined ? {} : { env: tool.env }),
				});
				return {
					ran: !result.notFound && !result.stopped && result.exitCode === 0,
					stdout: result.stdout,
					...(result.executablePath === undefined
						? {}
						: { executablePath: result.executablePath }),
				};
			} finally {
				slots.release();
			}
		};

		/** A tool that has one program: found when it runs (with its version if one can be read), else missing. */
		const checkOne = async (tool: ToolSpec): Promise<Found | undefined> => {
			const executable = tool.executables[0] as string;
			const answer = await run(executable, tool.args, tool);
			if (!answer.ran) return undefined;
			const version = parseVersion(tool, answer.stdout);
			return {
				...(version === undefined ? {} : { version }),
				path: resolvedPath(answer, executable),
				via: "path",
			};
		};

		const uvSpec = TOOLS.find((t) => t.id === "uv") as ToolSpec;
		const uvCheck = checkOne(uvSpec);

		/** Python: the path's programs in order, then `uv python find`; a wrong version keeps the search going. */
		const checkPython = async (
			tool: ToolSpec,
		): Promise<{ found?: Found; wrong?: Found }> => {
			let wrong: Found | undefined;
			let unreadable: Found | undefined;
			/** Sorts one answer: a good version ends the search; a wrong or unreadable one is kept for the end. */
			/** The uv route keeps the path uv printed; the path route reports the file the launcher resolved. */
			const where = (answer: Ran, executable: string, via: "path" | "uv") =>
				via === "uv" ? executable : resolvedPath(answer, executable);
			const judge = (answer: Ran, executable: string, via: "path" | "uv") => {
				if (!answer.ran) return undefined;
				const version = parseVersion(tool, answer.stdout);
				if (version === undefined) {
					unreadable ??= { path: where(answer, executable, via), via };
					return undefined;
				}
				const entry: Found = {
					version,
					path: where(answer, executable, via),
					via,
				};
				if (isSupportedPython(version)) return entry;
				wrong ??= entry;
				return undefined;
			};
			for (const executable of tool.executables) {
				if (ctx.signal.aborted) break;
				const good = judge(
					await run(executable, tool.args, tool),
					executable,
					"path",
				);
				if (good) return { found: good };
			}
			if (!ctx.signal.aborted && (await uvCheck)) {
				const find = await run("uv", UV_PYTHON_FIND_ARGS, tool);
				const path = find.ran
					? find.stdout
							.split(/\r?\n/)
							.map((line) => line.trim())
							.find((line) => line !== "")
					: undefined;
				if (path !== undefined && path.length <= 1000) {
					const good = judge(await run(path, tool.args, tool), path, "uv");
					if (good) return { found: good };
				}
			}
			const unsure = wrong ?? unreadable;
			return wrong ? { wrong } : unsure ? { found: unsure } : {};
		};

		const stateOf = async (tool: ToolSpec): Promise<ToolState> => {
			const base = { id: tool.id, tier: tool.tier } as const;
			let state: ToolState;
			if (tool.id === "python") {
				const { found, wrong } = await checkPython(tool);
				state = wrong
					? {
							...base,
							state: "wrongVersion",
							...wrong,
							installUrl: tool.installUrl,
						}
					: found
						? { ...base, state: "found", ...found }
						: { ...base, state: "missing", installUrl: tool.installUrl };
			} else {
				const found = await (tool.id === "uv" ? uvCheck : checkOne(tool));
				state = found
					? { ...base, state: "found", ...found }
					: { ...base, state: "missing", installUrl: tool.installUrl };
			}
			// The ~ form of a path under the home folder, as the status bar shows a project's folder.
			if (state.path !== undefined) {
				const displayPath = displayRootOf(state.path, this.#deps.home);
				if (displayPath !== state.path) state = { ...state, displayPath };
			}
			done += 1;
			if (!ctx.signal.aborted) {
				ctx.step(
					done,
					TOOLS.length,
					toolchainStrings.checked(toolchainStrings.toolNames[tool.id]),
				);
			}
			return state;
		};

		const tools = await Promise.all(TOOLS.map(stateOf));
		if (ctx.signal.aborted) ctx.cancel();
		this.#last = { tools, checkedAt: this.#deps.clock.now() };
		this.#deps.events.emit({ type: "domain.changed", domain: "toolchain" });
		try {
			this.#onChecked();
		} catch (err) {
			this.#deps.log(
				`a toolchain listener failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
		return { tools: tools.map((tool) => ({ ...tool })) };
	}

	/** Sets who hears that a check ended (ProjectService reads a branch git could not before; ../features.ts). */
	onChecked(listener: () => void): void {
		this.#onChecked = listener;
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("toolchain.status", () => this.status());
		this.#deps.jobs.define("toolchain.detect", (input, ctx) =>
			this.detect(input, ctx),
		);
		registry.handle(
			"toolchain.detect",
			this.#deps.jobs.handler("toolchain.detect"),
		);
	}
}
