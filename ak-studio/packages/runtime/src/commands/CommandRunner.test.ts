// CommandRunner tests, on FakeProcessLauncher and a FakeClock (no real process): what reaches the launcher, what
// is recorded and announced (at the start and at the end), the output stream (whole lines, masked, 10,000 kept),
// secrets in variables and arguments, stopping (by the runner, by the caller's signal, by the time limit), the
// 500-record bound and dropping a project's records.
import {
	type CommandRecord,
	ERROR_CODES,
	type StreamChunk,
	StudioFailure,
	streamRead,
} from "@ak-studio/contract";
import { describe, expect, it, vi } from "vitest";
import { EventBus } from "../events";
import {
	FakeClock,
	type FakeLaunchScript,
	FakeProcessLauncher,
} from "../ports/fakes";
import type { LaunchRequest } from "../ports/processLauncher";
import { ServiceRegistry } from "../registry";
import { MASK, SecretMasker } from "../secrets";
import { StreamHub } from "../streams";
import {
	COMMAND_BACKLOG_LINES,
	COMMAND_RECORDS_KEPT,
	CommandRunner,
	STDOUT_CAPTURE_LIMIT,
} from "./CommandRunner";
import { commandsStrings } from "./strings";

/** A flush on the next microtask, so a test reads a stream without driving a scheduler. */
const microtask = (fn: () => void) => {
	let cancelled = false;
	queueMicrotask(() => {
		if (!cancelled) fn();
	});
	return () => {
		cancelled = true;
	};
};

function setup(
	script?: (
		request: LaunchRequest,
	) => FakeLaunchScript | Promise<FakeLaunchScript>,
) {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const emit = vi.spyOn(events, "emit");
	const streams = new StreamHub({ masker, log, schedule: microtask });
	const create = vi.spyOn(streams, "create");
	const release = vi.spyOn(streams, "release");
	const clock = new FakeClock(1_000);
	const launcher = new FakeProcessLauncher(script);
	const toolPath = vi.fn(() => "/opt/tools/bin");
	const runner = new CommandRunner({
		launcher,
		streams,
		events,
		masker,
		clock,
		toolPath,
	});
	const registry = new ServiceRegistry({
		contract: { operations: {}, streams: { "stream.read": streamRead } },
		masker,
		log,
	});
	streams.register(registry as never);
	registry.start();
	/** The records announced, in order. */
	const announced = (): CommandRecord[] =>
		emit.mock.calls.flatMap(([event]) =>
			event.type === "command.recorded" ? [event.record] : [],
		);
	/** A stream's lines once it has ended, read as the renderer reads them. */
	const lines = async (
		streamId: string | undefined,
	): Promise<Array<[string, string]>> => {
		const out: Array<[string, string]> = [];
		let ended = false;
		const result = registry.subscribe("stream.read", { streamId }, (m) => {
			if (!m.ok) throw new Error(m.error.code);
			const batch = m.event as { chunks: StreamChunk[]; ended: boolean };
			for (const chunk of batch.chunks) out.push([chunk.channel, chunk.text]);
			if (batch.ended) ended = true;
		});
		if (!result.ok) throw new Error(result.error.code);
		await vi.waitFor(() => expect(ended).toBe(true));
		return out;
	};
	/** Whether the hub still holds a stream (stream.read answers stream.notFound once it is released). */
	const streamExists = (streamId: string | undefined): boolean => {
		const result = registry.subscribe("stream.read", { streamId }, () => {});
		if (result.ok) result.value();
		return result.ok;
	};
	return {
		runner,
		launcher,
		masker,
		clock,
		toolPath,
		emit,
		create,
		release,
		announced,
		lines,
		streamExists,
	};
}

const request = {
	executable: "uv",
	args: ["run", "--with", "a b", "it's;$(x)"],
	cwd: "/home/studio/project",
};

