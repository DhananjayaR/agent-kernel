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
	type JobKindMap,
	job,
	jobKinds,
	type KernelVersionState,
	type OperationMap,
	type OutputOf,
	ProjectId,
	type StreamChunk,
} from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CatalogCapabilityChecker } from "../capabilities";
import { CommandRunner } from "../commands/CommandRunner";
import { EventBus } from "../events";
import { type JobContext, JobService, QUIT_WAIT_MS } from "../jobs";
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
import type { RecentEntry, RecentStore } from "../ports/recentStore";
import { ServiceRegistry } from "../registry";
import { ProjectScopes } from "../scope";
import { SecretMasker } from "../secrets";
import { SessionService } from "../sessions";
import { StreamHub } from "../streams";
import {
	type ClosePrompt,
	displayRootOf,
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
	/** The answer to "close this project while jobs run?" (default: a vi.fn answering "close"). */
	confirmClose?: ClosePrompt;
	/** Where the toolchain found git (default: it did not). */
	git?: string;
	/** What a command does (git, say); default: it runs and prints nothing. */
	launch?: (
		request: LaunchRequest,
	) => FakeLaunchScript | Promise<FakeLaunchScript>;
}

/** Test job kinds on a project: one the person may cancel, and one that survives quit (`terraform apply`). */
const workKind = job({
	name: "t.work",
	input: z.strictObject({ projectId: ProjectId }),
	result: z.object({}),
	errors: [ERROR_CODES.projectNotOpen],
	title: "Some work",
	cancellable: true,
	survivesQuit: false,
});
const applyKind = job({
	name: "t.apply",
	input: z.strictObject({ projectId: ProjectId }),
	result: z.object({}),
	errors: [ERROR_CODES.projectNotOpen],
	title: "Apply changes",
	cancellable: false,
	survivesQuit: true,
});
const TEST_KINDS = {
	...jobKinds,
	"t.work": workKind,
	"t.apply": applyKind,
} as unknown as JobKindMap;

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
	const launcher = new FakeProcessLauncher(options.launch);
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
		jobKinds: TEST_KINDS,
	}) as unknown as JobService;
	const sessions = new SessionService({ events, streams, scopes, masker, log });
	const handlers = new Map<string, (input: never) => unknown>();
	const watcher = new FakeWatcher();
	const capabilities = new CatalogCapabilityChecker({
		catalog: KERNEL_CATALOG,
	});
	const confirmClose = vi.fn<ClosePrompt>(
		options.confirmClose ?? (async () => "close"),
	);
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
			watcher,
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
			confirmClose,
		},
		{
			...(options.resolveVersion === undefined
				? {}
				: { resolveVersion: options.resolveVersion }),
			...(options.git === undefined ? {} : { gitPath: () => options.git }),
		},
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
		watcher,
		capabilities,
		confirmClose,
		masker,
		/** Answers `project.status` for `projectId`, typed (throws on a failure). */
		statusOf: async (projectId: string) => {
			const answer = await registry.request("project.status", { projectId });
			if (!answer.ok) throw new Error(answer.error.code);
			return answer.value as OutputOf<"project.status">;
		},
		/** Starts a test job (`t.work`, `t.apply`) or `kernel.resolve` on a project, as its handler does; answers its id. */
		startJob: (
			name: "t.work" | "t.apply" | "kernel.resolve",
			projectId: string,
		) =>
			(
				jobs.handler(name as never) as unknown as (input: {
					projectId: string;
				}) => { jobId: JobId }
			)({ projectId }).jobId,
		/** Gives a job kind its runner (the test kinds, and `kernel.resolve`, which KernelService gives in the app). */
		define: (
			name: "t.work" | "t.apply" | "kernel.resolve",
			runner: (input: unknown, ctx: JobContext) => Promise<unknown>,
		) => jobs.define(name as never, runner as never),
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

	it("writes the constraint's text into the recent entry when the version seam found one", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK },
			resolveVersion: async () => ({
				version: "0.10",
				versionNote: "notInstalled",
				constraint: ">=0.10",
				frameworks: [],
			}),
		});
		await s.openTo(ALPHA);
		expect(await s.registry.request("project.recent", {})).toMatchObject({
			ok: true,
			value: {
				projects: [
					{ root: ALPHA, versionNote: "notInstalled", constraint: ">=0.10" },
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

	it("gives a recent folder under the home folder in its ~ form too, and leaves any other folder with none", async () => {
		const under = "/home/studio/code/alpha";
		const s = serve({ folders: { [under]: OAK, [BETA]: OAK } });
		await s.openTo(under);
		await s.openTo(BETA);
		const answer = (await s.registry.request("project.recent", {})) as {
			value: { projects: { root: string; displayRoot?: string }[] };
		};
		const byRoot = Object.fromEntries(
			answer.value.projects.map((p) => [p.root, p]),
		);
		expect(byRoot[under]?.displayRoot).toBe("~/code/alpha");
		expect(byRoot[BETA]).not.toHaveProperty("displayRoot");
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

	it("opens nothing when the project being opened again is closed during its version step: the job is cancelled and the window has no project", async () => {
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let calls = 0;
		let reached = false;
		const s = serve({
			folders: { [ALPHA]: OAK },
			resolveVersion: async () => {
				calls += 1;
				// Only the second open (the re-open) is held.
				if (calls !== 2) return undefined;
				reached = true;
				await gate;
				return undefined;
			},
		});
		await s.openTo(ALPHA);
		const alpha = await projectIdOf(ALPHA);
		const started = await s.registry.request("project.open", { path: ALPHA });
		const { jobId } = (started as { value: { jobId: JobId } }).value;
		await vi.waitFor(() => expect(reached).toBe(true));
		expect(
			await s.registry.request("project.close", { projectId: alpha }),
		).toEqual({ ok: true, value: { outcome: "closed" } });
		release();
		await s.runUntil("cancelled", jobId);
		expect(s.scopes.get(alpha)).toBeUndefined();
		expect(await s.registry.request("project.current", {})).toEqual({
			ok: true,
			value: {},
		});
		// The folder opens again from here as any folder does: a new scope, watched, and current.
		expect((await s.openTo(ALPHA)).result).toMatchObject({
			outcome: "opened",
		});
		expect(s.scopes.get(alpha)?.disposed).toBe(false);
		expect(s.watcher.watching(ALPHA)).toBe(true);
		expect(await s.statusOf(alpha)).toMatchObject({ root: ALPHA });
	});
});

/** A runner the test holds: each call waits until the test finishes it, and ends at once on a cancel (unless deaf). */
function held(
	options: { deaf?: boolean; commit?: boolean; result?: unknown } = {},
) {
	const calls: Array<{ ctx: JobContext; finish: () => void }> = [];
	const runner = (_input: unknown, ctx: JobContext) =>
		new Promise<unknown>((resolve, reject) => {
			if (options.commit) ctx.commit();
			calls.push({ ctx, finish: () => resolve(options.result ?? {}) });
			if (!options.deaf)
				ctx.signal.addEventListener("abort", () => reject(ctx.signal.reason), {
					once: true,
				});
		});
	return { runner, calls };
}

/** A `kernel.resolve` runner's result. */
const RESOLVED = { version: { state: "resolving" } };

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The domain.changed events emitted for `domain`. */
const changed = (
	emit: { mock: { calls: unknown[][] } },
	domain: string,
	projectId?: string,
) =>
	emit.mock.calls.filter(([event]) => {
		const e = event as { type: string; domain?: string; projectId?: string };
		return (
			e.type === "domain.changed" &&
			e.domain === domain &&
			(projectId === undefined || e.projectId === projectId)
		);
	}).length;

describe("ProjectService: watching the open project (P2 Task 10)", () => {
	it("watches the folder once the project is open, and stops when it closes", async () => {
		const { openTo, watcher } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
		});
		expect(watcher.watching(ALPHA)).toBe(false);
		await openTo(ALPHA);
		expect(watcher.watching(ALPHA)).toBe(true);
		await openTo(BETA);
		expect(watcher.watching(ALPHA)).toBe(false);
		expect(watcher.watching(BETA)).toBe(true);
	});

	it("keeps one watch when the open project is opened again", async () => {
		const { openTo, watcher, events } = serve({ folders: { [ALPHA]: OAK } });
		await openTo(ALPHA);
		await openTo(ALPHA);
		const emit = vi.spyOn(events, "emit");
		watcher.change(ALPHA, ["app.py"]);
		await tick();
		expect(changed(emit, "files")).toBe(1);
	});

	it("tells the renderer files changed, with the project's id and no path, for every batch", async () => {
		const { openTo, watcher, events } = serve({ folders: { [ALPHA]: OAK } });
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const emit = vi.spyOn(events, "emit");
		watcher.change(ALPHA, ["agents/triage.py"]);
		watcher.change(ALPHA, ["config.yaml", "notes/a.md"]);
		await vi.waitFor(() => expect(changed(emit, "files", id)).toBe(2));
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "files",
			projectId: id,
		});
		const sent = JSON.stringify(emit.mock.calls);
		for (const path of ["agents/triage.py", "config.yaml", "notes/a.md"])
			expect(sent).not.toContain(path);
	});

	it("starts kernel.resolve for a batch that names pyproject.toml or uv.lock, and not for others", async () => {
		const { openTo, watcher, jobs, define } = serve({
			folders: { [ALPHA]: OAK },
		});
		const resolves = held({ result: RESOLVED });
		define("kernel.resolve", resolves.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		watcher.change(ALPHA, ["agents/pyproject.toml", "src/uv.lock", "app.py"]);
		await tick();
		expect(jobs.list().filter((j) => j.kind === "kernel.resolve")).toEqual([]);
		watcher.change(ALPHA, ["pyproject.toml"]);
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(1));
		expect(jobs.list().find((j) => j.kind === "kernel.resolve")).toMatchObject({
			projectId: id,
			state: "running",
		});
		resolves.calls[0]?.finish();
		await vi.waitFor(() =>
			expect(jobs.list().find((j) => j.kind === "kernel.resolve")?.state).toBe(
				"succeeded",
			),
		);
		watcher.change(ALPHA, ["uv.lock"]);
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(2));
	});

	it("schedules one more resolve after a running one, never a parallel one, however many batches come", async () => {
		const { openTo, watcher, jobs, define } = serve({
			folders: { [ALPHA]: OAK },
		});
		const resolves = held({ result: RESOLVED });
		define("kernel.resolve", resolves.runner);
		await openTo(ALPHA);
		const kinds = () =>
			jobs
				.list()
				.filter((j) => j.kind === "kernel.resolve")
				.map((j) => j.state);
		watcher.change(ALPHA, ["pyproject.toml"]);
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(1));
		watcher.change(ALPHA, ["uv.lock"]);
		watcher.change(ALPHA, ["pyproject.toml", "uv.lock"]);
		watcher.change(ALPHA, ["pyproject.toml"]);
		await tick();
		expect(kinds()).toEqual(["running", "queued"]);
		resolves.calls[0]?.finish();
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(2));
		expect(kinds()).toEqual(["succeeded", "running"]);
		resolves.calls[1]?.finish();
		await vi.waitFor(() => expect(kinds()).toEqual(["succeeded", "succeeded"]));
	});

	it("re-reads the git branch on a batch that names .git/HEAD, and announces the change", async () => {
		let branch = "main";
		const { openTo, watcher, registry, events, launcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () => ({ output: [["stdout", `${branch}\n`]] }),
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		await vi.waitFor(async () =>
			expect(
				await registry.request("project.status", { projectId: id }),
			).toMatchObject({ ok: true, value: { gitBranch: "main" } }),
		);
		const emit = vi.spyOn(events, "emit");
		branch = "feature/triage";
		watcher.change(ALPHA, [".git/HEAD"]);
		await vi.waitFor(async () =>
			expect(
				await registry.request("project.status", { projectId: id }),
			).toMatchObject({ ok: true, value: { gitBranch: "feature/triage" } }),
		);
		expect(changed(emit, "project", id)).toBeGreaterThan(0);
		expect(launcher.calls).toHaveLength(2);
	});

	it("announces no status change for a batch with nothing to read", async () => {
		const { openTo, watcher, events } = serve({ folders: { [ALPHA]: OAK } });
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const emit = vi.spyOn(events, "emit");
		watcher.change(ALPHA, ["agents/triage.py"]);
		await tick();
		expect(changed(emit, "files", id)).toBe(1);
		expect(changed(emit, "project", id)).toBe(0);
	});

	it("reads the branch again when .git/HEAD changes during the first read, and the newer read wins", async () => {
		const answers: Array<(branch: string) => void> = [];
		const { openTo, statusOf, watcher, launcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () =>
				new Promise<FakeLaunchScript>((resolve) => {
					answers.push((branch) =>
						resolve({ output: [["stdout", `${branch}\n`]] }),
					);
				}),
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const first = statusOf(id);
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
		watcher.change(ALPHA, [".git/HEAD"]);
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(2));
		answers[1]?.("feature/new");
		answers[0]?.("main");
		await first;
		await vi.waitFor(async () =>
			expect((await statusOf(id)).gitBranch).toBe("feature/new"),
		);
	});

	it("masks the branch name before it crosses the bridge", async () => {
		const secret = "sk-live-0123456789";
		const { openTo, statusOf, masker } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/x\n" } },
			git: "/usr/bin/git",
			launch: () => ({ output: [["stdout", `fix/${secret}\n`]] }),
		});
		masker.add(secret);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		// The first status starts the read; the branch lands a moment later.
		await statusOf(id);
		let branch: string | undefined;
		await vi.waitFor(async () => {
			branch = (await statusOf(id)).gitBranch;
			expect(branch).toBeDefined();
		});
		expect(branch).toMatch(/^fix\//);
		expect(branch).not.toContain(secret);
	});

	it("ignores a batch that lands after the project closed", async () => {
		const { openTo, watcher, events, registry } = serve({
			folders: { [ALPHA]: OAK },
		});
		const id = await projectIdOf(ALPHA);
		const sendLater: Array<(paths: string[]) => void> = [];
		const watch = watcher.watch.bind(watcher);
		vi.spyOn(watcher, "watch").mockImplementation((root, onChange) => {
			sendLater.push(onChange);
			return watch(root, onChange);
		});
		await openTo(ALPHA);
		await registry.request("project.close", { projectId: id });
		const emit = vi.spyOn(events, "emit");
		sendLater[0]?.(["pyproject.toml"]);
		await tick();
		expect(emit).not.toHaveBeenCalled();
	});
});

