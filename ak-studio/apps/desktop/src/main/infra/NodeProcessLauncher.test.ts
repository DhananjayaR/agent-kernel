// NodeProcessLauncher tests with real processes, on Linux only (P2-plan ruling 1: Windows and macOS are unit-tested
// through resolveExecutable and killTree with an injected platform, and run for real at the re-entry point). Each
// run is `sh` with an argument list, never a shell string built by the launcher: output arrives per channel, the exit
// status is answered, the environment is the app's with the request's on top, the child leads its own process
// group, a missing tool answers notFound, and an abort at any point stops the whole tree, grandchildren included.
import {
	chmodSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LaunchOutputChannel, LaunchRequest } from "@ak-studio/runtime";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeProcessLauncher, OUTPUT_DRAIN_MS } from "./NodeProcessLauncher";

const linux = process.platform === "linux";
const PATH = process.env.PATH ?? "/usr/bin:/bin";

let dir: string;
/** Processes a test started on purpose outside the launcher's reach; killed after it. */
const strays: number[] = [];
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ak-studio-launcher-"));
});
afterEach(() => {
	for (const pid of strays.splice(0)) {
		try {
			process.kill(pid, "SIGKILL");
		} catch {
			// Already gone.
		}
	}
	rmSync(dir, { recursive: true, force: true });
});

/** A request for `sh -c <script>` with the app's PATH, collecting its output. */
function shell(
	script: string,
	extra: Partial<LaunchRequest> = {},
): { request: LaunchRequest; output: Array<[LaunchOutputChannel, string]> } {
	const output: Array<[LaunchOutputChannel, string]> = [];
	return {
		output,
		request: {
			executable: "sh",
			args: ["-c", script],
			cwd: dir,
			env: { PATH },
			signal: new AbortController().signal,
			onOutput: (channel, text) => output.push([channel, text]),
			...extra,
		},
	};
}

const text = (
	output: Array<[LaunchOutputChannel, string]>,
	channel: LaunchOutputChannel,
): string =>
	output
		.filter(([c]) => c === channel)
		.map(([, t]) => t)
		.join("");

/** Whether a process is still running (a zombie waiting to be reaped counts as gone). */
function running(pid: number): boolean {
	try {
		const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
		return stat.slice(stat.lastIndexOf(")") + 2)[0] !== "Z";
	} catch {
		return false;
	}
}

