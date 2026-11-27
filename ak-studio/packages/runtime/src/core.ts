// createCore: the one factory that builds the Studio's core services (P2-plan ruling 7, P1b final review minor 11).
// The desktop's registerServices and the browser's mock (createMockBackend) both call it, so they cannot drift: it
// builds the capability checker over the host's catalog (P2-plan ruling 9) and the ServiceRegistry with it, then
// the event bus, stream hub, project scopes, CommandRunner, JobService and SessionService over the registry's one masker,
// registers them and every runtime feature service, and drops crash records whose kind this app no longer runs.
// What only the host can give comes in as options: its identity, clock and log, the catalog, the crash-record
// store, the ports (the recent-projects store among them), the home folder, the tool PATH and the close prompt. The host then registers its own handlers (the app's and the window's, desktop-only
// services; the mock's fixtures) and calls `registry.start()`.
import type {
	Contract,
	JobKindMap,
	JobKinds,
	Operations,
	Streams,
} from "@ak-studio/contract";
import type { CapabilityCatalog } from "@ak-studio/kernel-catalog";
import { CatalogCapabilityChecker } from "./capabilities";
import { CommandRunner } from "./commands/CommandRunner";
import { EventBus } from "./events";
import {
	type AppIdentity,
	type FeatureDeps,
	type FeatureService,
	registerFeatureServices,
} from "./features";
import { type Log, maskedLog } from "./host";
import { JobService } from "./jobs";
import type { Clock } from "./ports/clock";
import type { JobRecordStore } from "./ports/jobRecordStore";
import type { ProcessLauncher } from "./ports/processLauncher";
import type { ProjectFs } from "./ports/projectFs";
import type { RecentStore } from "./ports/recentStore";
import type { Watcher } from "./ports/watcher";
import type { ClosePrompt } from "./project/ProjectService";
import { ServiceRegistry } from "./registry";
import { ProjectScopes } from "./scope";
import type { SecretMasker } from "./secrets";
import { SessionService } from "./sessions";
import { StreamHub } from "./streams";

export interface CoreOptions {
	/**
	 * The contract to serve; the app's by default. Tests pass a test-local one, and then a handler for a name it
	 * does not declare is skipped (with the app's contract every handler must be declared, or the factory throws).
	 */
	contract?: Contract;
	/** The running app's version and platform. */
	app: AppIdentity;
	/** Every wait and every job's start time; tests pass a FakeClock. */
	clock: Clock;
	/** Where the services report bugs and failures (the registry's log); lines that can carry outside text are masked. */
	log: Log;
	/** The crash records of running jobs. */
	records: JobRecordStore;
	/** Starts processes; the runtime's CommandRunner is built over it. */
	launcher: ProcessLauncher;
	/** The PATH commands are given (ruling 14). Asked on every run, never while building. */
	toolPath: () => string;
	/** The person's home folder: the working directory of a command run with no project open. */
	home: string;
	/** Builds the ProjectFs for a project folder, one per open project. Not called while building. */
	projectFs: (root: string) => ProjectFs;
	/** Watches project folders. */
	watcher: Watcher;
	/** The recent-projects list: `<userData>/recent-projects.json` on the desktop, in memory in the mock. */
	recent: RecentStore;
	/**
	 * The kernel capability catalog the registry checks gated operations against (KERNEL_CATALOG in the app and the
	 * mock; tests may pass their own). createCore builds the CatalogCapabilityChecker over it.
	 */
	catalog: CapabilityCatalog;
	/** The job kinds JobService runs; the contract's by default (the desktop's e2e hooks add a test kind). */
	jobKinds?: JobKindMap;
	/**
	 * The answer to "close this project while jobs run?" (ruling 7): the desktop's closeGate (a native dialog), the
	 * mock's scripted answer. ProjectService asks it before closing a project with jobs running.
	 */
	confirmClose: ClosePrompt;
}