describe("ProjectService: project.status (P2 Task 10)", () => {
	it("answers the root, the folder with the home folder shortened, in sync, and no branch without git", async () => {
		const root = "/home/studio/work/alpha";
		const { openTo, registry, launcher } = serve({
			folders: { [root]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
		});
		const id = await projectIdOf(root);
		await openTo(root);
		expect(await registry.request("project.status", { projectId: id })).toEqual(
			{
				ok: true,
				value: { root, displayRoot: "~/work/alpha", fileSync: "inSync" },
			},
		);
		expect(launcher.calls).toEqual([]);
	});

	it("refuses a project that is not open", async () => {
		const { registry } = serve();
		expect(
			await registry.request("project.status", {
				projectId: "0123456789abcdef",
			}),
		).toMatchObject({ ok: false, error: { code: "project.notOpen" } });
	});

	it.each([
		["/home/studio", "/home/studio", "~"],
		["/home/studio/work/a", "/home/studio", "~/work/a"],
		["/home/studio/work/a", "/home/studio/", "~/work/a"],
		["/home/studio2/work/a", "/home/studio", "/home/studio2/work/a"],
		["/work/a", "/home/studio", "/work/a"],
		["C:\\Users\\studio\\work\\a", "C:\\Users\\studio", "~\\work\\a"],
		["/work/a", "", "/work/a"],
	])("shows the folder %s, with home %s, as %s", (root, home, shown) => {
		expect(displayRootOf(root, home)).toBe(shown);
	});

	it("reads the branch with git rev-parse through CommandRunner when git was found and the folder is a repository, once", async () => {
		const { openTo, registry, launcher, commandRunner } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () => ({ output: [["stdout", "main\n"]] }),
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		// The first status starts the read and answers without waiting for it; a later one has the branch.
		await registry.request("project.status", { projectId: id });
		await vi.waitFor(async () =>
			expect(
				await registry.request("project.status", { projectId: id }),
			).toMatchObject({ ok: true, value: { gitBranch: "main" } }),
		);
		await registry.request("project.status", { projectId: id });
		expect(launcher.calls).toHaveLength(1);
		expect(launcher.calls[0]).toMatchObject({
			executable: "/usr/bin/git",
			args: ["rev-parse", "--abbrev-ref", "HEAD"],
			cwd: ALPHA,
		});
		// A visible command, listed with the project.
		expect(commandRunner.list(id).map((r) => r.projectId)).toEqual([id]);
	});

	it("runs no git in a folder that is not a repository", async () => {
		const { openTo, statusOf, launcher } = serve({
			folders: { [ALPHA]: OAK },
			git: "/usr/bin/git",
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		expect("gitBranch" in (await statusOf(id))).toBe(false);
		expect(launcher.calls).toEqual([]);
	});

	it("leaves the branch out when git cannot read it (no commits yet), and bounds what it prints", async () => {
		let answer: FakeLaunchScript = { exitCode: 128 };
		const { openTo, statusOf, watcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () => answer,
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		expect("gitBranch" in (await statusOf(id))).toBe(false);
		answer = { output: [["stdout", `${"b".repeat(400)}\nsecond line\n`]] };
		watcher.change(ALPHA, [".git/HEAD"]);
		await vi.waitFor(async () =>
			expect((await statusOf(id)).gitBranch).toBe("b".repeat(255)),
		);
	});

	it("is reading while a batch is handled, then in sync, and announces both", async () => {
		let release: () => void = () => {};
		const { openTo, statusOf, watcher, events, launcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () =>
				new Promise<FakeLaunchScript>((resolve) => {
					release = () => resolve({ output: [["stdout", "main\n"]] });
				}),
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const fileSync = async () => (await statusOf(id)).fileSync;
		// The first status starts the branch read and answers at once.
		expect(await fileSync()).toBe("inSync");
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
		release();
		await vi.waitFor(async () =>
			expect((await statusOf(id)).gitBranch).toBe("main"),
		);
		const emit = vi.spyOn(events, "emit");
		watcher.change(ALPHA, [".git/HEAD"]);
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(2));
		// While the branch is read again, the status answers at once: the last branch, and reading.
		expect(await fileSync()).toBe("reading");
		expect(changed(emit, "project", id)).toBe(1);
		release();
		await vi.waitFor(async () => expect(await fileSync()).toBe("inSync"));
		expect(changed(emit, "project", id)).toBe(2);
	});

	it("is reading after a pyproject.toml batch until the OAK version is read again; unreadable when pyproject.toml cannot be read", async () => {
		const { openTo, statusOf, watcher, service, define } = serve({
			folders: { [ALPHA]: OAK },
		});
		const resolves = held({ result: RESOLVED });
		define("kernel.resolve", resolves.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const status = () => statusOf(id);
		watcher.change(ALPHA, ["pyproject.toml"]);
		await tick();
		expect((await status()).fileSync).toBe("reading");
		const unreadable: KernelVersionState = {
			state: "unknown",
			cause: "unreadable",
			reason: "pyproject.toml cannot be read.",
		};
		service.noteVersion(id, unreadable, true);
		// Still reading until the resolve the batch started has ended.
		expect((await status()).fileSync).toBe("reading");
		resolves.calls[0]?.finish();
		await vi.waitFor(async () =>
			expect(await status()).toMatchObject({
				fileSync: "unreadable",
				unreadableFile: "pyproject.toml",
			}),
		);
		service.noteVersion(id, { state: "resolving" }, false);
		expect((await status()).fileSync).toBe("unreadable");
		const fine: KernelVersionState = {
			state: "resolved",
			version: "0.10.2",
			source: "lock",
			installed: false,
			support: "supported",
			gateVersion: "0.10.2",
		};
		service.noteVersion(id, fine, true);
		const after = await status();
		expect(after.fileSync).toBe("inSync");
		expect("unreadableFile" in after).toBe(false);
	});

	it("is unreadable from the open when its version step found pyproject.toml unreadable", async () => {
		let note: ProjectServiceLike | undefined;
		const { openTo, registry, service } = serve({
			folders: { [ALPHA]: OAK },
			resolveVersion: async (projectId) => {
				note?.noteVersion(
					projectId,
					{ state: "unknown", cause: "unreadable", reason: "x" },
					true,
				);
				return undefined;
			},
		});
		note = service;
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		expect(
			await registry.request("project.status", { projectId: id }),
		).toMatchObject({
			ok: true,
			value: { fileSync: "unreadable", unreadableFile: "pyproject.toml" },
		});
	});

	it("answers the first status at once while git hangs, then announces the branch when it lands (P2 Task 15)", async () => {
		let release: () => void = () => {};
		const { openTo, statusOf, events, launcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			git: "/usr/bin/git",
			launch: () =>
				new Promise<FakeLaunchScript>((resolve) => {
					release = () => resolve({ output: [["stdout", "main\n"]] });
				}),
		});
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const emit = vi.spyOn(events, "emit");
		// A git that never answers: the status still answers, with no branch, while the read runs.
		const first = await statusOf(id);
		expect(first).toMatchObject({ fileSync: "inSync" });
		expect("gitBranch" in first).toBe(false);
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(1));
		// A second status while the read runs starts no second git.
		expect("gitBranch" in (await statusOf(id))).toBe(false);
		expect(launcher.calls).toHaveLength(1);
		expect(changed(emit, "project", id)).toBe(0);
		release();
		await vi.waitFor(() => expect(changed(emit, "project", id)).toBe(1));
		expect((await statusOf(id)).gitBranch).toBe("main");
		expect(launcher.calls).toHaveLength(1);
	});

	it("is reading while a resolve the renderer started is queued or running, then in sync, and announces both (P2 Task 15)", async () => {
		const { openTo, statusOf, watcher, events, startJob, define, jobs } = serve(
			{ folders: { [ALPHA]: OAK } },
		);
		const resolves = held({ result: RESOLVED });
		define("kernel.resolve", resolves.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const emit = vi.spyOn(events, "emit");
		const fileSync = async () => (await statusOf(id)).fileSync;
		// The renderer starts two: one runs, the next waits its turn.
		startJob("kernel.resolve", id);
		startJob("kernel.resolve", id);
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(1));
		const states = () =>
			jobs
				.list()
				.filter((j) => j.kind === "kernel.resolve")
				.map((j) => j.state);
		expect(states()).toEqual(["running", "queued"]);
		expect(await fileSync()).toBe("reading");
		// A batch now finds the renderer's resolve waiting, starts none of its own, and still reads until it ends.
		watcher.change(ALPHA, ["pyproject.toml"]);
		await tick();
		expect(states()).toEqual(["running", "queued"]);
		expect(await fileSync()).toBe("reading");
		resolves.calls[0]?.finish();
		await vi.waitFor(() => expect(resolves.calls).toHaveLength(2));
		expect(await fileSync()).toBe("reading");
		const before = changed(emit, "project", id);
		resolves.calls[1]?.finish();
		await vi.waitFor(() =>
			expect(changed(emit, "project", id)).toBe(before + 1),
		);
		expect(await fileSync()).toBe("inSync");
	});
});

type ProjectServiceLike = Pick<ProjectService, "noteVersion">;

describe("ProjectService: project.close (P2 Task 10)", () => {
	it("closes a project with nothing running without asking: scope, watch, commands, version and current all go", async () => {
		const {
			openTo,
			registry,
			scopes,
			watcher,
			events,
			confirmClose,
			commandRunner,
			capabilities,
		} = serve({ folders: { [ALPHA]: OAK } });
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		await commandRunner.run({
			executable: "uv",
			args: ["--version"],
			cwd: ALPHA,
			projectId: id,
		});
		capabilities.set(id, {
			state: "resolved",
			version: "0.10.2",
			source: "lock",
			installed: false,
			support: "supported",
			gateVersion: "0.10.2",
		});
		expect(capabilities.status("framework.openai", id)).toBe("available");
		const emit = vi.spyOn(events, "emit");
		expect(await registry.request("project.close", { projectId: id })).toEqual({
			ok: true,
			value: { outcome: "closed" },
		});
		expect(confirmClose).not.toHaveBeenCalled();
		expect(scopes.get(id)).toBeUndefined();
		expect(watcher.watching(ALPHA)).toBe(false);
		expect(commandRunner.list(id)).toEqual([]);
		expect(capabilities.status("framework.openai", id)).toBe("unknown");
		expect(await registry.request("project.current", {})).toEqual({
			ok: true,
			value: {},
		});
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "project",
		});
	});

	it("refuses a project that is not open", async () => {
		const { registry } = serve();
		expect(
			await registry.request("project.close", {
				projectId: "0123456789abcdef",
			}),
		).toMatchObject({ ok: false, error: { code: "project.notOpen" } });
	});

	it("refuses a project that is being opened but is not yet current: the open goes on and the open project stays until it commits", async () => {
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		let reached = false;
		const s = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			resolveVersion: async (projectId) => {
				if (projectId !== (await projectIdOf(BETA))) return undefined;
				reached = true;
				await gate;
				return undefined;
			},
		});
		await s.openTo(ALPHA);
		const alpha = await projectIdOf(ALPHA);
		const beta = await projectIdOf(BETA);
		const started = await s.registry.request("project.open", { path: BETA });
		const { jobId } = (started as { value: { jobId: JobId } }).value;
		await vi.waitFor(() => expect(reached).toBe(true));
		// BETA's scope is open for its version step, but BETA is not the window's project yet.
		expect(s.scopes.get(beta)).toBeDefined();
		expect(
			await s.registry.request("project.close", { projectId: beta }),
		).toMatchObject({ ok: false, error: { code: ERROR_CODES.projectNotOpen } });
		expect(s.scopes.get(alpha)).toBeDefined();
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: ALPHA } },
		});
		release();
		expect((await s.runUntil("succeeded", jobId)).result).toMatchObject({
			outcome: "opened",
			project: { id: beta },
		});
		expect(s.scopes.get(alpha)).toBeUndefined();
		expect(s.scopes.get(beta)?.disposed).toBe(false);
		expect(s.watcher.watching(BETA)).toBe(true);
		expect(await s.registry.request("project.current", {})).toMatchObject({
			value: { project: { root: BETA } },
		});
	});

	it("asks before cancelling the project's running jobs; Stay keeps the project and its jobs", async () => {
		const { openTo, registry, scopes, confirmClose, define, startJob, jobs } =
			serve({ folders: { [ALPHA]: OAK }, confirmClose: async () => "stay" });
		const work = held();
		define("t.work", work.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("t.work", id);
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		expect(await registry.request("project.close", { projectId: id })).toEqual({
			ok: true,
			value: { outcome: "stayed" },
		});
		expect(confirmClose).toHaveBeenCalledOnce();
		const plan = confirmClose.mock.calls[0]?.[0];
		expect(plan?.toCancel.map((j) => j.id)).toEqual([jobId]);
		expect(plan?.blocking).toEqual([]);
		expect(scopes.get(id)).toBeDefined();
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("running");
		expect(work.calls[0]?.ctx.signal.aborted).toBe(false);
	});

	it("closes without asking when its only running job does not ask before stopping (a re-read of the version), and cancels it", async () => {
		const { openTo, registry, scopes, confirmClose, define, startJob, jobs } =
			serve({ folders: { [ALPHA]: OAK }, confirmClose: async () => "stay" });
		const reading = held();
		define("kernel.resolve", reading.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("kernel.resolve", id);
		await vi.waitFor(() => expect(reading.calls).toHaveLength(1));
		expect(await registry.request("project.close", { projectId: id })).toEqual({
			ok: true,
			value: { outcome: "closed" },
		});
		expect(confirmClose).not.toHaveBeenCalled();
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("cancelled");
		expect(scopes.get(id)).toBeUndefined();
	});

	it("asks only about the jobs that ask: a re-read of the version beside other work is left out of the question", async () => {
		const { openTo, registry, confirmClose, define, startJob } = serve({
			folders: { [ALPHA]: OAK },
			confirmClose: async () => "stay",
		});
		const reading = held();
		const work = held();
		define("kernel.resolve", reading.runner);
		define("t.work", work.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		startJob("kernel.resolve", id);
		const workId = startJob("t.work", id);
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		await registry.request("project.close", { projectId: id });
		const plan = confirmClose.mock.calls[0]?.[0];
		expect(plan?.toCancel.map((j) => j.id)).toEqual([workId]);
		expect(plan?.blocking).toEqual([]);
	});

	it("on Close, cancels the project's jobs, then closes it", async () => {
		const { openTo, registry, scopes, define, startJob, jobs } = serve({
			folders: { [ALPHA]: OAK },
		});
		const work = held();
		define("t.work", work.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("t.work", id);
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		expect(await registry.request("project.close", { projectId: id })).toEqual({
			ok: true,
			value: { outcome: "closed" },
		});
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("cancelled");
		expect(scopes.get(id)).toBeUndefined();
	});

	it("names a job that survives quit as blocking the close", async () => {
		const { openTo, registry, confirmClose, define, startJob } = serve({
			folders: { [ALPHA]: OAK },
			confirmClose: async () => "stay",
		});
		const apply = held();
		define("t.apply", apply.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("t.apply", id);
		await vi.waitFor(() => expect(apply.calls).toHaveLength(1));
		await registry.request("project.close", { projectId: id });
		const plan = confirmClose.mock.calls[0]?.[0];
		expect(plan?.blocking.map((j) => j.id)).toEqual([jobId]);
		expect(plan?.toCancel).toEqual([]);
	});

	it("abandons a runner that never ends after QUIT_WAIT_MS: the scope still closes, the watch ends, and it is logged", async () => {
		const { openTo, registry, scopes, watcher, define, startJob, clock, log } =
			serve({ folders: { [ALPHA]: OAK } });
		const deaf = held({ deaf: true });
		define("t.work", deaf.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		startJob("t.work", id);
		await vi.waitFor(() => expect(deaf.calls).toHaveLength(1));
		let answer: unknown;
		void registry.request("project.close", { projectId: id }).then((value) => {
			answer = value;
		});
		await vi.waitFor(() => expect(clock.sleeping).toBeGreaterThan(0));
		await clock.advance(QUIT_WAIT_MS - 1);
		await tick();
		expect(answer).toBeUndefined();
		await clock.advance(1);
		await vi.waitFor(() =>
			expect(answer).toEqual({ ok: true, value: { outcome: "closed" } }),
		);
		expect(scopes.get(id)).toBeUndefined();
		expect(watcher.watching(ALPHA)).toBe(false);
		expect(log).toHaveBeenCalledWith(expect.stringMatching(/Some work/));
	});

	it("waits for a job that has committed and never aborts it", async () => {
		const { openTo, registry, scopes, confirmClose, define, startJob, jobs } =
			serve({ folders: { [ALPHA]: OAK } });
		const committed = held({ commit: true });
		define("t.work", committed.runner);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("t.work", id);
		await vi.waitFor(() => expect(committed.calls).toHaveLength(1));
		let answer: unknown;
		void registry.request("project.close", { projectId: id }).then((value) => {
			answer = value;
		});
		await tick();
		await tick();
		// Nothing to ask: a committed job finishes; it is not cancelled.
		expect(confirmClose).not.toHaveBeenCalled();
		expect(committed.calls[0]?.ctx.signal.aborted).toBe(false);
		expect(answer).toBeUndefined();
		committed.calls[0]?.finish();
		await vi.waitFor(() =>
			expect(answer).toEqual({ ok: true, value: { outcome: "closed" } }),
		);
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("succeeded");
		expect(scopes.get(id)).toBeUndefined();
	});
});

describe("ProjectService: switching projects while jobs run (P2 Task 10)", () => {
	it("asks about the open project's jobs before the switch commits; Stay keeps it open and current and closes the new scope", async () => {
		const {
			openTo,
			registry,
			scopes,
			confirmClose,
			define,
			startJob,
			jobs,
			watcher,
		} = serve({ folders: { [ALPHA]: OAK, [BETA]: OAK } });
		const work = held();
		define("t.work", work.runner);
		const alpha = await projectIdOf(ALPHA);
		const beta = await projectIdOf(BETA);
		await openTo(ALPHA);
		const jobId = startJob("t.work", alpha);
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		confirmClose.mockImplementation(async () => {
			// Asked before the point of no return: the open can still be cancelled.
			const opening = jobs
				.list()
				.find((j) => j.kind === "project.open" && j.state === "running");
			expect(opening?.cancellable).toBe(true);
			return "stay";
		});
		const opened = await openTo(BETA);
		expect(opened.result).toEqual({ outcome: "stayed" });
		expect(confirmClose).toHaveBeenCalledOnce();
		expect(confirmClose.mock.calls[0]?.[0].toCancel.map((j) => j.id)).toEqual([
			jobId,
		]);
		expect(await registry.request("project.current", {})).toMatchObject({
			ok: true,
			value: { project: { id: alpha } },
		});
		expect(scopes.get(beta)).toBeUndefined();
		expect(scopes.get(alpha)).toBeDefined();
		expect(watcher.watching(BETA)).toBe(false);
		expect(watcher.watching(ALPHA)).toBe(true);
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("running");
	});

	it("drops the commands the new project's version step recorded when the person stays", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			confirmClose: async () => "stay",
			resolveVersion: async (projectId) => {
				await s.commandRunner.run({
					executable: "/work/beta/.venv/bin/python",
					args: ["-I"],
					cwd: BETA,
					projectId,
				});
				return undefined;
			},
		});
		const work = held();
		s.define("t.work", work.runner);
		await s.openTo(ALPHA);
		s.startJob("t.work", await projectIdOf(ALPHA));
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		const beta = await projectIdOf(BETA);
		expect((await s.openTo(BETA)).result).toEqual({ outcome: "stayed" });
		expect(
			s.commandRunner.list(beta).filter((r) => r.projectId === beta),
		).toEqual([]);
	});

	it("drops the commands the new project's version step recorded when the open is cancelled", async () => {
		const s = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
			resolveVersion: async (projectId, ctx) => {
				if (projectId !== (await projectIdOf(BETA))) return undefined;
				await s.commandRunner.run({
					executable: "/work/beta/.venv/bin/python",
					args: ["-I"],
					cwd: BETA,
					projectId,
				});
				await s.clock.sleep(30_000, ctx.signal);
				return undefined;
			},
		});
		await s.openTo(ALPHA);
		const beta = await projectIdOf(BETA);
		const started = await s.registry.request("project.open", { path: BETA });
		const { jobId } = (started as { value: { jobId: string } }).value;
		await vi.waitFor(() => expect(s.clock.sleeping).toBeGreaterThan(0));
		expect(s.commandRunner.list(beta).some((r) => r.projectId === beta)).toBe(
			true,
		);
		await s.registry.request("job.cancel", { jobId });
		await vi.waitFor(() =>
			expect(s.jobs.list().find((j) => j.id === jobId)?.state).toBe(
				"cancelled",
			),
		);
		expect(
			s.commandRunner.list(beta).filter((r) => r.projectId === beta),
		).toEqual([]);
	});

	it("reads the branch of each open project without one when git is found later, and announces it", async () => {
		let git: string | undefined;
		const { openTo, statusOf, service, events, launcher } = serve({
			folders: { [ALPHA]: { ...OAK, ".git/HEAD": "ref: refs/heads/main\n" } },
			launch: () => ({ output: [["stdout", "main\n"]] }),
		});
		service.setGitPath(() => git);
		const id = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		expect("gitBranch" in (await statusOf(id))).toBe(false);
		const emit = vi.spyOn(events, "emit");
		git = "/usr/bin/git";
		await service.toolchainChecked();
		expect(launcher.calls).toHaveLength(1);
		expect((await statusOf(id)).gitBranch).toBe("main");
		expect(changed(emit, "project", id)).toBe(1);
		// A project whose branch is known is not read again.
		await service.toolchainChecked();
		expect(launcher.calls).toHaveLength(1);
	});

	it("on Close, cancels the open project's jobs and switches", async () => {
		const { openTo, registry, scopes, confirmClose, define, startJob, jobs } =
			serve({ folders: { [ALPHA]: OAK, [BETA]: OAK } });
		const work = held();
		define("t.work", work.runner);
		const alpha = await projectIdOf(ALPHA);
		await openTo(ALPHA);
		const jobId = startJob("t.work", alpha);
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		const opened = await openTo(BETA);
		expect(opened.result).toMatchObject({ outcome: "opened" });
		expect(confirmClose).toHaveBeenCalledOnce();
		expect(jobs.list().find((j) => j.id === jobId)?.state).toBe("cancelled");
		expect(scopes.get(alpha)).toBeUndefined();
		expect(await registry.request("project.current", {})).toMatchObject({
			ok: true,
			value: { project: { root: BETA } },
		});
	});

	it("does not ask when nothing runs, or when the open project is opened again", async () => {
		const { openTo, confirmClose, define, startJob } = serve({
			folders: { [ALPHA]: OAK, [BETA]: OAK },
		});
		const work = held();
		define("t.work", work.runner);
		await openTo(ALPHA);
		await openTo(BETA);
		startJob("t.work", await projectIdOf(BETA));
		await vi.waitFor(() => expect(work.calls).toHaveLength(1));
		await openTo(BETA);
		expect(confirmClose).not.toHaveBeenCalled();
	});
});
