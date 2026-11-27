// NodeProcessLauncher: the desktop's ProcessLauncher (P2-plan ruling 5), the one place a process starts. CommandRunner
// (packages/runtime) records, streams and masks; this only starts the process, passes its output on and answers how
// it ended. It spawns with `shell: false` and no terminal: an executable and an argument list, never a command string.
// A bare name is looked up on the PATH the request carries (CommandRunner puts toolPath() there); an absolute path,
// such as a project's own `.venv/bin/python`, runs as it is; a relative path with a separator is refused. The
// environment is the app's with the request's variables on top. On POSIX the child leads its own process group, so
// an abort, at any point after the spawn, stops the whole tree through killTree. One of the two files that may import
// node:child_process (enforced by dependency-cruiser and Biome).
//
// The launch answers when the child has exited and its output has been read to the end, or OUTPUT_DRAIN_MS after the
// exit when something the child started still holds its output open (a server it left running): the launch must
// not wait on a process that is no longer the command.
import { type ChildProcess, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type {
	LaunchOutputChannel,
	LaunchRequest,
	LaunchResult,
	ProcessLauncher,
} from "@ak-studio/runtime";
import { killTree as defaultKillTree, type KillTreeOptions } from "./killTree";
import { resolveExecutable } from "./resolveExecutable";

/** How long the launch waits for the output to close after the child has exited. */
export const OUTPUT_DRAIN_MS = 1000;

export interface NodeProcessLauncherOptions {
	/** The app's environment, under the request's variables. Defaults to `process.env`. */
	env?: NodeJS.ProcessEnv;
	platform?: NodeJS.Platform;
	/** Whether a file is an executable file. Defaults to a check on disk. */
	exists?: (file: string) => Promise<boolean>;
	/**
	 * Tests: called with the child's pid right after the spawn, before the abort listener is attached (to abort
	 * in that gap). Nothing else may start a process, so the launcher exposes no spawn of its own.
	 */
	onSpawned?: (pid: number | undefined) => void;
	killTree?: (child: ChildProcess, options: KillTreeOptions) => void;
}

export class NodeProcessLauncher implements ProcessLauncher {
	readonly #env: NodeJS.ProcessEnv;
	readonly #platform: NodeJS.Platform;
	readonly #exists: (file: string) => Promise<boolean>;
	readonly #onSpawned: ((pid: number | undefined) => void) | undefined;
	readonly #killTree: (child: ChildProcess, options: KillTreeOptions) => void;

	constructor(options: NodeProcessLauncherOptions = {}) {
		this.#env = options.env ?? process.env;
		this.#platform = options.platform ?? process.platform;
		this.#exists =
			options.exists ??
			((file) => isExecutableFile(file, this.#platform === "win32"));
		this.#onSpawned = options.onSpawned;
		this.#killTree = options.killTree ?? defaultKillTree;
	}

	async launch(request: LaunchRequest): Promise<LaunchResult> {
		const started = performance.now();
		const elapsed = (): number => Math.round(performance.now() - started);
		const { signal } = request;
		if (signal.aborted) return { exitCode: null, durationMs: 0 };
		const env = mergeEnv(this.#env, request.env, this.#platform);
		const file = await this.#locate(request.executable, env);
		if (file === undefined) {
			return { exitCode: null, durationMs: elapsed(), notFound: true };
		}
		// The lookup awaited: an abort meanwhile means nothing starts.
		if (signal.aborted) return { exitCode: null, durationMs: elapsed() };

		const child = spawn(file, [...request.args], {
			cwd: request.cwd,
			env,
			shell: false,
			stdio: ["ignore", "pipe", "pipe"],
			// POSIX: a new session, so the child leads its own process group and has no terminal.
			detached: this.#platform !== "win32",
			windowsHide: true,
		});
		this.#onSpawned?.(child.pid);
		return new Promise<LaunchResult>((resolve, reject) => {
			let settled = false;
			let drain: NodeJS.Timeout | undefined;
			const stop = (): void => {
				try {
					this.#killTree(child, { platform: this.#platform });
				} catch {
					// Not ours to signal (EPERM): nothing more can be done, and an abort listener must not throw.
				}
			};
			const finish = (outcome: () => void): void => {
				if (settled) return;
				settled = true;
				if (drain) clearTimeout(drain);
				signal.removeEventListener("abort", stop);
				outcome();
			};
			signal.addEventListener("abort", stop, { once: true });
			// The signal may have aborted while the process was being spawned: stop it now.
			if (signal.aborted) stop();

			for (const [stream, channel] of [
				[child.stdout, "stdout"],
				[child.stderr, "stderr"],
			] as const) {
				stream?.setEncoding("utf8");
				stream?.on("data", (text: string) => {
					if (!settled)
						request.onOutput?.(channel as LaunchOutputChannel, text);
				});
			}
			const answer = (code: number | null): void =>
				finish(() =>
					resolve({
						exitCode: signal.aborted ? null : code,
						durationMs: elapsed(),
						executablePath: file,
					}),
				);
			// Spawn failures (a missing working folder, no permission): the command never ran.
			child.on("error", (err) => finish(() => reject(err)));
			child.on("exit", (code) => {
				drain = setTimeout(() => {
					child.stdout?.destroy();
					child.stderr?.destroy();
					answer(code);
				}, OUTPUT_DRAIN_MS);
			});
			child.on("close", (code) => answer(code));
		});
	}

	/** The file to run, or undefined when there is none. */
	async #locate(
		executable: string,
		env: NodeJS.ProcessEnv,
	): Promise<string | undefined> {
		if (isAbsolute(executable)) {
			return (await this.#exists(executable)) ? executable : undefined;
		}
		return resolveExecutable(executable, {
			path: lookup(env, "PATH", this.#platform),
			pathExt: lookup(env, "PATHEXT", this.#platform),
			platform: this.#platform,
			exists: this.#exists,
		});
	}
}

/** The app's environment with the request's variables on top (on Windows, names match without case). */
function mergeEnv(
	base: NodeJS.ProcessEnv,
	extra: Readonly<Record<string, string>> | undefined,
	platform: NodeJS.Platform,
): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...base };
	for (const [name, value] of Object.entries(extra ?? {})) {
		if (platform === "win32") {
			for (const key of Object.keys(env)) {
				if (key.toUpperCase() === name.toUpperCase()) delete env[key];
			}
		}
		env[name] = value;
	}
	return env;
}

function lookup(
	env: NodeJS.ProcessEnv,
	name: string,
	platform: NodeJS.Platform,
): string | undefined {
	if (platform !== "win32") return env[name];
	const key = Object.keys(env).find((k) => k.toUpperCase() === name);
	return key === undefined ? undefined : env[key];
}

async function isExecutableFile(
	file: string,
	windows: boolean,
): Promise<boolean> {
	try {
		if (!(await stat(file)).isFile()) return false;
		if (!windows) await access(file, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}