describe("CommandRunner.run", () => {
	it("hands the launcher the arguments as a list, untouched, with the tool PATH and the request's variables", async () => {
		const { runner, launcher, toolPath } = setup();
		expect(toolPath).not.toHaveBeenCalled();
		await runner.run({ ...request, env: { EXTRA: "1" } });
		const call = launcher.calls[0];
		expect(call?.executable).toBe("uv");
		expect(call?.args).toEqual(["run", "--with", "a b", "it's;$(x)"]);
		expect(call?.cwd).toBe("/home/studio/project");
		expect(call?.env).toEqual({ PATH: "/opt/tools/bin", EXTRA: "1" });
		expect(toolPath).toHaveBeenCalledOnce();
	});

	it("passes on the file the launcher resolved, and reports none when it resolved none", async () => {
		const resolved = setup(() => ({ executablePath: "/usr/bin/tool" }));
		expect(await resolved.runner.run(request)).toMatchObject({
			executablePath: "/usr/bin/tool",
		});
		const none = setup(() => ({}));
		expect(await none.runner.run(request)).not.toHaveProperty("executablePath");
		// The record is unchanged: it names the program asked for.
		expect(resolved.announced()[1]?.executable).toBe(request.executable);
		expect(resolved.announced()[1]).not.toHaveProperty("executablePath");
	});

	it("reports the exit status and the duration, and records the command at its start and at its end", async () => {
		const { runner, clock, announced } = setup(async () => {
			await clock.advance(250);
			return { exitCode: 3, output: [["stdout", "v1\n"]] };
		});
		const result = await runner.run({ ...request, projectId: "p1" });
		expect(result).toEqual({
			commandId: expect.any(String),
			exitCode: 3,
			durationMs: 250,
			stopped: false,
			notFound: false,
			stdout: "v1\n",
		});
		const [start, end] = announced();
		expect(announced()).toHaveLength(2);
		expect(start).toEqual({
			id: result.commandId,
			projectId: "p1",
			source: "app",
			executable: "uv",
			args: request.args,
			cwd: request.cwd,
			env: [],
			state: "running",
			startedAt: 1_000,
			streamId: expect.any(String),
		});
		expect(end).toEqual({
			...start,
			state: "ended",
			endedAt: 1_250,
			exitCode: 3,
		});
	});

	it("answers notFound for a tool that is not there, and still records it, with an info line", async () => {
		const { runner, announced, lines } = setup(() => ({ notFound: true }));
		const result = await runner.run(request);
		expect(result).toMatchObject({
			notFound: true,
			exitCode: null,
			stopped: false,
		});
		expect(announced().map((r) => r.state)).toEqual(["running", "ended"]);
		expect(announced()[1]?.exitCode).toBeNull();
		// The record says so, so the Commands view reads "Not found", not "Ended by a signal" (Task 16 fix round 1).
		expect(announced()[1]?.notFound).toBe(true);
		expect(runner.list()[0]?.notFound).toBe(true);
		expect(await lines(announced()[1]?.streamId)).toEqual([
			["info", commandsStrings.notFound("uv")],
		]);
	});

	it("writes whole lines to a stream that keeps 10,000 lines: a line and a secret split over two chunks are one masked row", async () => {
		const { runner, masker, create, lines, announced } = setup(() => ({
			output: [
				["stdout", "first li"],
				["stdout", "ne\npw=hunt"],
				["stderr", "warn\n"],
				["stdout", "er22\n\nlast"],
			],
		}));
		masker.add("hunter22");
		await runner.run(request);
		expect(create).toHaveBeenCalledWith({ backlogLines: 10_000 });
		expect(COMMAND_BACKLOG_LINES).toBe(10_000);
		expect(await lines(announced()[0]?.streamId)).toEqual([
			["stdout", "first line"],
			["stderr", "warn"],
			["stdout", `pw=${MASK}`],
			["stdout", ""],
			["stdout", "last"],
		]);
	});

	it("keeps at most the first 64 KB of stdout for the caller, and none of stderr", async () => {
		const big = "a".repeat(STDOUT_CAPTURE_LIMIT + 10);
		const { runner } = setup(() => ({
			output: [
				["stderr", "noise"],
				["stdout", "x"],
				["stdout", big],
			],
		}));
		const { stdout } = await runner.run(request);
		expect(STDOUT_CAPTURE_LIMIT).toBe(64 * 1024);
		expect(stdout).toHaveLength(STDOUT_CAPTURE_LIMIT);
		expect(stdout.startsWith("xa")).toBe(true);
	});

	it("records a secret-looking variable, or one whose value is a known secret, by name only; a plain one keeps its value", async () => {
		const { runner, launcher, masker, announced } = setup();
		masker.add("hunter22");
		await runner.run({
			...request,
			args: ["--password", "hunter22"],
			cwd: "/home/hunter22/project",
			env: {
				OPENAI_API_KEY: "sk-not-known-yet",
				SOMETHING: "hunter22",
				UV_CACHE_DIR: "/tmp/cache",
			},
		});
		const [start] = announced();
		expect(start?.env).toEqual([
			{ name: "OPENAI_API_KEY" },
			{ name: "SOMETHING" },
			{ name: "UV_CACHE_DIR", value: "/tmp/cache" },
		]);
		// A known secret in an argument or the folder is masked; the launcher still gets the real values.
		expect(start?.args).toEqual(["--password", MASK]);
		expect(start?.cwd).toBe(`/home/${MASK}/project`);
		expect(launcher.calls[0]?.args).toEqual(["--password", "hunter22"]);
		expect(launcher.calls[0]?.env?.OPENAI_API_KEY).toBe("sk-not-known-yet");
	});

	it("still ends the record and the stream when the launcher fails, and rejects with its error", async () => {
		const { runner, announced, lines } = setup(() => {
			throw new Error("spawn failed");
		});
		await expect(runner.run(request)).rejects.toThrow("spawn failed");
		expect(announced().map((r) => r.state)).toEqual(["running", "ended"]);
		expect(announced()[1]?.exitCode).toBeNull();
		expect(await lines(announced()[1]?.streamId)).toEqual([
			["info", commandsStrings.launchFailed("spawn failed")],
		]);
	});

	it("ends the record when onStart throws, and rejects with its error", async () => {
		const { runner, launcher, announced } = setup();
		await expect(
			runner.run(request, {
				onStart: () => {
					throw new Error("hook failed");
				},
			}),
		).rejects.toThrow("hook failed");
		expect(launcher.calls).toHaveLength(0);
		expect(announced().map((r) => r.state)).toEqual(["running", "ended"]);
	});

	it("calls onStart with the command's id before the process ends", async () => {
		let seen: string | undefined;
		const { runner } = setup(() => {
			expect(seen).toBeDefined();
			return {};
		});
		const { commandId } = await runner.run(request, {
			onStart: (id) => {
				seen = id;
			},
		});
		expect(seen).toBe(commandId);
	});
});

