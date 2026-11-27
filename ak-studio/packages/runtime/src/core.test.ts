// createCore's tests: the one factory the desktop and the mock both build their services with (P2-plan ruling 7).
// It builds each core service once over one masker, registers them and every feature service on the registry it
// constructs, leaves only the host's own operations (`app.*`, `window.*`, desktop-only services) for the caller,
// and drops crash records whose kind this app no longer runs before `jobs.interrupted` can list them.
import {
	command,
	commandsList,
	contract,
	ERROR_CODES,
	eventsStream,
	job,
	jobKinds,
	jobsInterrupted,
	jobsList,
	operations,
} from "@ak-studio/contract";
import { createCatalog } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { CatalogCapabilityChecker } from "./capabilities";
import { CommandRunner } from "./commands/CommandRunner";
import { type CoreOptions, createCore } from "./core";
import { EventBus } from "./events";
import { registerFeatureServices } from "./features";
import { JobService } from "./jobs";
import {
	FakeClock,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
} from "./ports/fakes";
import type { JobRecord } from "./ports/jobRecordStore";
import { ProjectScopes } from "./scope";
import { SessionService } from "./sessions";
import { StreamHub } from "./streams";

/** A test catalog: `t.capability` from OAK 0.10.0, removed in 0.10.2. */
const catalog = createCatalog([
	{ id: "t.capability", title: "Test", since: "0.10.0", until: "0.10.2" },
]);

/** A test-local operation that names a capability (the app's contract names none yet). */
const gated = command({
	name: "t.gated",
	input: z.strictObject({ projectId: z.string() }),
	output: z.object({}),
	capability: "t.capability",
});

function options(overrides: Partial<CoreOptions> = {}): CoreOptions {
	return {
		app: { version: "1.2.3", platform: "linux" },
		clock: new FakeClock(1000),
		log: vi.fn(),
		records: new InMemoryJobRecordStore(),
		launcher: new FakeProcessLauncher(),
		toolPath: () => "/opt/tools/bin",
		home: "/home/studio",
		projectFs: (root) => new FakeProjectFs(root),
		watcher: new FakeWatcher(),
		recent: new InMemoryRecentStore(),
		catalog,
		confirmClose: async () => "close" as const,
		...overrides,
	};
}

const record = (jobId: string, kind: string): JobRecord => ({
	jobId,
	kind,
	title: "A job",
	startedAt: 1,
	commandIds: [],
});

/** The feature services built again over fresh job and session services, with the names they register. */
function featuresAgain(core: ReturnType<typeof createCore>) {
	const { events, streams, scopes, masker } = core;
	const deps = {
		...core.deps,
		jobs: new JobService({
			events,
			streams,
			scopes,
			masker,
			records: new InMemoryJobRecordStore(),
		}),
		sessions: new SessionService({ events, streams, scopes, masker }),
	};
	const names: string[] = [];
	const recorder = {
		handle(name: string) {
			names.push(name);
			return recorder;
		},
	};
	return { services: registerFeatureServices(recorder, deps), names };
}