/** The core services, registered on `registry` (not started). */
export interface Core {
	registry: ServiceRegistry;
	/** The registry's capability checker: KernelService writes each open project's version state into it. */
	capabilities: CatalogCapabilityChecker;
	masker: SecretMasker;
	events: EventBus;
	streams: StreamHub;
	scopes: ProjectScopes;
	/** Runs, records and streams every process; ProjectService drops a project's records when it closes. */
	commands: CommandRunner;
	jobs: JobService;
	sessions: SessionService;
	/** The runtime feature services, in FEATURE_SERVICES order. */
	features: FeatureService[];
	/** What the feature services were built with; the desktop builds its desktop-only services from the same. */
	deps: FeatureDeps;
}

type AnyHandler = (...args: never[]) => unknown;

/** A registrar that passes on only what `contract` declares (for a test-local contract). */
function declaredOnly(registry: ServiceRegistry, contract: Contract) {
	const target = registry as unknown as {
		handle(name: string, handler: AnyHandler): unknown;
		handleStream(name: string, handler: AnyHandler): unknown;
	};
	const registrar = {
		register(service: { register(registry: never): void }) {
			service.register(registrar as never);
			return registrar;
		},
		handle(name: string, handler: AnyHandler) {
			if (Object.hasOwn(contract.operations, name))
				target.handle(name, handler);
			return registrar;
		},
		handleStream(name: string, handler: AnyHandler) {
			if (Object.hasOwn(contract.streams, name))
				target.handleStream(name, handler);
			return registrar;
		},
	};
	return registrar as unknown as ServiceRegistry;
}

/**
 * Builds and registers the core services and every runtime feature service on a new ServiceRegistry. The registry
 * is not started: the caller adds its own handlers, then calls `registry.start()`, which throws if any declared
 * operation still has no handler.
 */
export function createCore(options: CoreOptions): Core {
	const { log, clock } = options;
	const capabilities = new CatalogCapabilityChecker({
		catalog: options.catalog,
	});
	const registry = new ServiceRegistry(
		options.contract === undefined
			? { log, capabilities }
			: {
					log,
					capabilities,
					// Typed as the app's contract: a test-local one is only served, never called through the types.
					contract: options.contract as unknown as Contract<
						Operations,
						Streams
					>,
				},
	);
	// One masker, the registry's: errors, stream output, job and session errors and every log line share it, so a
	// secret added once is hidden everywhere. The services that mask their own lines get the plain log; the hub
	// gets it masked.
	const masker = registry.masker;
	const events = new EventBus({ masker, log });
	const streams = new StreamHub({ masker, log: maskedLog(log, masker) });
	const scopes = new ProjectScopes({ masker, log });
	const commands = new CommandRunner({
		launcher: options.launcher,
		streams,
		events,
		masker,
		clock,
		toolPath: options.toolPath,
		log,
	});
	const jobs = new JobService({
		events,
		streams,
		scopes,
		records: options.records,
		masker,
		commandRunner: commands,
		// A job's `startedAt` comes from the same clock as its steps, so a FakeClock freezes its elapsed time too.
		now: () => clock.now(),
		log,
		// Typed as the contract's kinds: an extra test kind is reached only through the host's own hooks.
		...(options.jobKinds === undefined
			? {}
			: { jobKinds: options.jobKinds as JobKinds }),
	});
	const sessions = new SessionService({ events, streams, scopes, masker, log });

	const registrar =
		options.contract === undefined
			? registry
			: declaredOnly(registry, options.contract);
	registrar
		.register(events)
		.register(streams)
		.register(jobs)
		.register(sessions);
	const deps: FeatureDeps = {
		app: options.app,
		clock,
		projectFs: options.projectFs,
		watcher: options.watcher,
		recent: options.recent,
		home: options.home,
		toolPath: options.toolPath,
		commandRunner: commands,
		jobs,
		sessions,
		streams,
		events,
		scopes,
		masker,
		capabilities,
		log: maskedLog(log, masker),
		confirmClose: options.confirmClose,
	};
	const features = registerFeatureServices(registrar, deps);
	void jobs.dropUnknownRecords();
	return {
		registry,
		capabilities,
		masker,
		events,
		streams,
		scopes,
		commands,
		jobs,
		sessions,
		features,
		deps,
	};
}