/** Polls `check` for `ms` at most, timed on the monotonic clock (the wall clock can step on WSL2, either way). */
async function until(check: () => boolean, ms: number): Promise<boolean> {
	const end = performance.now() + ms;
	while (performance.now() < end) {
		if (check()) return true;
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	return check();
}

describe.skipIf(!linux)(
	"NodeProcessLauncher (real processes: Linux only, ruling 1)",
	() => {
		it("passes output on per channel and answers a non-zero exit code", async () => {
			const { request, output } = shell(
				"printf 'one\\ntwo'; printf 'oops' >&2; exit 3",
			);
			const result = await new NodeProcessLauncher().launch(request);
			expect(result.exitCode).toBe(3);
			expect(result.notFound).toBeUndefined();
			expect(result.durationMs).toBeGreaterThanOrEqual(0);
			expect(text(output, "stdout")).toBe("one\ntwo");
			expect(text(output, "stderr")).toBe("oops");
		});

		it("passes the arguments as a list, untouched by any shell", async () => {
			const { request, output } = shell('printf "%s|" "$@"', {
				args: [
					"-c",
					'printf "%s|" "$@"',
					"sh",
					"a b",
					"$HOME",
					"*",
					"; exit 9",
				],
			});
			const result = await new NodeProcessLauncher().launch(request);
			expect(result.exitCode).toBe(0);
			expect(text(output, "stdout")).toBe("a b|$HOME|*|; exit 9|");
		});

		it("runs with the environment it is given: the app's, with the request's PATH and extras on top", async () => {
			const launcher = new NodeProcessLauncher({
				env: { BASE_ONLY: "base", SHARED: "base", PATH: "/nowhere" },
			});
			const { request, output } = shell(
				'printf "%s|%s|%s|%s" "$BASE_ONLY" "$SHARED" "$EXTRA" "$PATH"',
				{ env: { PATH: `${PATH}:/opt/studio`, SHARED: "request", EXTRA: "x" } },
			);
			const result = await launcher.launch(request);
			expect(result.exitCode).toBe(0);
			expect(text(output, "stdout")).toBe(`base|request|x|${PATH}:/opt/studio`);
		});

		it("looks the executable up on the PATH it is given, not the app's", async () => {
			const launcher = new NodeProcessLauncher({ env: { PATH } });
			const { request } = shell("exit 0", { env: { PATH: dir } });
			await expect(launcher.launch(request)).resolves.toEqual({
				exitCode: null,
				durationMs: expect.any(Number),
				notFound: true,
			});
		});

		it("runs in the request's working folder", async () => {
			const { request, output } = shell("pwd");
			await new NodeProcessLauncher().launch(request);
			expect(text(output, "stdout").trim()).toBe(realpathSync(dir));
		});

		it("starts the child as the leader of its own process group", async () => {
			// Field 1 of /proc/<pid>/stat is the pid, field 5 the process group.
			const { request, output } = shell("cut -d ' ' -f 1,5 /proc/$$/stat");
			await new NodeProcessLauncher().launch(request);
			const [pid, group] = text(output, "stdout").trim().split(" ");
			expect(group).toBe(pid);
		});

		it("answers notFound, without starting anything, for a tool on no search path entry", async () => {
			const { request, output } = shell("", {
				executable: "ak-studio-no-such-tool",
				args: [],
			});
			await expect(new NodeProcessLauncher().launch(request)).resolves.toEqual({
				exitCode: null,
				durationMs: expect.any(Number),
				notFound: true,
			});
			expect(output).toEqual([]);
		});

		it("reports the file it resolved for a tool found on the PATH, and for an absolute path", async () => {
			const tool = join(dir, "ak-studio-tool");
			writeFileSync(tool, "#!/bin/sh\nexit 0\n");
			chmodSync(tool, 0o755);
			const found = shell("", {
				executable: "ak-studio-tool",
				args: [],
				env: { PATH: `${dir}:${PATH}` },
			});
			await expect(
				new NodeProcessLauncher().launch(found.request),
			).resolves.toMatchObject({ exitCode: 0, executablePath: tool });
			const absolute = shell("", { executable: tool, args: [] });
			await expect(
				new NodeProcessLauncher().launch(absolute.request),
			).resolves.toMatchObject({ exitCode: 0, executablePath: tool });
		});

		it("reports no file for a tool that is not found", async () => {
			const { request } = shell("", {
				executable: "ak-studio-no-such-tool",
				args: [],
			});
			const result = await new NodeProcessLauncher().launch(request);
			expect(result).not.toHaveProperty("executablePath");
		});

		it("runs an absolute path as it is, and answers notFound when nothing is there", async () => {
			const sh = shell("exit 5", { executable: "/bin/sh" });
			await expect(
				new NodeProcessLauncher().launch(sh.request),
			).resolves.toMatchObject({ exitCode: 5 });
			const missing = shell("", {
				executable: join(dir, ".venv/bin/python"),
				args: [],
			});
			await expect(
				new NodeProcessLauncher().launch(missing.request),
			).resolves.toMatchObject({ exitCode: null, notFound: true });
		});

		it("refuses a relative path with a separator", async () => {
			const { request } = shell("", { executable: "bin/sh" });
			await expect(new NodeProcessLauncher().launch(request)).rejects.toThrow(
				/path separator/,
			);
		});

		it("fails, rather than answering notFound, when the working folder is missing", async () => {
			const { request } = shell("exit 0", { cwd: join(dir, "missing") });
			await expect(new NodeProcessLauncher().launch(request)).rejects.toThrow(
				/ENOENT/,
			);
		});

		it("on abort stops the whole tree: a grandchild that ignores the terminate signal is gone within four seconds", async () => {
			const controller = new AbortController();
			let grandchild = 0;
			const { request } = shell(
				// The shell and its background sleep both ignore SIGTERM; the kill after three seconds ends them.
				`trap '' TERM; sleep 60 & echo "$!"; wait`,
				{
					signal: controller.signal,
					onOutput: (channel, chunk) => {
						if (channel === "stdout" && grandchild === 0) {
							grandchild = Number(chunk.trim());
							controller.abort();
						}
					},
				},
			);
			const started = performance.now();
			const result = await new NodeProcessLauncher().launch(request);
			expect(result.exitCode).toBeNull();
			expect(grandchild).toBeGreaterThan(0);
			strays.push(grandchild);
			expect(
				await until(
					() => !running(grandchild),
					4000 - (performance.now() - started),
				),
			).toBe(true);
		}, 10_000);

		it("starts nothing when the signal aborts while the executable is looked up", async () => {
			const controller = new AbortController();
			const launcher = new NodeProcessLauncher({
				exists: async () => {
					controller.abort();
					return true;
				},
			});
			const { request, output } = shell("touch started", {
				signal: controller.signal,
			});
			await expect(launcher.launch(request)).resolves.toEqual({
				exitCode: null,
				durationMs: expect.any(Number),
			});
			expect(output).toEqual([]);
			expect(existsSync(join(dir, "started"))).toBe(false);
		});

		it("stops the child when the signal aborts between the spawn and the abort listener", async () => {
			const controller = new AbortController();
			let pid = 0;
			const launcher = new NodeProcessLauncher({
				onSpawned: (spawned) => {
					pid = spawned ?? 0;
					controller.abort();
				},
			});
			const { request } = shell("sleep 60", { signal: controller.signal });
			const result = await launcher.launch(request);
			expect(result.exitCode).toBeNull();
			expect(pid).toBeGreaterThan(0);
			strays.push(pid);
			expect(await until(() => !running(pid), 4000)).toBe(true);
		}, 10_000);

		it("answers once the child exits, even while a grandchild still holds its output open", async () => {
			let grandchild = 0;
			const { request } = shell(`sleep 60 & echo "$!"; exit 4`, {
				onOutput: (channel, chunk) => {
					if (channel === "stdout") grandchild = Number(chunk.trim());
				},
			});
			// Timed on the monotonic clock, as `until` is.
			const started = performance.now();
			const result = await new NodeProcessLauncher().launch(request);
			strays.push(grandchild);
			expect(result.exitCode).toBe(4);
			expect(performance.now() - started).toBeLessThan(OUTPUT_DRAIN_MS + 2000);
		}, 10_000);
	},
);
