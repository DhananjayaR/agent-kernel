// The registry's contract test: registerServices (as index.ts calls it) builds the registry with createCore and
// serves every operation and stream the contract declares, each from its real service (the job and session
// operations from JobService and SessionService, with crash records in a temporary folder); the desktop adds
// exactly the handlers createCore leaves to a host, the same list the mock's fixtures fill (mockTransport.test.ts);
// and its services share the registry's masker and the app's log. The registry's own tests are in
// packages/runtime.
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	appInfo,
	appSetTheme,
	contract,
	ERROR_CODES,
	type StreamMessage,
} from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import {
	CatalogCapabilityChecker,
	createCore,
	FakeClock,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
	type Log,
	ProjectScopes,
} from "@ak-studio/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppService } from "./AppService";
import { registerServices, type ServiceDeps } from "./registerServices";
import { WindowService } from "./WindowService";

let root: string;
let log: ReturnType<typeof vi.fn<Log>>;
let deps: ServiceDeps;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "ak-studio-services-"));
	log = vi.fn<Log>();
	deps = {
		window: () => null,
		app: {
			version: "1.0.0",
			platform: "linux",
			preferencesFile: "/nonexistent/preferences.json",
		},
		jobRecordsDir: join(root, "jobs"),
		recentFile: join(root, "recent-projects.json"),
		chooseFolder: async () => undefined,
		openExternal: async () => {},
		confirmClose: async () => "close" as const,
		log,
	};
});

afterEach(() => {
	vi.useRealTimers();
	rmSync(root, { recursive: true, force: true });
});

const record = (jobId: string, kind = "about.demoJob") => ({
	jobId,
	kind,
	title: "Create project",
	startedAt: 1000,
	commandIds: [],
});