describe("stopping a command", () => {
	it("stop aborts a running command: it answers stopped, and the record ends stopped", async () => {
		const { runner, announced, lines } = setup(() => ({ hang: true }));
		const running = runner.run(request);
		await vi.waitFor(() => expect(announced()).toHaveLength(1));
		const id = announced()[0]?.id as string;
		runner.stop(id);
		const result = await running;
		expect(result).toMatchObject({ stopped: true, exitCode: null });
		expect(announced()[1]).toMatchObject({ state: "stopped", exitCode: null });
		expect(await lines(announced()[1]?.streamId)).toEqual([
			["info", commandsStrings.stopped],
		]);
		// Stopping an ended command does nothing; an unknown one is command.notFound.
		expect(() => runner.stop(id)).not.toThrow();
		expect(announced()).toHaveLength(2);
		let thrown: unknown;
		try {
			runner.stop("command-nope");
		} catch (err) {
			thrown = err;
		}
		expect(thrown).toBeInstanceOf(StudioFailure);
		expect((thrown as StudioFailure).error.code).toBe(
			ERROR_CODES.commandNotFound,
		);
	});

	it("stops when the caller's signal aborts (a job's cancel)", async () => {
		const { runner, announced } = setup(() => ({ hang: true }));
		const controller = new AbortController();
		const running = runner.run({ ...request, signal: controller.signal });
		await vi.waitFor(() => expect(announced()).toHaveLength(1));
		controller.abort();
		expect(await running).toMatchObject({ stopped: true });
		expect(announced()[1]?.state).toBe("stopped");
	});

	it("starts nothing for a signal that is already aborted: the launcher is not called, onStart is not called, and the record ends stopped", async () => {
		const { runner, launcher, announced, lines } = setup();
		const controller = new AbortController();
		controller.abort();
		const onStart = vi.fn();
		const result = await runner.run(
			{ ...request, signal: controller.signal },
			{ onStart },
		);
		expect(launcher.calls).toHaveLength(0);
		expect(onStart).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			stopped: true,
			exitCode: null,
			notFound: false,
			stdout: "",
		});
		expect(announced().map((r) => r.state)).toEqual(["running", "stopped"]);
		expect(announced()[1]?.exitCode).toBeNull();
		expect(await lines(announced()[1]?.streamId)).toEqual([
			["info", commandsStrings.stopped],
		]);
	});

	it("stops a command that runs past its time limit, and says so in an info line", async () => {
		const { runner, clock, announced, lines } = setup(() => ({
			hang: true,
			output: [["stdout", "working\n"]],
		}));
		const running = runner.run({ ...request, timeoutMs: 10_000 });
		await vi.waitFor(() => expect(clock.sleeping).toBe(1));
		await clock.advance(9_999);
		expect(announced()).toHaveLength(1);
		await clock.advance(1);
		const result = await running;
		expect(result).toMatchObject({ stopped: true, durationMs: 10_000 });
		expect(announced()[1]?.state).toBe("stopped");
		expect(await lines(announced()[1]?.streamId)).toEqual([
			["stdout", "working"],
			["info", commandsStrings.timedOut(10_000)],
		]);
	});

	it("cancels the time limit's wait once the command ends", async () => {
		const { runner, clock } = setup();
		await runner.run({ ...request, timeoutMs: 10_000 });
		expect(clock.sleeping).toBe(0);
	});
});

