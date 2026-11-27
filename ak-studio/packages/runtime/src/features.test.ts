// The list of runtime feature services: registerFeatureServices creates each one and registers its handlers on
// the registry it is given, every name a declared operation and none twice. The app's own wiring (desktop and
// mock, both through createCore) is checked whole by core.test.ts, registerServices.test.ts and
// mockTransport.test.ts, which start a registry over the real contract.
import { operations } from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { CatalogCapabilityChecker } from "./capabilities";
import { CommandRunner } from "./commands/CommandRunner";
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
import { ProjectScopes } from "./scope";
import { SecretMasker } from "./secrets";
import { SessionService } from "./sessions";
import { StreamHub } from "./streams";

function deps() {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const streams = new StreamHub({ masker, log });
	const scopes = new ProjectScopes({ masker, log });
	const jobs = new JobService({
		events,
		streams,
		scopes,
		records: new InMemoryJobRecordStore(),
		masker,
		log,
	});
	const sessions = new SessionService({ events, streams, scopes, masker, log });
	const clock = new FakeClock();
	const toolPath = () => "/opt/tools/bin";
	const commandRunner = new CommandRunner({
		launcher: new FakeProcessLauncher(),
		streams,
		events,
		masker,
		clock,
		toolPath,
	});
	return {
		app: { version: "1.2.3", platform: "linux" as const },
		clock,
		projectFs: (root: string) => new FakeProjectFs(root),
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
		capabilities: new CatalogCapabilityChecker({ catalog: KERNEL_CATALOG }),
		confirmClose: async () => "close" as const,
	};
}

describe("registerFeatureServices", () => {
	it("registers each feature service's handlers once, each for a declared operation", () => {
		const handled: string[] = [];
		const registry = {
			handle: (name: string) => {
				handled.push(name);
			},
		};
		const services = registerFeatureServices(registry, deps());
		for (const service of services)
			expect(typeof service.register).toBe("function");
		for (const name of handled)
			expect(Object.keys(operations), name).toContain(name);
		expect(new Set(handled).size).toBe(handled.length);
	});
});