describe("registerServices", () => {
	it("serves the real contract completely with the app's own services (registerServices, as index.ts)", () => {
		const services = registerServices(deps);
		const { registry } = services;
		expect(services.app.theme).toBe("system");
		expect(registry.missingHandlers()).toEqual([]);
		expect(registry.started).toBe(false);
		expect(() => registry.start()).not.toThrow();
		expect(Object.keys(contract.operations)).toContain(appInfo.name);
		expect(Object.keys(contract.operations)).toContain(appSetTheme.name);
		expect(services.window).toBeDefined();
	});

	it("gives the registry a capability checker over the kernel catalog, which answers for each open project", () => {
		const services = registerServices(deps);
		expect(services.capabilities).toBeInstanceOf(CatalogCapabilityChecker);
		// A version not known yet is "unknown"; a known one answers from KERNEL_CATALOG (Azure Functions was
		// removed in 0.10.2, Microsoft Agent Framework arrived in 0.10.0).
		expect(services.capabilities.status("framework.maf", "p1")).toBe("unknown");
		services.capabilities.set("p1", {
			state: "resolved",
			version: "0.10.2",
			source: "environment",
			installed: true,
			support: "supported",
			gateVersion: "0.10.2",
		});
		expect(services.capabilities.status("framework.maf", "p1")).toBe(
			"available",
		);
		expect(services.capabilities.status("deploy.azure.serverless", "p1")).toBe(
			"removed",
		);
	});

	it("adds exactly the handlers createCore leaves to a host (the list the mock's fixtures fill too)", () => {
		const left = createCore({
			app: { version: "1.0.0", platform: "linux" },
			clock: new FakeClock(),
			log,
			records: new InMemoryJobRecordStore(),
			launcher: new FakeProcessLauncher(),
			toolPath: () => "/opt/tools/bin",
			home: "/home/studio",
			projectFs: (path) => new FakeProjectFs(path),
			watcher: new FakeWatcher(),
			recent: new InMemoryRecentStore(),
			catalog: KERNEL_CATALOG,
			confirmClose: async () => "close" as const,
		}).registry.missingHandlers();
		const added: string[] = [];
		const recorder = {
			handle(name: string) {
				added.push(name);
				return recorder;
			},
			handleStream(name: string) {
				added.push(name);
				return recorder;
			},
		};
		new AppService(deps.app).register(recorder as never);
		new WindowService(deps.window).register(recorder as never);
		// The app's and the window's own handlers are left to the host; the rest of what is left is served by the
		// desktop-only services. registerServices fills the list exactly: nothing is missing, and the registry
		// refuses a second handler for a name createCore already serves.
		expect(left).toEqual(expect.arrayContaining(added));
		expect(added.length).toBeGreaterThan(0);
		expect(registerServices(deps).registry.missingHandlers()).toEqual([]);
	});

	it("serves the job and session operations from JobService and SessionService, with records in the jobs folder", async () => {
		// A job that never ended in an earlier run: its record is in the folder the app passes.
		mkdirSync(deps.jobRecordsDir, { recursive: true });
		writeFileSync(
			join(deps.jobRecordsDir, "job-old-1.json"),
			JSON.stringify(record("job-old-1")),
		);
		const services = registerServices(deps);
		const { registry } = services;
		registry.start();

		await expect(registry.request("jobs.list", {})).resolves.toEqual({
			ok: true,
			value: { jobs: [] },
		});
		await expect(registry.request("jobs.interrupted", {})).resolves.toEqual({
			ok: true,
			value: { records: [record("job-old-1")] },
		});
		await expect(
			registry.request("jobs.dismissInterrupted", { jobId: "job-old-1" }),
		).resolves.toEqual({ ok: true, value: {} });
		expect(readdirSync(deps.jobRecordsDir)).toEqual([]);
		await expect(
			registry.request("jobs.dismissInterrupted", { jobId: "job-old-1" }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.jobNotFound },
		});
		await expect(
			registry.request("job.cancel", { jobId: "j1" }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.jobNotFound },
		});
		await expect(
			registry.request("job.respond", {
				jobId: "j1",
				requestId: "r1",
				answer: {},
			}),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.jobNotFound },
		});
		await expect(registry.request("sessions.list", {})).resolves.toEqual({
			ok: true,
			value: { sessions: [] },
		});
		await expect(
			registry.request("session.start", { kind: "t.kind", args: {} }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.sessionUnknownKind },
		});
		await expect(
			registry.request("session.stop", { sessionId: "s1" }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.sessionNotFound },
		});
		// What index.ts's quit rule reads: nothing running.
		expect(services.jobs.quitPlan()).toEqual({
			toCancel: [],
			blocking: [],
			finishing: [],
			cancelSilently: [],
		});
		expect(services.sessions.list()).toEqual([]);
		expect(services.scopes).toBeInstanceOf(ProjectScopes);
	});

	it.skipIf(process.platform !== "linux")(
		"runs commands on the real launcher with the tool PATH, and answers notFound for a missing tool (real process: Linux only)",
		async () => {
			const services = registerServices(deps);
			const ran = await services.commands.run({
				executable: "sh",
				args: ["-c", 'printf "%s" "$PATH"; exit 2'],
				cwd: root,
			});
			expect(ran).toMatchObject({ exitCode: 2, notFound: false });
			// The app's own PATH comes first in the tool PATH (ruling 14).
			const firstEntry = (process.env.PATH ?? "").split(":").find((e) => e);
			expect(ran.stdout.split(":")[0]).toBe(firstEntry);
			await expect(
				services.commands.run({
					executable: "ak-studio-no-such-tool",
					args: [],
					cwd: root,
				}),
			).resolves.toMatchObject({ exitCode: null, notFound: true });
		},
	);

	it("logs a corrupt job record through the app's log, masked with the registry's masker", async () => {
		mkdirSync(deps.jobRecordsDir, { recursive: true });
		writeFileSync(join(deps.jobRecordsDir, "job-tok-123456.json"), "{ nope");
		const services = registerServices(deps);
		const { registry } = services;
		registry.start();
		services.masker.add("tok-123456");
		await expect(registry.request("jobs.interrupted", {})).resolves.toEqual({
			ok: true,
			value: { records: [] },
		});
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining("skipping job record job-••••.json"),
		);
		expect(JSON.stringify(log.mock.calls)).not.toContain("tok-123456");
	});

	it("drops, at start-up, a crash record whose kind the app no longer runs, and logs it", async () => {
		mkdirSync(deps.jobRecordsDir, { recursive: true });
		writeFileSync(
			join(deps.jobRecordsDir, "job-old-1.json"),
			JSON.stringify(record("job-old-1", "project.create")),
		);
		const { registry } = registerServices(deps);
		registry.start();
		await expect(registry.request("jobs.interrupted", {})).resolves.toEqual({
			ok: true,
			value: { records: [] },
		});
		expect(readdirSync(deps.jobRecordsDir)).toEqual([]);
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining("job-old-1 (project.create)"),
		);
	});

	it("serves events and stream.read from EventBus and StreamHub", () => {
		vi.useFakeTimers();
		const services = registerServices(deps);
		const { registry } = services;
		registry.start();

		const events: StreamMessage[] = [];
		expect(registry.subscribe("events", {}, (m) => events.push(m)).ok).toBe(
			true,
		);
		services.events.emit({ type: "domain.changed", domain: "about" });
		expect(events).toEqual([
			{ ok: true, event: { type: "domain.changed", domain: "about" } },
		]);

		services.masker.add("hunter22");
		const streamId = services.streams.create();
		services.streams.write(streamId, "stdout", "password hunter22");
		services.streams.end(streamId);
		const batches: StreamMessage[] = [];
		expect(
			registry.subscribe("stream.read", { streamId }, (m) => batches.push(m))
				.ok,
		).toBe(true);
		vi.runAllTimers();
		expect(batches).toEqual([
			{
				ok: true,
				event: {
					chunks: [expect.objectContaining({ text: "password ••••" })],
					dropped: 0,
					ended: true,
				},
			},
		]);
		expect(
			registry.subscribe("stream.read", { streamId: "nope" }, () => {}),
		).toMatchObject({ ok: false, error: { code: ERROR_CODES.streamNotFound } });
	});

	it("masks with one masker: a secret added to it is hidden in error details and in stream output", async () => {
		vi.useFakeTimers();
		const services = registerServices(deps);
		const { registry } = services;
		registry.start();
		expect(services.masker).toBe(registry.masker);

		services.masker.add("tok-123456");
		await expect(registry.request("app.tok-123456", {})).resolves.toMatchObject(
			{
				ok: false,
				error: { code: ERROR_CODES.unknownOperation, detail: "app.••••" },
			},
		);
		const streamId = services.streams.create();
		services.streams.write(streamId, "stdout", "using tok-123456");
		const batches: StreamMessage[] = [];
		registry.subscribe("stream.read", { streamId }, (m) => batches.push(m));
		vi.runAllTimers();
		expect(JSON.stringify(batches)).not.toContain("tok-123456");
		expect(batches).toEqual([
			{
				ok: true,
				event: expect.objectContaining({
					chunks: [expect.objectContaining({ text: "using ••••" })],
				}),
			},
		]);
	});
});
