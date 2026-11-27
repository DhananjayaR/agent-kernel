// ProjectService's tests: each operation it registers, answered through a real ServiceRegistry (input and output
// parsed against the contract, as the app serves them), with the core services behind it and a project the tests
// can open. The registry also serves the shared job and session operations and `stream.read`, so a test cancels a
// job (`job.cancel`) and reads its output as the renderer does; the clock is a FakeClock the tests move. Extend
// `serve()` to return anything else a test needs. Folders are FakeProjectFs, one per root and the same each time it
// is asked for (as the mock's factory memoises them); the recent list is an InMemoryRecentStore a test can share
// with a second service to model a restart; the Task 9 seam (`resolveVersion`) is a double the test can hold open.
import {
	type Contract,
	contract,
	ERROR_CODES,
	type Job,
	type JobId,
	type OperationMap,
	type StreamChunk,
} from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { CatalogCapabilityChecker } from "../capabilities";
import { CommandRunner } from "../commands/CommandRunner";
import { EventBus } from "../events";
import { JobService } from "../jobs";
import {
	FakeClock,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
} from "../ports/fakes";
import type { RecentEntry, RecentStore } from "../ports/recentStore";
import { ServiceRegistry } from "../registry";
import { ProjectScopes } from "../scope";
import { SecretMasker } from "../secrets";
import { SessionService } from "../sessions";
import { StreamHub } from "../streams";
import {
	NO_VERSION_RESOLVER,
	ProjectService,
	type ResolveVersion,
} from "./ProjectService";
import { projectIdOf } from "./recent";
import { projectStrings } from "./strings";

interface ServeOptions {
	/** The folders on "disk", by root: each a FakeProjectFs with these files (any other root is an empty folder). */
	folders?: Record<string, Record<string, string>>;
	/** The recent list's storage; share one between two `serve()` calls to model a restart. */
	recent?: { entries: RecentEntry[] };
	/** A RecentStore of the test's own (one whose write fails, say), in place of the in-memory one. */
	recentStore?: RecentStore;
	/** The Task 9 seam's double (default: NO_VERSION_RESOLVER). */
	resolveVersion?: ResolveVersion;
	/** Builds a folder's FakeProjectFs (a subclass that holds a read open, say). */
	makeFs?: (root: string, files: Record<string, string>) => FakeProjectFs;
}

/**
 * A started registry serving exactly what ProjectService registers (and the shared job, session and stream
 * operations), the core services behind it, the FakeClock it waits on, the FakeProcessLauncher its commands run
 * on, `lines`, which reads a stream, and
 * `runUntil` and `stepOnce`, which move the clock for a job.
 */
