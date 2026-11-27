// The runtime's feature services, in one list: the browser-safe services that serve a feature's operations
// (architecture.md, Main-process services). Each entry is a factory that builds the service from its dependencies,
// passed to its constructor. The desktop's registerServices (the real ports from P2) and the browser's mock
// transport (the fakes from ports/fakes.ts) both call `registerFeatureServices`, so the mock serves every feature
// operation the app serves (P1b-plan ruling 9). `pnpm new:operation` creates a feature's service under
// src/<feature>/ and adds its factory to FEATURE_SERVICES; a service that needs Node or Electron itself lives in
// apps/desktop instead (`pnpm new:operation --desktop`).
import type { Operations, Platform } from "@ak-studio/contract";
import { AboutService } from "./about/AboutService";
import type { CatalogCapabilityChecker } from "./capabilities";
import type { CommandRunner } from "./commands/CommandRunner";
import { CommandsService } from "./commands/CommandsService";
import type { EventBus } from "./events";
import type { Log } from "./host";
import type { JobService } from "./jobs";
import { KernelService, recentVersionOf } from "./kernel/KernelService";
import type { Clock } from "./ports/clock";
import type { ProjectFs } from "./ports/projectFs";
import type { RecentStore } from "./ports/recentStore";
import type { Watcher } from "./ports/watcher";
import { type ClosePrompt, ProjectService } from "./project/ProjectService";
import type { RequestRegistrar } from "./registry";
import type { ProjectScopes } from "./scope";
import type { SecretMasker } from "./secrets";
import type { SessionService } from "./sessions";
import type { StreamHub } from "./streams";
import { ToolchainService } from "./toolchain/ToolchainService";

/** The running app, as `app.info` reports it: its version, and its platform ("browser" under the mock transport). */
export interface AppIdentity {
	readonly version: string;
	readonly platform: Platform;
}

/**
 * What a feature service is built with: the app it runs in, the clock (every wait goes through it, so tests run
 * at full speed), the ports (`projectFs` is a factory: one ProjectFs per open project, held by its scope, so a
 * handler reads `scopes.require(projectId).fs`; `watcher` watches a project folder), the home folder and tool
 * PATH, and the core services, among them `commandRunner`, the only way a service starts a process (a job's runner
 * uses `ctx.run`, which goes through it). A job kind's runner is given with
 * `jobs.define(name, runner)` and served with `handle(name, jobs.handler(name))`.
 */
export interface FeatureDeps {
	readonly app: AppIdentity;
	readonly clock: Clock;
	/** Builds the ProjectFs for a project folder; ProjectService calls it when it opens a scope. */
	readonly projectFs: (root: string) => ProjectFs;
	readonly watcher: Watcher;
	/** The recent-projects list, in the app's data folder (never in a project); ProjectService reads and writes it. */
	readonly recent: RecentStore;
	/** The person's home folder: the working directory of a command run with no project open. */
	readonly home: string;
	/** The PATH commands are given (ruling 14); CommandRunner asks it on every run. */
	readonly toolPath: () => string;
	/** Runs, records and streams every process the Studio starts. */
	readonly commandRunner: CommandRunner;
	readonly jobs: JobService;
	readonly sessions: SessionService;
	readonly streams: StreamHub;
	readonly events: EventBus;
	readonly scopes: ProjectScopes;
	readonly masker: SecretMasker;
	/**
	 * The registry's capability checker (createCore builds it): KernelService writes each open project's
	 * KernelVersionState into it, and clears it when the project closes.
	 */
	readonly capabilities: CatalogCapabilityChecker;
	/** Where a service reports a failure it carries on from (a recent-list write); masked by createCore. */
	readonly log: Log;
	/**
	 * Asks whether to close a project while its jobs run (P2-plan ruling 7): a native dialog on the desktop (closeGate),
	 * a scripted answer in the mock. ProjectService asks it before `project.close` and before a switch.
	 */
	readonly confirmClose: ClosePrompt;
}

/** A feature's runtime service: one class per feature, registering a handler for each of its operations. */
export interface FeatureService {
	register(registry: RequestRegistrar<Operations>): void;
}

/** Every runtime feature service, as a factory (`pnpm new:operation` adds each feature's when it creates it). */
const FEATURE_SERVICES: readonly ((deps: FeatureDeps) => FeatureService)[] = [
	(deps) => new AboutService(deps),
	(deps) => new CommandsService(deps),
	(deps) => new KernelService(deps),
	(deps) => new ProjectService(deps),
	(deps) => new ToolchainService(deps),
];

/**
 * Builds every runtime feature service from `deps` and registers its handlers on `registry` (before
 * `registry.start()`). Answers the services, in list order.
 */
export function registerFeatureServices(
	registry: RequestRegistrar<Operations>,
	deps: FeatureDeps,
): FeatureService[] {
	const services = FEATURE_SERVICES.map((create) => {
		const service = create(deps);
		service.register(registry);
		return service;
	});
	// `project.open`'s second step finds the OAK version (P2 Task 9): ProjectService's seam is KernelService.resolve,
	// and the recent entry keeps what it found. ProjectService also hears every version reading (whether
	// pyproject.toml could be read, P2 Task 10), and asks ToolchainService's last answer where git is.
	const project = services.find((s) => s instanceof ProjectService);
	const kernel = services.find((s) => s instanceof KernelService);
	const toolchain = services.find((s) => s instanceof ToolchainService);
	if (project && kernel) {
		project.setVersionResolver(async (projectId, ctx) =>
			recentVersionOf(await kernel.resolve(projectId, ctx)),
		);
		kernel.onReading((projectId, reading, settled) =>
			project.noteVersion(projectId, reading.version, settled),
		);
	}
	if (project && toolchain) {
		project.setGitPath(() => {
			const git = toolchain
				.status()
				.tools.find((tool) => tool.id === "git" && tool.state === "found");
			return git === undefined ? undefined : (git.path ?? "git");
		});
		// A project opened before the check has no branch yet: read it once git may have been found.
		toolchain.onChecked(() => {
			void project.toolchainChecked();
		});
	}
	return services;
}
