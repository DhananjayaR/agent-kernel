// KernelService's tests (P2 spec 2.4, ruling 15): the OAK version from each source alone (the environment, uv.lock,
// the pyproject.toml constraint, none), the fast answer published before the environment's and replaced by it, the
// floor and read-only flag, a pyproject.toml that does not parse, a probe that answers nothing useful or runs past
// its limit, the interpreter's path, `kernel.version` and `kernel.resolve` through a real ServiceRegistry, and the
// capability checker and domain events each answer writes. The project's files are a FakeProjectFs; the
// interpreter is a FakeProcessLauncher script; the clock is a FakeClock.
import {
	type Contract,
	contract,
	type Job,
	type JobId,
	type KernelReading,
	type OperationMap,
	type StreamChunk,
} from "@ak-studio/contract";
import { KERNEL_CATALOG, KNOWN_UP_TO } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { CatalogCapabilityChecker } from "../capabilities";
import { CommandRunner } from "../commands/CommandRunner";
import { EventBus } from "../events";
import { JobService } from "../jobs";
import {
	FakeClock,
	type FakeLaunchScript,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
} from "../ports/fakes";
import type { LaunchRequest } from "../ports/processLauncher";
import { ServiceRegistry } from "../registry";
import { ProjectScopes } from "../scope";
import { SecretMasker } from "../secrets";
import { SessionService } from "../sessions";
import { StreamHub } from "../streams";
import {
	KernelService,
	PROBE_TIMEOUT_MS,
	recentVersionOf,
} from "./KernelService";
import { PROBE_SCRIPT } from "./probe";
import { kernelStrings } from "./strings";

/**
 * A started registry serving exactly what KernelService registers (and the shared job, session and stream
 * operations), the core services behind it, the FakeClock it waits on, the FakeProcessLauncher its commands run
 * on, `lines`, which reads a stream, and
 * `runUntil` and `stepOnce`, which move the clock for a job.
 */
function serve(
	options: {
		platform?: "linux" | "win32" | "browser";
		/** What the project's interpreter does (default: it is not there). */
		probe?: (
			request: LaunchRequest,
		) => FakeLaunchScript | Promise<FakeLaunchScript>;
	} = {},
) {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const streams = new StreamHub({ masker, log });
	const scopes = new ProjectScopes({ masker, log });
	const clock = new FakeClock();
	// Processes run nothing: script the launcher (`launcher`) for a command the service runs.
	const launcher = new FakeProcessLauncher(
		options.probe ?? (() => ({ notFound: true })),
	);
	const capabilities = new CatalogCapabilityChecker({
		catalog: KERNEL_CATALOG,
	});
	const toolPath = () => "/opt/tools/bin";
	const commandRunner = new CommandRunner({
		launcher,
		streams,
		events,
		masker,
		clock,
		toolPath,
	});
	const jobs = new JobService({
		events,
		streams,
		scopes,
		records: new InMemoryJobRecordStore(),
		masker,
		commandRunner,
		log,
	});
	const sessions = new SessionService({ events, streams, scopes, masker, log });
	const handlers = new Map<string, (input: never) => unknown>();
	const kernel = new KernelService({
		app: { version: "1.2.3", platform: options.platform ?? "linux" },
		clock,
		projectFs: (root) => new FakeProjectFs(root),
		watcher: new FakeWatcher(),
		recent: new InMemoryRecentStore(),
		log,
		home: "/home/studio",
		toolPath,
		commandRunner,
		jobs,
		sessions,
		streams,
		events,
		scopes,
		masker,
		capabilities,
		confirmClose: async () => "close" as const,
	});
	kernel.register({
		handle: (name, handler) => {
			handlers.set(name, handler as (input: never) => unknown);
		},
	});
	const names = [...handlers.keys()];
	// The shared operations the renderer answers, cancels, starts and stops with (job.cancel, jobs.list, ...).
	const core = new Map<string, (input: never) => unknown>();
	const collect = {
		handle: (name: string, handler: (input: never) => unknown) => {
			core.set(name, handler);
		},
	};
	jobs.register(collect as never);
	sessions.register(collect as never);
	const served: Contract = {
		operations: Object.fromEntries(
			[...names, ...core.keys()].map((name) => [
				name,
				contract.operations[name as keyof typeof contract.operations],
			]),
		) as OperationMap,
		streams: { "stream.read": contract.streams["stream.read"] },
	};
	const registry = new ServiceRegistry({ contract: served, masker, log });
	for (const [name, handler] of [...handlers, ...core])
		registry.handle(name, handler as never);
	streams.register(registry as never);
	registry.start();
	/** The lines of a stream so far (a job's or session's `streamId`), read as the renderer reads them. */
	const lines = async (streamId: string | undefined): Promise<string[]> => {
		const texts: string[] = [];
		let batches = 0;
		registry.subscribe("stream.read", { streamId }, (message) => {
			if (!message.ok) throw new Error(message.error.code);
			batches += 1;
			for (const chunk of (message.event as { chunks: StreamChunk[] }).chunks)
				texts.push(chunk.text);
		});
		await vi.waitFor(() => expect(batches).toBeGreaterThan(0));
		return texts;
	};
	/**
	 * Moves the clock on a second at a time until the job `jobId` (default: the oldest listed) is in `state`, and
	 * returns it. A job that asks the user stops at `waiting-for-user` until the test answers with `job.respond`.
	 */
	const runUntil = async (state: Job["state"], jobId?: JobId): Promise<Job> => {
		for (let second = 0; second < 1000; second += 1) {
			const job = jobs
				.list()
				.find((j) => jobId === undefined || j.id === jobId);
			if (job?.state === state) return job;
			await clock.advance(1000);
		}
		throw new Error(`the job never reached ${state}`);
	};
	/**
	 * One step of a runner that sleeps on the clock: waits until a sleep is pending (moving the clock before the
	 * runner reaches its sleep moves nothing), then moves the clock on by `ms`.
	 */
	const stepOnce = async (ms: number): Promise<void> => {
		await vi.waitFor(() => expect(clock.sleeping).toBeGreaterThan(0));
		await clock.advance(ms);
	};
	/** Opens a project at ROOT whose folder holds `files`; answers its scope and its ProjectFs. */
	const open = (files: Record<string, string>, root = ROOT) => {
		const fs = new FakeProjectFs(root, files);
		const scope = scopes.open(PID, { root, fs });
		return { scope, fs };
	};
	return {
		registry,
		kernel,
		capabilities,
		open,
		jobs,
		sessions,
		streams,
		events,
		scopes,
		clock,
		launcher,
		commandRunner,
		lines,
		runUntil,
		stepOnce,
		names,
		masker,
	};
}