function serve(options: ServeOptions = {}) {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const streams = new StreamHub({ masker, log });
	const scopes = new ProjectScopes({ masker, log });
	const clock = new FakeClock();
	// Processes run nothing: script the launcher (`launcher`) for a command the service runs.
	const launcher = new FakeProcessLauncher();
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
	const folders = new Map<string, FakeProjectFs>();
	const projectFs = (root: string): FakeProjectFs => {
		let fs = folders.get(root);
		if (!fs) {
			const files = options.folders?.[root] ?? {};
			fs = options.makeFs
				? options.makeFs(root, files)
				: new FakeProjectFs(root, files);
			folders.set(root, fs);
		}
		return fs;
	};
	const recentData = options.recent ?? { entries: [] };
	const service = new ProjectService(
		{
			app: { version: "1.2.3", platform: "linux" },
			clock,
			projectFs,
			recent: options.recentStore ?? new InMemoryRecentStore(recentData),
			log,
			watcher: new FakeWatcher(),
			home: "/home/studio",
			toolPath,
			commandRunner,
			jobs,
			sessions,
			streams,
			events,
			scopes,
			masker,
			capabilities: new CatalogCapabilityChecker({ catalog: KERNEL_CATALOG }),
		},
		options.resolveVersion === undefined
			? {}
			: { resolveVersion: options.resolveVersion },
	);
	service.register({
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
	return {
		registry,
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
		projectFs,
		recentData,
		service,
		log,
		/** Starts `project.open` and runs it to `state`; answers the job. */
		openTo: async (path: string, state: Job["state"] = "succeeded") => {
			const started = await registry.request("project.open", { path });
			if (!started.ok) throw new Error(started.error.code);
			const { jobId } = started.value as { jobId: JobId };
			return runUntil(state, jobId);
		},
	};
}

const OAK = {
	"pyproject.toml":
		'[project]\ndependencies = ["agentkernel[openai]>=0.10.2"]\n',
	"app.py": "from agentkernel.openai import OpenAIModule\n",
};
const ALPHA = "/work/alpha";
const BETA = "/work/beta";

describe("ProjectService", () => {
	it("registers the Project feature's operations, and no other", () => {
		const { names } = serve();
		expect(names.length).toBeGreaterThan(0);
		for (const name of names) expect(name.startsWith("project.")).toBe(true);
	});

	it("serves the shared job and session operations beside them", async () => {
		const { registry } = serve();
		expect(await registry.request("jobs.list", {})).toEqual({
			ok: true,
			value: { jobs: [] },
		});
	});

	it("answers no project before one is opened", async () => {
		const { registry } = serve();
		expect(await registry.request("project.current", {})).toEqual({
			ok: true,
			value: {},
		});
	});

	it("gives a project the first 16 hex characters of the SHA-256 of its root as its id", async () => {
		const digest = new Uint8Array(
			await crypto.subtle.digest(
				"SHA-256",
				new TextEncoder().encode("/work/alpha"),
			),
		);
		const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0"))
			.join("")
			.slice(0, 16);
		expect(await projectIdOf("/work/alpha")).toBe(hex);
		expect(hex).toMatch(/^[0-9a-f]{16}$/);
	});

	it("opens an OAK project: its scope with its own ProjectFs, the current project, a recent entry and domain.changed", async () => {
		const { registry, scopes, events, projectFs, openTo, clock } = serve({
			folders: { [ALPHA]: OAK },
		});
		await clock.advance(5000);
		const emit = vi.spyOn(events, "emit");
		const job = await openTo(ALPHA);
		const id = await projectIdOf(ALPHA);
		const project = { id, root: ALPHA, name: "alpha", signal: "dependency" };
		expect(job.result).toEqual({ outcome: "opened", project });
		expect(scopes.get(id)?.holds(projectFs(ALPHA))).toBe(true);
		expect(scopes.get(id)?.root).toBe(ALPHA);
		expect(await registry.request("project.current", {})).toEqual({
			ok: true,
			value: { project },
		});
		// With a version seam that finds nothing, the entry carries no version, note or frameworks.
		expect(await registry.request("project.recent", {})).toEqual({
			ok: true,
			value: {
				projects: [
					{
						root: ALPHA,
						name: "alpha",
						lastOpenedAt: expect.any(Number),
						frameworks: [],
						missing: false,
					},
				],
			},
		});
		// Written on the clock while the job ran: not before it started, not after it ended.
		const recent = (await registry.request("project.recent", {})) as {
			value: { projects: { lastOpenedAt: number }[] };
		};
		const at = recent.value.projects[0]?.lastOpenedAt ?? -1;
		expect(at).toBeGreaterThanOrEqual(5000);
		expect(at).toBeLessThanOrEqual(clock.now());
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "project",
		});
	});

	it("reports its two steps: reading the folder, then finding the OAK version", async () => {
		const { events, openTo } = serve({ folders: { [ALPHA]: OAK } });
		const emit = vi.spyOn(events, "emit");
		await openTo(ALPHA);
		const labels: string[] = [];
		for (const [event] of emit.mock.calls) {
			if (event.type !== "job.updated") continue;
			const label = event.job.progress?.label;
			if (label !== undefined && labels.at(-1) !== label) labels.push(label);
		}
		expect(labels).toEqual([
			projectStrings.steps.reading,
			projectStrings.steps.version,
		]);
	});

	it("calls the version seam with the new project's id while its scope is open", async () => {
		const seen: { projectId: string; open: boolean }[] = [];
		const s = serve({
			folders: { [ALPHA]: OAK },
			resolveVersion: async (projectId) => {
				seen.push({ projectId, open: s.scopes.get(projectId) !== undefined });
			},
		});
		await s.openTo(ALPHA);
		expect(seen).toEqual([{ projectId: await projectIdOf(ALPHA), open: true }]);
	});

	it("writes what the version seam found into the recent entry: version, note and frameworks", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK },
			resolveVersion: async () => ({
				version: "0.9.3",
				versionNote: "readOnly",
				frameworks: ["openai", "adk"],
			}),
		});
		await s.openTo(ALPHA);
		expect(await s.registry.request("project.recent", {})).toMatchObject({
			ok: true,
			value: {
				projects: [
					{
						root: ALPHA,
						version: "0.9.3",
						versionNote: "readOnly",
						frameworks: ["openai", "adk"],
					},
				],
			},
		});
	});

	it("takes the version seam later, through setVersionResolver (the route P2 Task 9 wires)", async () => {
		const s = serve({ folders: { [ALPHA]: OAK } });
		const resolve = vi.fn(async () => undefined);
		s.service.setVersionResolver(resolve);
		await s.openTo(ALPHA);
		expect(resolve).toHaveBeenCalledWith(
			await projectIdOf(ALPHA),
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
	});

	it("has a no-op version seam by default", async () => {
		await expect(
			NO_VERSION_RESOLVER("p", {} as never),
		).resolves.toBeUndefined();
	});

	it.each([
		["python", { "main.py": "print('hi')\n" }],
		["empty", {}],
		["other", { "README.md": "# notes\n" }],
	] as const)(
		"answers notAProject (%s) and leaves the open project as it was",
		async (kind, files) => {
			const { registry, scopes, openTo } = serve({
				folders: { [ALPHA]: OAK, "/work/not": files },
			});
			await openTo(ALPHA);
			const before = await registry.request("project.recent", {});
			const job = await openTo("/work/not");
			expect(job.result).toEqual({ outcome: "notAProject", kind });
			expect(scopes.get(await projectIdOf("/work/not"))).toBeUndefined();
			expect(await registry.request("project.current", {})).toMatchObject({
				value: { project: { root: ALPHA } },
			});
			expect(await registry.request("project.recent", {})).toEqual(before);
		},
	);

	it("fails with project.notFound for a folder that is not there, and with project.unreadable for one it may not list", async () => {
		const { projectFs, openTo, registry } = serve();
		projectFs("/work/gone").setMissing();
		projectFs("/work/locked").setUnreadable("");
		expect((await openTo("/work/gone", "failed")).error).toEqual({
			code: ERROR_CODES.projectNotFound,
			message: projectStrings.notFound,
			detail: "/work/gone",
		});
		expect((await openTo("/work/locked", "failed")).error).toEqual({
			code: ERROR_CODES.projectUnreadable,
			message: projectStrings.unreadable,
			detail: "/work/locked",
		});
		expect(await registry.request("project.current", {})).toEqual({
			ok: true,
			value: {},
		});
	});

	it("closes the open project when it opens a second one", async () => {
		const { registry, scopes, commandRunner, openTo } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
		});
		await openTo(ALPHA);
		const alpha = await projectIdOf(ALPHA);
		const disposed = vi.fn();
		scopes.get(alpha)?.onDispose(disposed);
		const drop = vi.spyOn(commandRunner, "dropProject");
		await openTo(BETA);
		expect(disposed).toHaveBeenCalledOnce();
		expect(drop).toHaveBeenCalledWith(alpha);
		expect(scopes.get(alpha)).toBeUndefined();
		expect(scopes.get(await projectIdOf(BETA))).toBeDefined();
		expect(await registry.request("project.current", {})).toMatchObject({
			value: { project: { root: BETA, name: "beta" } },
		});
	});

	it("re-opens the open project without closing it, on the same ProjectFs", async () => {
		const { registry, scopes, openTo, clock, projectFs } = serve({
			folders: { [ALPHA]: OAK },
		});
		await openTo(ALPHA);
		const id = await projectIdOf(ALPHA);
		const scope = scopes.get(id);
		const disposed = vi.fn();
		scope?.onDispose(disposed);
		await clock.advance(60_000);
		// Another spelling of the same folder is the same project.
		const again = await openTo("/work/x/../alpha/");
		expect(again.result).toMatchObject({
			outcome: "opened",
			project: { id, root: ALPHA },
		});
		expect(scopes.get(id)).toBe(scope);
		expect(scope?.holds(projectFs(ALPHA))).toBe(true);
		expect(disposed).not.toHaveBeenCalled();
		const recent = await registry.request("project.recent", {});
		expect(recent).toMatchObject({
			value: { projects: [{ root: ALPHA }] },
		});
		const [entry] = (
			recent as { value: { projects: { lastOpenedAt: number }[] } }
		).value.projects;
		expect(entry?.lastOpenedAt).toBeGreaterThanOrEqual(60_000);
	});

	it("keeps the recent list most recently opened first, one entry per folder, 20 at most", async () => {
		const folders: Record<string, Record<string, string>> = {};
		for (let i = 1; i <= 22; i += 1) folders[`/work/p${i}`] = OAK;
		const { registry, openTo, clock } = serve({ folders });
		for (let i = 1; i <= 22; i += 1) {
			await clock.advance(10_000);
			await openTo(`/work/p${i}`);
		}
		await clock.advance(10_000);
		await openTo("/work/p5");
		const answer = await registry.request("project.recent", {});
		const roots = (
			answer as { value: { projects: { root: string }[] } }
		).value.projects.map((p) => p.root);
		expect(roots).toHaveLength(20);
		expect(roots[0]).toBe("/work/p5");
		expect(roots[1]).toBe("/work/p22");
		expect(roots.at(-1)).toBe("/work/p3");
		expect(roots).not.toContain("/work/p1");
		expect(roots).not.toContain("/work/p2");
		expect(new Set(roots).size).toBe(20);
		const times = (
			answer as { value: { projects: { lastOpenedAt: number }[] } }
		).value.projects.map((p) => p.lastOpenedAt);
		expect([...times].sort((a, b) => b - a)).toEqual(times);
	});

	it("keeps the recent list across a restart of the service on the same store, with no project open", async () => {
		const recent = { entries: [] as RecentEntry[] };
		const first = serve({ folders: { [ALPHA]: OAK, [BETA]: OAK }, recent });
		await first.openTo(ALPHA);
		await first.clock.advance(1000);
		await first.openTo(BETA);
		const listed = await first.registry.request("project.recent", {});
		const second = serve({ recent });
		expect(await second.registry.request("project.recent", {})).toEqual(listed);
		expect(await second.registry.request("project.current", {})).toEqual({
			ok: true,
			value: {},
		});
	});

	it("reads a recent folder that is gone as missing, and checks nothing else on disk", async () => {
		const { registry, openTo, projectFs } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
		});
		await openTo(ALPHA);
		await openTo(BETA);
		projectFs(ALPHA).setMissing();
		const read = vi.spyOn(projectFs(BETA), "read");
		const list = vi.spyOn(projectFs(BETA), "list");
		expect(await registry.request("project.recent", {})).toMatchObject({
			value: {
				projects: [
					{ root: BETA, missing: false },
					{ root: ALPHA, missing: true },
				],
			},
		});
		expect(read).not.toHaveBeenCalled();
		expect(list).not.toHaveBeenCalled();
	});

	it("drops stored entries it cannot use when it reads the list", async () => {
		const recent = {
			entries: [
				{ root: ALPHA, name: "alpha", lastOpenedAt: 2, frameworks: [] },
				{ root: "relative/path", name: "x", lastOpenedAt: 1, frameworks: [] },
				{ root: ALPHA, name: "alpha", lastOpenedAt: 1, frameworks: [] },
			] as RecentEntry[],
		};
		const { registry } = serve({ recent });
		expect(await registry.request("project.recent", {})).toMatchObject({
			value: { projects: [{ root: ALPHA, lastOpenedAt: 2 }] },
		});
	});

	it("removes a folder from the recent list and announces it; a folder not in it is not an error", async () => {
		const { registry, events, openTo } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
		});
		await openTo(ALPHA);
		await openTo(BETA);
		const emit = vi.spyOn(events, "emit");
		expect(
			await registry.request("project.removeRecent", { root: `${ALPHA}/` }),
		).toEqual({ ok: true, value: {} });
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "project",
		});
		expect(await registry.request("project.recent", {})).toMatchObject({
			value: { projects: [{ root: BETA }] },
		});
		expect(
			await registry.request("project.removeRecent", { root: "/work/never" }),
		).toEqual({ ok: true, value: {} });
		// Removing the open project's entry does not close it.
		expect(await registry.request("project.current", {})).toMatchObject({
			value: { project: { root: BETA } },
		});
	});

	it.each([
		["a relative path", "work/alpha"],
		["an empty path", ""],
		["a path with a NUL character", "/work/al\u0000pha"],
		["a path over the bound", `/${"a".repeat(40_000)}`],
	])("refuses %s as input", async (_what, path) => {
		const { registry } = serve();
		expect(await registry.request("project.open", { path })).toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.invalidInput },
		});
		expect(
			await registry.request("project.removeRecent", { root: path }),
		).toMatchObject({ ok: false, error: { code: ERROR_CODES.invalidInput } });
	});

	it("opens nothing when cancelled while it reads the folder", async () => {
		let release: () => void = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		class HeldFs extends FakeProjectFs {
			override async list(path: string) {
				await held;
				return super.list(path);
			}
		}
		const { registry, jobs, scopes, openTo } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			makeFs: (root, files) =>
				root === BETA
					? new HeldFs(root, files)
					: new FakeProjectFs(root, files),
		});
		await openTo(ALPHA);
		const recentBefore = await registry.request("project.recent", {});
		const started = await registry.request("project.open", { path: BETA });
		const { jobId } = (started as { value: { jobId: string } }).value;
		await vi.waitFor(() =>
			expect(jobs.list().find((j) => j.id === jobId)?.progress?.step).toBe(1),
		);
		await registry.request("job.cancel", { jobId });
		release();
		await vi.waitFor(() =>
			expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("cancelled"),
		);
		expect(scopes.get(await projectIdOf(BETA))).toBeUndefined();
		expect(scopes.get(await projectIdOf(ALPHA))).toBeDefined();
		expect(await registry.request("project.current", {})).toMatchObject({
			value: { project: { root: ALPHA } },
		});
		expect(await registry.request("project.recent", {})).toEqual(recentBefore);
	});

	it("opens nothing when cancelled while it finds the OAK version: the new scope is closed and the open project stays", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			resolveVersion: async (projectId, ctx) => {
				if (projectId === (await projectIdOf(BETA)))
					await s.clock.sleep(30_000, ctx.signal);
			},
		});
		await s.openTo(ALPHA);
		const recentBefore = await s.registry.request("project.recent", {});
		const started = await s.registry.request("project.open", { path: BETA });
		const { jobId } = (started as { value: { jobId: string } }).value;
		await vi.waitFor(() =>
			expect(s.jobs.list().find((j) => j.id === jobId)?.progress?.step).toBe(2),
		);
		await vi.waitFor(() => expect(s.clock.sleeping).toBeGreaterThan(0));
		await s.registry.request("job.cancel", { jobId });
		await vi.waitFor(() =>
			expect(s.jobs.list().find((j) => j.id === jobId)?.state).toBe(
				"cancelled",
			),
		);
		expect(s.clock.sleeping).toBe(0);
		expect(s.scopes.get(await projectIdOf(BETA))).toBeUndefined();
		expect(s.scopes.get(await projectIdOf(ALPHA))).toBeDefined();
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: ALPHA } },
		});
		expect(await s.registry.request("project.recent", {})).toEqual(
			recentBefore,
		);
	});

	it("opens nothing when the version seam fails: the job fails and the open project stays", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			resolveVersion: async (projectId) => {
				if (projectId === (await projectIdOf(BETA))) throw new Error("boom");
			},
		});
		await s.openTo(ALPHA);
		expect((await s.openTo(BETA, "failed")).error).toMatchObject({
			code: ERROR_CODES.internal,
		});
		expect(s.scopes.get(await projectIdOf(BETA))).toBeUndefined();
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: ALPHA } },
		});
	});

	it("keeps the open when the recent list cannot be written: the failure is logged and the change still announced", async () => {
		const failing: RecentStore = {
			read: async () => [],
			write: async () => {
				throw new Error("disk full at /work/secret-sk-123");
			},
		};
		const s = serve({ folders: { [ALPHA]: OAK }, recentStore: failing });
		const emit = vi.spyOn(s.events, "emit");
		const job = await s.openTo(ALPHA);
		expect(job.result).toMatchObject({ outcome: "opened" });
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: ALPHA } },
		});
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "project",
		});
		expect(s.log).toHaveBeenCalledWith(expect.stringContaining("disk full"));
	});

	it("refuses a cancel that lands while the previous project closes: the open has committed and succeeds", async () => {
		const s = serve({ folders: { [ALPHA]: OAK, [BETA]: OAK } });
		await s.openTo(ALPHA);
		const alpha = await projectIdOf(ALPHA);
		let release: () => void = () => {};
		const closing = new Promise<void>((resolve) => {
			release = resolve;
		});
		let disposing = false;
		s.scopes.get(alpha)?.onDispose(async () => {
			disposing = true;
			await closing;
		});
		const started = await s.registry.request("project.open", { path: BETA });
		const { jobId } = (started as { value: { jobId: string } }).value;
		await vi.waitFor(() => expect(disposing).toBe(true));
		expect(s.jobs.list().find((j) => j.id === jobId)?.cancellable).toBe(false);
		expect(await s.registry.request("job.cancel", { jobId })).toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.jobNotCancellable },
		});
		release();
		await vi.waitFor(() =>
			expect(s.jobs.list().find((j) => j.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: BETA } },
		});
	});
});