describe("the records", () => {
	it("lists the app's records with no project, and the app's and that project's with one", async () => {
		const { runner } = setup();
		const app = await runner.run(request);
		const p1 = await runner.run({ ...request, projectId: "p1" });
		await runner.run({ ...request, projectId: "p2" });
		expect(runner.list().map((r) => r.id)).toEqual([app.commandId]);
		expect(runner.list("p1").map((r) => r.id)).toEqual([
			app.commandId,
			p1.commandId,
		]);
	});

	it("lists records masked with what the masker knows now", async () => {
		const { runner, masker } = setup();
		await runner.run({
			...request,
			args: ["late-secret"],
			env: { V: "late-secret" },
		});
		masker.add("late-secret");
		expect(runner.list()[0]).toMatchObject({
			args: [MASK],
			env: [{ name: "V" }],
		});
	});

	it(`keeps ${COMMAND_RECORDS_KEPT}: the oldest ended record leaves and its stream is released`, async () => {
		expect(COMMAND_RECORDS_KEPT).toBe(500);
		const { runner, launcher, announced, streamExists, release } = setup(
			(call) => (call.executable === "server" ? { hang: true } : {}),
		);
		// The oldest is still running: it is kept, and the oldest ended one goes instead.
		void runner.run({ ...request, executable: "server" });
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
		const first = await runner.run(request);
		for (let i = 0; i < COMMAND_RECORDS_KEPT - 2; i++)
			await runner.run(request);
		expect(runner.list()).toHaveLength(COMMAND_RECORDS_KEPT);
		expect(release).not.toHaveBeenCalled();
		await runner.run(request);
		const ids = runner.list().map((r) => r.id);
		expect(ids).toHaveLength(COMMAND_RECORDS_KEPT);
		expect(ids).not.toContain(first.commandId);
		expect(ids[0]).toBe(announced()[0]?.id);
		const firstStream = announced().find(
			(r) => r.id === first.commandId,
		)?.streamId;
		expect(release).toHaveBeenCalledExactlyOnceWith(firstStream);
		expect(streamExists(firstStream)).toBe(false);
	});

	it("dropProject removes a project's records (stopping a running one) and releases their streams; the app's stay", async () => {
		const { runner, announced, streamExists } = setup((call) =>
			call.args[0] === "serve" ? { hang: true } : {},
		);
		const app = await runner.run(request);
		const done = await runner.run({ ...request, projectId: "p1" });
		const running = runner.run({
			...request,
			args: ["serve"],
			projectId: "p1",
		});
		await vi.waitFor(() => expect(runner.list("p1")).toHaveLength(3));
		const before = announced().length;
		runner.dropProject("p1");
		expect(runner.list("p1").map((r) => r.id)).toEqual([app.commandId]);
		expect(await running).toMatchObject({ stopped: true });
		// A dropped command is not announced again, and its released stream is not touched.
		expect(announced()).toHaveLength(before);
		const doneStream = announced().find(
			(r) => r.id === done.commandId,
		)?.streamId;
		expect(streamExists(doneStream)).toBe(false);
		expect(streamExists(runner.list()[0]?.streamId)).toBe(true);
		expect(() => runner.stop(done.commandId)).toThrow(StudioFailure);
	});
});