const PID = "p1";
const ROOT = "/projects/support-triage";

const PYPROJECT = (dependency = "agentkernel[openai,langgraph,adk]>=0.10.2") =>
	`[project]\nname = "x"\nversion = "0.1.0"\ndependencies = [\n    ${JSON.stringify(dependency)},\n]\n`;
const LOCK = (version: string) =>
	`version = 1\nrevision = 3\n\n[[package]]\nname = "agentkernel"\nversion = "${version}"\nsource = { registry = "https://pypi.org/simple" }\n`;
const PROBE = (answer: object): FakeLaunchScript => ({
	output: [["stdout", `${JSON.stringify(answer)}\n`]],
});
const ENV = PROBE({
	version: "0.10.2",
	python: "3.12.8",
	frameworks: ["openai", "langgraph", "adk"],
});

describe("KernelService", () => {
	it("registers the Kernel feature's operations, and no other", () => {
		const { names } = serve();
		expect(names.sort()).toEqual(["kernel.resolve", "kernel.version"]);
	});

	it("serves the shared job and session operations beside them", async () => {
		const { registry } = serve();
		expect(await registry.request("jobs.list", {})).toEqual({
			ok: true,
			value: { jobs: [] },
		});
	});

	describe("each source alone", () => {
		it("the environment: the installed version, its Python and frameworks", async () => {
			const { kernel, open, capabilities, registry } = serve({
				probe: () => ENV,
			});
			const { scope } = open({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.10.1"),
			});
			const reading = await kernel.resolve(PID);
			expect(reading.version).toEqual({
				state: "resolved",
				version: "0.10.2",
				source: "environment",
				installed: true,
				constraint: ">=0.10.2",
				support: "supported",
				gateVersion: "0.10.2",
			});
			expect(reading).toMatchObject({
				pythonVersion: "3.12.8",
				pythonEnvironment: "ready",
				frameworks: ["openai", "langgraph", "adk"],
				extras: ["openai", "langgraph", "adk"],
				knownUpTo: KNOWN_UP_TO,
				floor: "0.10.0",
				dependency: { extras: ["openai", "langgraph", "adk"] },
			});
			expect(capabilities.status("framework.maf", PID)).toBe("available");
			expect(scope.readOnly).toBe(false);
			expect(
				await registry.request("kernel.version", { projectId: PID }),
			).toEqual({ ok: true, value: reading });
		});

		it("uv.lock: the locked version, not installed, when there is no environment", async () => {
			const { kernel, open } = serve();
			open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.10.1") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toEqual({
				state: "resolved",
				version: "0.10.1",
				source: "lock",
				installed: false,
				constraint: ">=0.10.2",
				support: "supported",
				gateVersion: "0.10.1",
			});
			expect(reading.pythonEnvironment).toBe("none");
			expect(reading.pythonVersion).toBeUndefined();
			expect(reading.frameworks).toEqual([]);
		});

		it("the constraint: not installed, gating on its lower bound", async () => {
			const { kernel, open, capabilities } = serve();
			open({ "pyproject.toml": PYPROJECT("agentkernel[openai]>=0.10") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toEqual({
				state: "resolved",
				version: "0.10.0",
				source: "constraint",
				installed: false,
				constraint: ">=0.10",
				support: "supported",
				gateVersion: "0.10.0",
			});
			expect(capabilities.status("framework.maf", PID)).toBe("available");
			// config.registry came in 0.10.2: the constraint allows older, so the gate stays closed.
			expect(capabilities.status("config.registry", PID)).toBe("needs-upgrade");
		});

		it("none: unknown, saying agentkernel is not a dependency", async () => {
			const { kernel, open, capabilities } = serve();
			open({ "pyproject.toml": PYPROJECT("httpx>=0.27") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toEqual({
				state: "unknown",
				cause: "noDependency",
				reason: kernelStrings.reasons.noDependency,
			});
			expect(capabilities.status("framework.maf", PID)).toBe("unknown");
		});

		it("a constraint with no lower bound: unknown with its own reason, which says what to do", async () => {
			const { kernel, open, capabilities } = serve();
			open({ "pyproject.toml": PYPROJECT("agentkernel<0.11") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toEqual({
				state: "unknown",
				cause: "noLowerBound",
				reason: kernelStrings.reasons.noLowerBound,
			});
			expect(kernelStrings.reasons.noLowerBound).toMatch(
				/no lower bound for agentkernel/,
			);
			expect(kernelStrings.reasons.noLowerBound).toMatch(/uv sync/);
			expect(kernelStrings.reasons.noLowerBound).not.toMatch(/wait/i);
			expect(capabilities.status("framework.maf", PID)).toBe("unknown");
		});

		it("an environment without agentkernel is ready, and the lock answers the version", async () => {
			const { kernel, open } = serve({
				probe: () => PROBE({ version: null, python: "3.13.1", frameworks: [] }),
			});
			open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.10.2") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toMatchObject({ source: "lock" });
			expect(reading).toMatchObject({
				pythonEnvironment: "ready",
				pythonVersion: "3.13.1",
			});
		});

		it("a project with no pyproject.toml takes its version from the environment", async () => {
			const { kernel, open } = serve({ probe: () => ENV });
			open({ "config.yaml": "", "app.py": "" });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toMatchObject({
				source: "environment",
				version: "0.10.2",
			});
			expect(reading.extras).toEqual([]);
			// No agentkernel line: nothing to keep in an upgrade command.
			expect(reading.dependency).toBeUndefined();
			expect("upgradeCommand" in reading).toBe(false);
		});
	});

	describe("dependency: the pieces of the line an upgrade command keeps (fix round 1)", () => {
		it("keeps the marker, its quotes as single quotes", async () => {
			const { kernel, open } = serve();
			open({
				"pyproject.toml": PYPROJECT(
					'agentkernel[openai]>=0.10.2; python_version >= "3.12"',
				),
			});
			expect((await kernel.resolve(PID)).dependency).toEqual({
				extras: ["openai"],
				marker: "python_version >= '3.12'",
			});
		});

		it("is absent when a piece of the line is something a shell would act on", async () => {
			const { kernel, open } = serve();
			open({
				"pyproject.toml": PYPROJECT(
					'agentkernel[openai]>=0.10.2; python_version >= "$(touch x)"',
				),
			});
			const reading = await kernel.resolve(PID);
			expect(reading.dependency).toBeUndefined();
			// The extras are still reported as the project's.
			expect(reading.extras).toEqual(["openai"]);
		});

		it("is in kernel.version's answer, plain, for CatalogProvider to build a command for any since", async () => {
			const { registry, kernel, open } = serve();
			open({ "pyproject.toml": PYPROJECT() });
			await kernel.resolve(PID);
			expect(
				await registry.request("kernel.version", { projectId: PID }),
			).toMatchObject({
				ok: true,
				value: { dependency: { extras: ["openai", "langgraph", "adk"] } },
			});
		});
	});

	it("publishes the fast answer before the environment's, and replaces it", async () => {
		let release: () => void = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const { kernel, open, capabilities, events, registry } = serve({
			probe: async () => {
				await held;
				return ENV;
			},
		});
		const emit = vi.spyOn(events, "emit");
		open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.9.3") });
		const resolving = kernel.resolve(PID);
		await vi.waitFor(() =>
			expect(emit).toHaveBeenCalledWith({
				type: "domain.changed",
				domain: "kernel",
				projectId: PID,
			}),
		);
		// The lock's answer, while the interpreter has not answered.
		expect(capabilities.status("framework.maf", PID)).toBe("needs-upgrade");
		const fast = await registry.request("kernel.version", { projectId: PID });
		expect(fast).toMatchObject({
			ok: true,
			value: { version: { source: "lock", version: "0.9.3" } },
		});
		release();
		const reading = await resolving;
		expect(reading.version).toMatchObject({
			source: "environment",
			version: "0.10.2",
		});
		expect(capabilities.status("framework.maf", PID)).toBe("available");
		expect(
			emit.mock.calls.filter(
				([event]) =>
					event.type === "domain.changed" && event.domain === "kernel",
			),
		).toHaveLength(2);
	});

	describe("a re-resolve keeps the last final answer until its own (P2 Task 15, fix round 1)", () => {
		/** A project resolved once with the environment answering `first`; the probe is then held until released. */
		const resolvedOnce = async (
			files: Record<string, string>,
			first: FakeLaunchScript = ENV,
		) => {
			let next: (
				request: LaunchRequest,
			) => FakeLaunchScript | Promise<FakeLaunchScript> = () => first;
			const served = serve({ probe: (request) => next(request) });
			const { scope, fs } = served.open(files);
			await served.kernel.resolve(PID);
			let release: (script: FakeLaunchScript) => void = () => {};
			next = () =>
				new Promise<FakeLaunchScript>((resolve) => {
					release = resolve;
				});
			return {
				...served,
				scope,
				fs,
				release: (script: FakeLaunchScript) => release(script),
			};
		};

		it("an edit during an installed answer never publishes installed: false while the probe runs", async () => {
			const s = await resolvedOnce({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.10.2"),
			});
			const emit = vi.spyOn(s.events, "emit");
			const resolving = s.kernel.resolve(PID);
			await vi.waitFor(() => expect(s.launcher.calls).toHaveLength(2));
			expect(s.kernel.version({ projectId: PID }).version).toMatchObject({
				source: "environment",
				installed: true,
				version: "0.10.2",
			});
			expect(
				emit.mock.calls.filter(
					([event]) =>
						event.type === "domain.changed" && event.domain === "kernel",
				),
			).toHaveLength(0);
			s.release(ENV);
			await resolving;
			expect(s.kernel.version({ projectId: PID }).version).toMatchObject({
				source: "environment",
				installed: true,
			});
		});

		it("a below-floor lock with an above-floor environment never raises readOnly during the probe", async () => {
			const s = await resolvedOnce({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.9.3"),
			});
			expect(s.scope.readOnly).toBe(false);
			const resolving = s.kernel.resolve(PID);
			await vi.waitFor(() => expect(s.launcher.calls).toHaveLength(2));
			expect(s.scope.readOnly).toBe(false);
			expect(s.capabilities.status("framework.maf", PID)).toBe("available");
			s.release(ENV);
			await resolving;
			expect(s.scope.readOnly).toBe(false);
		});

		it("a re-resolve cancelled mid-probe leaves the previous final answer and readOnly as they were", async () => {
			const s = await resolvedOnce({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.9.3"),
			});
			const before = s.kernel.version({ projectId: PID });
			await s.registry.request("kernel.resolve", { projectId: PID });
			await vi.waitFor(() => expect(s.launcher.calls).toHaveLength(2));
			// The interpreter now runs until it is stopped.
			s.release({ hang: true });
			await s.registry.request("job.cancel", {
				jobId: s.jobs.list()[0]?.id,
			});
			await s.runUntil("cancelled");
			expect(s.kernel.version({ projectId: PID })).toEqual(before);
			expect(s.scope.readOnly).toBe(false);
		});

		it("still tells its listener the resolve started (the previous answer, not settled), then the final one", async () => {
			const s = await resolvedOnce({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.10.2"),
			});
			const heard: Array<[string, boolean]> = [];
			s.kernel.onReading((_projectId, reading, settled) => {
				heard.push([
					reading.version.state === "resolved"
						? reading.version.source
						: reading.version.state,
					settled,
				]);
			});
			const resolving = s.kernel.resolve(PID);
			await vi.waitFor(() => expect(s.launcher.calls).toHaveLength(2));
			s.release(ENV);
			await resolving;
			expect(heard).toEqual([
				["environment", false],
				["environment", true],
			]);
		});
	});

	describe("support", () => {
		it("0.9.3 is below the floor and sets readOnly: the scope refuses writes, and still reads", async () => {
			const { kernel, open } = serve();
			const { scope } = open({
				"pyproject.toml": PYPROJECT("agentkernel[openai]==0.9.3"),
				"uv.lock": LOCK("0.9.3"),
			});
			const reading = await kernel.resolve(PID);
			expect(reading.version).toMatchObject({
				support: "belowFloor",
				gateVersion: "0.9.3",
			});
			expect(scope.readOnly).toBe(true);
			const { revision } = await scope.fs.read("uv.lock");
			await expect(
				scope.fs.write("uv.lock", "", revision),
			).rejects.toMatchObject({ error: { code: "project.readOnly" } });
		});

		it("a newer environment lifts the lock's below-floor answer", async () => {
			let answer: FakeLaunchScript = { notFound: true };
			const { kernel, open } = serve({ probe: () => answer });
			const { scope } = open({
				"pyproject.toml": PYPROJECT(),
				"uv.lock": LOCK("0.9.3"),
			});
			await kernel.resolve(PID);
			expect(scope.readOnly).toBe(true);
			answer = ENV;
			await kernel.resolve(PID);
			expect(scope.readOnly).toBe(false);
		});

		describe("from an installed 0.9.3 (read-only), only a final answer lowers readOnly (fix round 1)", () => {
			/** A project whose environment answered 0.9.3; `next` is what the interpreter does from then on. */
			const belowFloor = async (files: Record<string, string>) => {
				let next: (
					request: LaunchRequest,
				) => FakeLaunchScript | Promise<FakeLaunchScript> = () =>
					PROBE({ version: "0.9.3", python: "3.12.8", frameworks: [] });
				const served = serve({ probe: (request) => next(request) });
				const { scope, fs } = served.open(files);
				await served.kernel.resolve(PID);
				expect(scope.readOnly).toBe(true);
				return {
					...served,
					scope,
					fs,
					// Not `then`: an object with a `then` method is awaited as a promise.
					probeNext: (script: typeof next) => {
						next = script;
					},
				};
			};

			it("keeps it, and the installed answer, while the probe runs though the lock says 0.10.2, and lowers it on a final 0.10.2", async () => {
				const s = await belowFloor({
					"pyproject.toml": PYPROJECT(),
					"uv.lock": LOCK("0.10.2"),
				});
				let release: () => void = () => {};
				const held = new Promise<void>((resolve) => {
					release = resolve;
				});
				s.probeNext(async () => {
					await held;
					return ENV;
				});
				const emit = vi.spyOn(s.events, "emit");
				const resolving = s.kernel.resolve(PID);
				await vi.waitFor(() =>
					expect(s.launcher.calls.length).toBeGreaterThanOrEqual(2),
				);
				// A re-resolve publishes no fast answer (P2 Task 15 fix round 1): the last final answer stands.
				expect(s.kernel.version({ projectId: PID }).version).toMatchObject({
					source: "environment",
					version: "0.9.3",
				});
				expect(
					emit.mock.calls.filter(
						([event]) =>
							event.type === "domain.changed" && event.domain === "kernel",
					),
				).toHaveLength(0);
				expect(s.scope.readOnly).toBe(true);
				release();
				await resolving;
				expect(s.scope.readOnly).toBe(false);
			});

			it("keeps it when the resolve is cancelled mid-probe", async () => {
				const s = await belowFloor({
					"pyproject.toml": PYPROJECT(),
					"uv.lock": LOCK("0.10.2"),
				});
				s.probeNext(() => ({ hang: true }));
				const calls = s.launcher.calls.length;
				await s.registry.request("kernel.resolve", { projectId: PID });
				await vi.waitFor(() => expect(s.launcher.calls.length).toBe(calls + 1));
				await s.registry.request("job.cancel", {
					jobId: s.jobs.list()[0]?.id,
				});
				await s.runUntil("cancelled");
				expect(s.scope.readOnly).toBe(true);
			});

			it("keeps it when pyproject.toml cannot be parsed (unknown)", async () => {
				const s = await belowFloor({
					"pyproject.toml": PYPROJECT(),
					"uv.lock": LOCK("0.10.2"),
				});
				s.fs.setFile("pyproject.toml", "[project\nname = ");
				const reading = await s.kernel.resolve(PID);
				expect(reading.version.state).toBe("unknown");
				expect(s.scope.readOnly).toBe(true);
			});

			it("lowers it when the final answer falls back to a supported lock (no interpreter now)", async () => {
				const s = await belowFloor({
					"pyproject.toml": PYPROJECT(),
					"uv.lock": LOCK("0.10.2"),
				});
				s.probeNext(() => ({ notFound: true }));
				await s.kernel.resolve(PID);
				expect(s.scope.readOnly).toBe(false);
			});

			// The installed package has not changed because the interpreter could not answer this time (final review M2).
			it.each<[string, () => FakeLaunchScript, boolean]>([
				["exits with an error", () => ({ ...ENV, exitCode: 1 }), false],
				[
					"prints something that is not JSON",
					() => ({
						output: [["stdout", "Traceback (most recent call last):\n"]],
					}),
					false,
				],
				["runs past 15 seconds", () => ({ hang: true }), true],
			])(
				"keeps it when the interpreter is there but %s, though the lock says 0.10.2",
				async (_what, probe, hangs) => {
					const s = await belowFloor({
						"pyproject.toml": PYPROJECT(),
						"uv.lock": LOCK("0.10.2"),
					});
					s.probeNext(probe);
					// Twice: a second probe with no answer still remembers the installed 0.9.3 of the first.
					for (let round = 0; round < 2; round += 1) {
						const resolving = s.kernel.resolve(PID);
						if (hangs) await s.stepOnce(PROBE_TIMEOUT_MS);
						const reading = await resolving;
						expect(reading.pythonEnvironment).toBe("unreadable");
						expect(s.scope.readOnly).toBe(true);
					}
					// An interpreter that answers again decides it.
					s.probeNext(() => ENV);
					await s.kernel.resolve(PID);
					expect(s.scope.readOnly).toBe(false);
				},
			);

			it("lowers it on a supported lock when the interpreter that fails had answered with no OAK installed", async () => {
				const s = await belowFloor({
					"pyproject.toml": PYPROJECT(),
					"uv.lock": LOCK("0.9.3"),
				});
				// The environment now has no agentkernel: the lock's 0.9.3 keeps it read-only.
				s.probeNext(() => PROBE({ python: "3.12.8", frameworks: [] }));
				await s.kernel.resolve(PID);
				expect(s.scope.readOnly).toBe(true);
				s.fs.setFile("uv.lock", LOCK("0.10.2"));
				s.probeNext(() => ({ ...ENV, exitCode: 1 }));
				await s.kernel.resolve(PID);
				expect(s.scope.readOnly).toBe(false);
			});
		});

		it("0.12.0 is newer, and gates as KNOWN_UP_TO while showing its own version", async () => {
			const { kernel, open, capabilities } = serve();
			open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.12.0") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toMatchObject({
				version: "0.12.0",
				support: "newer",
				gateVersion: KNOWN_UP_TO,
			});
			expect(capabilities.status("framework.maf", PID)).toBe("available");
		});

		it("a version that is not one reads as no answer from that source", async () => {
			const { kernel, open } = serve({
				probe: () =>
					PROBE({ version: "banana", python: "3.12.8", frameworks: [] }),
			});
			open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("latest") });
			const reading = await kernel.resolve(PID);
			expect(reading.version).toMatchObject({
				source: "constraint",
				version: "0.10.2",
			});
		});
	});

	it("a pyproject.toml that does not parse: unknown, naming the file, the environment left as it was", async () => {
		let probes = 0;
		const { kernel, open, launcher } = serve({
			probe: () => {
				probes += 1;
				return ENV;
			},
		});
		const { fs } = open({
			"pyproject.toml": PYPROJECT(),
			"uv.lock": LOCK("0.10.2"),
		});
		await kernel.resolve(PID);
		expect(probes).toBe(1);
		fs.setFile("pyproject.toml", "[project\nname = ");
		const reading = await kernel.resolve(PID);
		expect(reading.version).toEqual({
			state: "unknown",
			cause: "unreadable",
			reason: kernelStrings.reasons.unreadable("pyproject.toml"),
		});
		expect(
			reading.version.state === "unknown" && reading.version.reason,
		).toMatch(/pyproject\.toml/);
		expect(reading).toMatchObject({
			pythonEnvironment: "ready",
			pythonVersion: "3.12.8",
			frameworks: ["openai", "langgraph", "adk"],
		});
		// The interpreter was not asked again.
		expect(probes).toBe(1);
		expect(launcher.calls).toHaveLength(1);
	});

	it("masks the Python version the interpreter printed before it crosses the bridge (final review M4)", async () => {
		const secret = "sk-live-0123456789";
		const { open, registry, masker, runUntil } = serve({
			probe: () =>
				PROBE({
					version: "0.10.2",
					python: `3.12.8+${secret}`,
					frameworks: [],
				}),
		});
		masker.add(secret);
		open({ "pyproject.toml": PYPROJECT() });
		await registry.request("kernel.resolve", { projectId: PID });
		await runUntil("succeeded");
		const answer = await registry.request("kernel.version", { projectId: PID });
		if (!answer.ok) throw new Error(answer.error.code);
		const python = (answer.value as KernelReading).pythonVersion;
		expect(python).toMatch(/^3\.12\.8\+/);
		expect(python).not.toContain(secret);
	});

	describe("a probe with no useful answer falls back to the lock", () => {
		const fallsBack = async (
			probe: () => FakeLaunchScript,
			move?: (s: ReturnType<typeof serve>) => Promise<void>,
		) => {
			const served = serve({ probe });
			served.open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.10.1") });
			const resolving = served.kernel.resolve(PID);
			await move?.(served);
			const reading = await resolving;
			expect(reading.version).toMatchObject({
				source: "lock",
				version: "0.10.1",
			});
			expect(reading.pythonEnvironment).toBe("unreadable");
		};

		it("prints nothing", () => fallsBack(() => ({ output: [] })));
		it("prints something that is not JSON", () =>
			fallsBack(() => ({
				output: [["stdout", "Traceback (most recent call last):\n"]],
			})));
		it("exits with an error", () => fallsBack(() => ({ ...ENV, exitCode: 1 })));
		it("runs past 15 seconds", () =>
			fallsBack(
				() => ({ hang: true }),
				async ({ stepOnce }) => {
					await stepOnce(15_000);
				},
			));
	});

	it("runs the project's own interpreter, isolated, in the project folder, with a 15-second limit", async () => {
		const { kernel, open, launcher, commandRunner } = serve({
			probe: () => ENV,
		});
		open({ "pyproject.toml": PYPROJECT() });
		await kernel.resolve(PID);
		expect(launcher.calls).toHaveLength(1);
		expect(launcher.calls[0]).toMatchObject({
			executable: `${ROOT}/.venv/bin/python`,
			args: ["-I", "-c", PROBE_SCRIPT],
			cwd: ROOT,
		});
		expect(commandRunner.list(PID)).toHaveLength(1);
		expect(commandRunner.list(PID)[0]).toMatchObject({ projectId: PID });
	});

	it("runs python.exe under .venv\\Scripts on Windows", async () => {
		const { kernel, launcher, scopes } = serve({ platform: "win32" });
		scopes.open(PID, {
			root: "C:\\work\\app",
			fs: new FakeProjectFs("C:\\work\\app", { "pyproject.toml": PYPROJECT() }),
		});
		await kernel.resolve(PID);
		expect(launcher.calls[0]?.executable).toBe(
			"C:\\work\\app\\.venv\\Scripts\\python.exe",
		);
	});

	it("answers resolving before the first answer, and refuses a closed project", async () => {
		const { registry, open } = serve();
		expect(
			await registry.request("kernel.version", { projectId: PID }),
		).toMatchObject({ ok: false, error: { code: "project.notOpen" } });
		open({ "pyproject.toml": PYPROJECT() });
		expect(
			await registry.request("kernel.version", { projectId: PID }),
		).toEqual({
			ok: true,
			value: {
				version: { state: "resolving" },
				pythonEnvironment: "none",
				frameworks: [],
				extras: [],
				knownUpTo: KNOWN_UP_TO,
				floor: "0.10.0",
			},
		});
	});

	it("forgets the project's version when its scope closes", async () => {
		const { kernel, open, capabilities, scopes } = serve({ probe: () => ENV });
		open({ "pyproject.toml": PYPROJECT() });
		await kernel.resolve(PID);
		expect(capabilities.status("framework.maf", PID)).toBe("available");
		await scopes.close(PID);
		expect(capabilities.status("framework.maf", PID)).toBe("unknown");
		open({ "pyproject.toml": PYPROJECT() });
		expect(kernel.version({ projectId: PID }).version).toEqual({
			state: "resolving",
		});
	});

	it("runs kernel.resolve as a job, the probe noted in its commands", async () => {
		const { registry, open, runUntil, jobs } = serve({ probe: () => ENV });
		open({ "pyproject.toml": PYPROJECT() });
		const started = await registry.request("kernel.resolve", {
			projectId: PID,
		});
		expect(started).toMatchObject({
			ok: true,
			value: { jobId: expect.any(String) },
		});
		const job = await runUntil("succeeded");
		expect(job.result).toEqual({
			version: expect.objectContaining({
				source: "environment",
				version: "0.10.2",
			}),
		});
		expect(job.commandIds).toHaveLength(1);
		expect(jobs.list()[0]?.projectId).toBe(PID);
	});

	it("refuses kernel.resolve for a project that is not open", async () => {
		const { registry } = serve();
		expect(
			await registry.request("kernel.resolve", { projectId: PID }),
		).toMatchObject({ ok: false, error: { code: "project.notOpen" } });
	});

	it("stops with the job: a cancel while the interpreter runs ends the job cancelled", async () => {
		const { registry, open, runUntil, jobs, launcher } = serve({
			probe: () => ({ hang: true }),
		});
		open({ "pyproject.toml": PYPROJECT() });
		await registry.request("kernel.resolve", { projectId: PID });
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
		await registry.request("job.cancel", { jobId: jobs.list()[0]?.id });
		expect((await runUntil("cancelled")).state).toBe("cancelled");
	});

	describe("one resolve at a time per project (P2 Task 10)", () => {
		it("never runs two resolves of one project at once: project.open's and a kernel.resolve job share one lane", async () => {
			const releases: Array<() => void> = [];
			const { kernel, open, registry, launcher, runUntil } = serve({
				probe: () =>
					new Promise<FakeLaunchScript>((resolve) => {
						releases.push(() => resolve(ENV));
					}),
			});
			open({ "pyproject.toml": PYPROJECT() });
			const first = kernel.resolve(PID);
			await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
			await registry.request("kernel.resolve", { projectId: PID });
			for (let i = 0; i < 5; i += 1)
				await new Promise((resolve) => setTimeout(resolve, 0));
			// The job runs, but waits for the first resolve before it reads anything.
			expect(launcher.calls).toHaveLength(1);
			releases[0]?.();
			await first;
			await vi.waitFor(() => expect(launcher.calls).toHaveLength(2));
			releases[1]?.();
			expect((await runUntil("succeeded")).state).toBe("succeeded");
		});

		it("lets another project resolve meanwhile", async () => {
			const releases: Array<() => void> = [];
			const { kernel, scopes, launcher } = serve({
				probe: () =>
					new Promise<FakeLaunchScript>((resolve) => {
						releases.push(() => resolve(ENV));
					}),
			});
			for (const [id, root] of [
				["a", "/work/a"],
				["b", "/work/b"],
			] as const) {
				scopes.open(id, {
					root,
					fs: new FakeProjectFs(root, { "pyproject.toml": PYPROJECT() }),
				});
			}
			const a = kernel.resolve("a");
			const b = kernel.resolve("b");
			await vi.waitFor(() => expect(launcher.calls).toHaveLength(2));
			for (const release of releases) release();
			await Promise.all([a, b]);
		});

		it("a resolve cancelled while it waits its turn ends cancelled and runs nothing", async () => {
			const releases: Array<() => void> = [];
			const { kernel, open, registry, launcher, jobs, runUntil } = serve({
				probe: () =>
					new Promise<FakeLaunchScript>((resolve) => {
						releases.push(() => resolve(ENV));
					}),
			});
			open({ "pyproject.toml": PYPROJECT() });
			const first = kernel.resolve(PID);
			await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
			await registry.request("kernel.resolve", { projectId: PID });
			await vi.waitFor(() => expect(jobs.list()[0]?.state).toBe("running"));
			await registry.request("job.cancel", { jobId: jobs.list()[0]?.id });
			expect((await runUntil("cancelled")).state).toBe("cancelled");
			releases[0]?.();
			await first;
			expect(launcher.calls).toHaveLength(1);
		});
	});

	it("tells its listener each answer it publishes, and which one ends the resolve", async () => {
		const { kernel, open } = serve({ probe: () => ENV });
		const heard: Array<[string, string, boolean]> = [];
		kernel.onReading((projectId, reading, settled) => {
			heard.push([
				projectId,
				reading.version.state === "resolved"
					? reading.version.source
					: reading.version.state,
				settled,
			]);
		});
		open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.10.1") });
		await kernel.resolve(PID);
		expect(heard).toEqual([
			[PID, "lock", false],
			[PID, "environment", true],
		]);
	});

	it("tells its listener an unreadable pyproject.toml as the resolve's last answer", async () => {
		const { kernel, scopes } = serve({ probe: () => ENV });
		const heard: Array<[string, boolean]> = [];
		kernel.onReading((_projectId, reading, settled) => {
			heard.push([
				reading.version.state === "unknown"
					? (reading.version.cause ?? "")
					: reading.version.state,
				settled,
			]);
		});
		scopes.open("q", {
			root: "/work/q",
			fs: new FakeProjectFs("/work/q", { "pyproject.toml": "[project\n" }),
		});
		await kernel.resolve("q");
		expect(heard).toEqual([["unreadable", true]]);
	});

	describe("recentVersionOf: what the recent list keeps", () => {
		it("the version and a note: readOnly before newer before notInstalled", async () => {
			const { kernel, open } = serve();
			open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.9.3") });
			expect(recentVersionOf(await kernel.resolve(PID))).toEqual({
				version: "0.9.3",
				versionNote: "readOnly",
				frameworks: [],
			});
		});

		it("an installed supported version has no note, and its frameworks", async () => {
			const { kernel, open } = serve({ probe: () => ENV });
			open({ "pyproject.toml": PYPROJECT() });
			expect(recentVersionOf(await kernel.resolve(PID))).toEqual({
				version: "0.10.2",
				frameworks: ["openai", "langgraph", "adk"],
			});
		});

		it("newer, and not installed, and unknown", async () => {
			const a = serve();
			a.open({ "pyproject.toml": PYPROJECT(), "uv.lock": LOCK("0.12.0") });
			expect(recentVersionOf(await a.kernel.resolve(PID))).toMatchObject({
				version: "0.12.0",
				versionNote: "newer",
			});
			const b = serve();
			b.open({ "pyproject.toml": PYPROJECT() });
			expect(recentVersionOf(await b.kernel.resolve(PID))).toMatchObject({
				version: "0.10.2",
				versionNote: "notInstalled",
			});
			const c = serve();
			c.open({ "pyproject.toml": PYPROJECT("httpx") });
			expect(recentVersionOf(await c.kernel.resolve(PID))).toEqual({
				frameworks: [],
			});
		});

		it("keeps the constraint's text when the version came from the constraint alone (Welcome shows it)", async () => {
			const b = serve();
			b.open({ "pyproject.toml": PYPROJECT("agentkernel[openai]>=0.10") });
			expect(recentVersionOf(await b.kernel.resolve(PID))).toEqual({
				version: "0.10.0",
				versionNote: "notInstalled",
				constraint: ">=0.10",
				frameworks: [],
			});
			// From the lock, the locked version says more than the constraint: none is kept.
			const a = serve();
			a.open({
				"pyproject.toml": PYPROJECT("agentkernel[openai]>=0.10"),
				"uv.lock": LOCK("0.10.2"),
			});
			expect(recentVersionOf(await a.kernel.resolve(PID))).not.toHaveProperty(
				"constraint",
			);
		});
	});
});