describe("createCore", () => {
	it("builds each core service once, over the registry's masker, and registers every one", () => {
		const core = createCore(options());
		expect(core.masker).toBe(core.registry.masker);
		expect(core.events).toBeInstanceOf(EventBus);
		expect(core.streams).toBeInstanceOf(StreamHub);
		expect(core.scopes).toBeInstanceOf(ProjectScopes);
		expect(core.jobs).toBeInstanceOf(JobService);
		expect(core.sessions).toBeInstanceOf(SessionService);
		expect(core.commands).toBeInstanceOf(CommandRunner);
		expect(core.deps.commandRunner).toBe(core.commands);
		expect(core.deps.home).toBe("/home/studio");
		// Every feature service is built, once.
		expect(core.features.map((service) => service.constructor)).toEqual(
			featuresAgain(core).services.map((service) => service.constructor),
		);
		expect(core.features.length).toBeGreaterThan(0);
		// The registry is not started: the host adds its own handlers first.
		expect(core.registry.started).toBe(false);
	});

	it("serves every core and feature operation, leaving the host's own (app.*, window.*, desktop-only) for the caller", () => {
		const core = createCore(options());
		const left = core.registry.missingHandlers();
		const all = [...Object.keys(operations), ...Object.keys(contract.streams)];
		const served = [
			"events",
			"stream.read",
			"job.cancel",
			"job.respond",
			"jobs.dismissInterrupted",
			"jobs.interrupted",
			"jobs.list",
			"session.start",
			"session.stop",
			"sessions.list",
			...featuresAgain(core).names,
		];
		for (const name of served) expect(left, name).not.toContain(name);
		expect([...left, ...served].sort()).toEqual([...all].sort());
		for (const name of all.filter((n) => /^(app|window)\./.test(n)))
			expect(left).toContain(name);
	});

	it("serves a test-local contract: handlers for names it does not declare are skipped", () => {
		const core = createCore(
			options({
				contract: {
					operations: {
						"jobs.list": jobsList,
						"jobs.interrupted": jobsInterrupted,
					},
					streams: { events: eventsStream },
				},
			}),
		);
		expect(core.registry.missingHandlers()).toEqual([]);
		expect(() => core.registry.start()).not.toThrow();
	});

	it("builds a capability checker over the catalog it is given, so a contract with a gated operation starts", async () => {
		const core = createCore(
			options({
				contract: { operations: { "t.gated": gated }, streams: {} },
			}),
		);
		expect(core.capabilities).toBeInstanceOf(CatalogCapabilityChecker);
		const handler = vi.fn(() => ({}));
		(
			core.registry as unknown as {
				handle(name: string, handler: () => object): unknown;
			}
		).handle("t.gated", handler);
		expect(() => core.registry.start()).not.toThrow();
		const ask = () => core.registry.request("t.gated", { projectId: "p1" });
		// Nothing written for the project yet: its version is unknown.
		await expect(ask()).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.versionUnknown },
		});
		const at = (gateVersion: string) =>
			core.capabilities.set("p1", {
				state: "resolved",
				version: gateVersion,
				source: "environment",
				installed: true,
				support: "supported",
				gateVersion,
			});
		at("0.9.5");
		await expect(ask()).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.capabilityUnavailable },
		});
		at("0.10.2");
		await expect(ask()).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.capabilityUnavailable },
		});
		expect(handler).not.toHaveBeenCalled();
		at("0.10.1");
		await expect(ask()).resolves.toEqual({ ok: true, value: {} });
		expect(handler).toHaveBeenCalledOnce();
	});

	it("does not call the ports while building: a host may pass ones that fail on use", () => {
		const projectFs = vi.fn(() => {
			throw new Error("not available");
		});
		const launcher = new FakeProcessLauncher();
		const launch = vi.spyOn(launcher, "launch");
		const toolPath = vi.fn(() => "/opt/tools/bin");
		const core = createCore(options({ projectFs, launcher, toolPath }));
		expect(core.deps.projectFs).toBe(projectFs);
		expect(projectFs).not.toHaveBeenCalled();
		expect(launch).not.toHaveBeenCalled();
		expect(toolPath).not.toHaveBeenCalled();
	});

	it("wires project.open's version step to KernelService (P2 Task 9): the version, the checker and the recent entry", async () => {
		const root = "/projects/old";
		const files = {
			"pyproject.toml":
				'[project]\nname = "old"\ndependencies = ["agentkernel[openai]==0.9.3"]\n',
			"uv.lock":
				'version = 1\n\n[[package]]\nname = "agentkernel"\nversion = "0.9.3"\n',
		};
		const folders = new Map<string, FakeProjectFs>();
		const core = createCore(
			options({
				launcher: new FakeProcessLauncher(() => ({ notFound: true })),
				projectFs: (at) => {
					const fs =
						folders.get(at) ?? new FakeProjectFs(at, at === root ? files : {});
					folders.set(at, fs);
					return fs;
				},
				contract: {
					operations: {
						"project.open": contract.operations["project.open"],
						"project.recent": contract.operations["project.recent"],
						"kernel.version": contract.operations["kernel.version"],
					},
					streams: {},
				},
			}),
		);
		core.registry.start();
		await core.registry.request("project.open", { path: root });
		await vi.waitFor(() =>
			expect(core.jobs.list()[0]?.state).toBe("succeeded"),
		);
		const result = core.jobs.list()[0]?.result as
			| { project: { id: string } }
			| undefined;
		const id = result?.project.id ?? "";
		expect(
			await core.registry.request("kernel.version", { projectId: id }),
		).toMatchObject({
			ok: true,
			value: {
				version: { source: "lock", version: "0.9.3", support: "belowFloor" },
			},
		});
		expect(core.scopes.require(id).readOnly).toBe(true);
		// The probe is the project's command, though project.open's own input names no project.
		expect(core.commands.list(id)).toMatchObject([{ projectId: id }]);
		expect(core.capabilities.status("t.capability", id)).toBe("needs-upgrade");
		expect(await core.registry.request("project.recent", {})).toMatchObject({
			ok: true,
			value: {
				projects: [
					{ root, version: "0.9.3", versionNote: "readOnly", frameworks: [] },
				],
			},
		});
	});

	it("wires the open project's watch, version readings and git (P2 Task 10): a pyproject.toml change re-reads the version, an unreadable one shows in the status, and the branch comes from the git the toolchain found", async () => {
		const root = "/projects/watched";
		const fs = new FakeProjectFs(root, {
			"pyproject.toml":
				'[project]\nname = "w"\ndependencies = ["agentkernel>=0.10.2"]\n',
			".git/HEAD": "ref: refs/heads/main\n",
		});
		const watcher = new FakeWatcher();
		const launcher = new FakeProcessLauncher((request) =>
			request.args.includes("rev-parse")
				? { output: [["stdout", "main\n"]] }
				: request.executable === "git"
					? { output: [["stdout", "git version 2.43.0\n"]] }
					: { notFound: true },
		);
		const core = createCore(
			options({
				launcher,
				watcher,
				projectFs: () => fs,
				confirmClose: async () => "close",
				contract: {
					operations: Object.fromEntries(
						[
							"project.open",
							"project.status",
							"kernel.resolve",
							"toolchain.detect",
						].map((name) => [
							name,
							contract.operations[name as keyof typeof contract.operations],
						]),
					) as never,
					streams: {},
				},
			}),
		);
		core.registry.start();
		const run = async (name: string, input: object) => {
			const started = (await core.registry.request(
				name as "project.open",
				input as never,
			)) as { ok: true; value: { jobId: string } };
			await vi.waitFor(() =>
				expect(
					core.jobs.list().find((j) => j.id === started.value.jobId)?.state,
				).toMatch(/succeeded|failed/),
			);
			return core.jobs.list().find((j) => j.id === started.value.jobId);
		};
		await run("toolchain.detect", {});
		const opened = await run("project.open", { path: root });
		expect(opened?.state).toBe("succeeded");
		const id =
			(opened?.result as { project: { id: string } } | undefined)?.project.id ??
			"";
		const status = async () =>
			(await core.registry.request("project.status", {
				projectId: id,
			})) as { ok: true; value: Record<string, unknown> };
		// The first status starts the branch read in the background; the branch lands a moment later.
		await status();
		await vi.waitFor(async () =>
			expect((await status()).value).toMatchObject({
				gitBranch: "main",
				fileSync: "inSync",
			}),
		);
		await fs.write(
			"pyproject.toml",
			"[project\n",
			(await fs.read("pyproject.toml")).revision,
		);
		watcher.change(root, ["pyproject.toml"]);
		await vi.waitFor(() =>
			expect(
				core.jobs.list().find((j) => j.kind === "kernel.resolve")?.state,
			).toBe("succeeded"),
		);
		await vi.waitFor(async () =>
			expect((await status()).value).toMatchObject({
				fileSync: "unreadable",
				unreadableFile: "pyproject.toml",
			}),
		);
	});

	it("shows the branch of a project opened before toolchain.detect once detect finds git (P2 Task 10, fix round 1)", async () => {
		const root = "/projects/early";
		const fs = new FakeProjectFs(root, {
			"pyproject.toml":
				'[project]\nname = "e"\ndependencies = ["agentkernel>=0.10.2"]\n',
			".git/HEAD": "ref: refs/heads/main\n",
		});
		const launcher = new FakeProcessLauncher((request) =>
			request.args.includes("rev-parse")
				? { output: [["stdout", "main\n"]] }
				: request.executable === "git"
					? { output: [["stdout", "git version 2.43.0\n"]] }
					: { notFound: true },
		);
		const core = createCore(
			options({
				launcher,
				projectFs: () => fs,
				contract: {
					operations: Object.fromEntries(
						["project.open", "project.status", "toolchain.detect"].map(
							(name) => [
								name,
								contract.operations[name as keyof typeof contract.operations],
							],
						),
					) as never,
					streams: {},
				},
			}),
		);
		core.registry.start();
		const run = async (name: string, input: object) => {
			const started = (await core.registry.request(
				name as "project.open",
				input as never,
			)) as { ok: true; value: { jobId: string } };
			await vi.waitFor(() =>
				expect(
					core.jobs.list().find((j) => j.id === started.value.jobId)?.state,
				).toBe("succeeded"),
			);
			return core.jobs.list().find((j) => j.id === started.value.jobId);
		};
		const opened = await run("project.open", { path: root });
		const id =
			(opened?.result as { project: { id: string } } | undefined)?.project.id ??
			"";
		const status = async () =>
			(await core.registry.request("project.status", {
				projectId: id,
			})) as { ok: true; value: Record<string, unknown> };
		expect("gitBranch" in (await status()).value).toBe(false);
		const emit = vi.spyOn(core.events, "emit");
		await run("toolchain.detect", {});
		await vi.waitFor(() =>
			expect(emit).toHaveBeenCalledWith({
				type: "domain.changed",
				domain: "project",
				projectId: id,
			}),
		);
		expect((await status()).value).toMatchObject({ gitBranch: "main" });
	});

	it("runs commands over the host's launcher with its tool PATH, and serves their records", async () => {
		const launcher = new FakeProcessLauncher(() => ({ exitCode: 0 }));
		const core = createCore(
			options({
				launcher,
				contract: {
					operations: { "commands.list": commandsList },
					streams: {},
				},
			}),
		);
		core.registry.start();
		const result = await core.commands.run({
			executable: "uv",
			args: ["--version"],
			cwd: core.deps.home,
		});
		expect(launcher.calls[0]?.env?.PATH).toBe("/opt/tools/bin");
		const listed = await core.registry.request("commands.list", {});
		expect(listed).toMatchObject({
			ok: true,
			value: { records: [{ id: result.commandId, state: "ended" }] },
		});
	});

	it("drops, at start-up, the crash records of kinds it does not run, logged, before jobs.interrupted lists any", async () => {
		const records = new InMemoryJobRecordStore();
		const known = Object.keys(jobKinds)[0];
		if (!known) throw new Error("the contract declares no job kind");
		await records.started(record("job-old-1", known));
		await records.started(record("job-old-2", "gone.renamedJob"));
		const log = vi.fn();
		const core = createCore(
			options({
				records,
				log,
				contract: {
					operations: { "jobs.interrupted": jobsInterrupted },
					streams: {},
				},
			}),
		);
		core.registry.start();
		// Asked at once: the answer waits for the drop.
		await expect(
			core.registry.request("jobs.interrupted", {}),
		).resolves.toEqual({
			ok: true,
			value: { records: [record("job-old-1", known)] },
		});
		expect([...records.data.keys()]).toEqual(["job-old-1"]);
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining("job-old-2 (gone.renamedJob)"),
		);
	});

	it("keeps the records of kinds passed in jobKinds (the desktop's e2e test kind)", async () => {
		const records = new InMemoryJobRecordStore();
		await records.started(record("job-old-1", "test.kind"));
		const core = createCore(
			options({
				records,
				jobKinds: {
					...jobKinds,
					"test.kind": job({
						name: "test.kind",
						input: z.strictObject({}),
						result: z.object({}),
						title: "Test kind",
						cancellable: true,
						survivesQuit: false,
					}),
				},
				contract: {
					operations: { "jobs.interrupted": jobsInterrupted },
					streams: {},
				},
			}),
		);
		core.registry.start();
		await expect(
			core.registry.request("jobs.interrupted", {}),
		).resolves.toMatchObject({
			ok: true,
			value: { records: [{ jobId: "job-old-1" }] },
		});
	});
});
