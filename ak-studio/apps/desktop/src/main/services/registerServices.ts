// Every service the app serves, on one ServiceRegistry. The core services and the runtime's feature services come
// from createCore (packages/runtime/src/core.ts), the same factory the browser's mock builds on, so the two cannot
// drift (P2-plan ruling 7); this adds only the desktop's own parts: the crash-record and recent-projects stores on
// disk, the real ports, AppService,
// WindowService, LinkService (the link opener) and (with `pnpm new:operation --desktop`) desktop-only feature services, each on its own line.
// index.ts serves the registry this returns, and the contract test (registerServices.test.ts) uses the same
// function, so a service dropped here fails the test and not only the app's start-up. No Electron import: index.ts
// passes Electron's values in.

import { statSync } from "node:fs";
import { homedir } from "node:os";
import type { JobKindMap } from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import {
	type CatalogCapabilityChecker,
	type ClosePrompt,
	type CommandRunner,
	createCore,
	type EventBus,
	type JobService,
	type Log,
	type ProjectScopes,
	type SecretMasker,
	type ServiceRegistry,
	type SessionService,
	type StreamHub,
	systemClock,
} from "@ak-studio/runtime";
import { ChokidarWatcher } from "../infra/ChokidarWatcher";
import { NodeJobRecordStore } from "../infra/NodeJobRecordStore";
import { NodeProcessLauncher } from "../infra/NodeProcessLauncher";
import { NodeProjectFs } from "../infra/NodeProjectFs";
import { NodeRecentStore } from "../infra/NodeRecentStore";
import { toolPath } from "../infra/toolPath";
import { AppService, type AppServiceOptions } from "./AppService";
import { LinkService } from "./LinkService";
import { ProjectDialogService } from "./ProjectDialogService";
import { type ControlledWindow, WindowService } from "./WindowService";

/** What the services need from the app (Electron's values, the data folder's files). */
export interface ServiceDeps {
	app: AppServiceOptions;
	/** The app's window, or null before it exists and after it closes. */
	window: () => ControlledWindow | null;
	/** The crash records' folder: `<userData>/jobs` (JOB_RECORDS_FOLDER). */
	jobRecordsDir: string;
	/** The recent-projects list: `<userData>/recent-projects.json` (RECENT_PROJECTS_FILE). */
	recentFile: string;
	/** The system's folder dialog (`project.chooseFolder`): the folder chosen, or undefined when cancelled. */
	chooseFolder: () => Promise<string | undefined>;
	/** Opens an allowed https page in the person's browser (`app.openExternal`; Electron's `shell.openExternal`). */
	openExternal: (url: string) => Promise<void>;
	/** Asks whether to close a project while its jobs run: closeGate over a native dialog (index.ts). */
	confirmClose: ClosePrompt;
	/** The main process's log: the registry's and every service's; their lines reach it masked. */
	log: Log;
	/**
	 * The job kinds JobService runs; the contract's by default. Only the e2e test hooks pass more (testJobs.ts: the
	 * contract's kinds and a test kind), so their runner can be defined.
	 */
	jobKinds?: JobKindMap;
}

/**
 * The registry (index.ts starts it and serves it over IPC) and the registered services, for index.ts to read
 * start-up state from (the stored theme) and to quit with.
 */
export interface Services {
	registry: ServiceRegistry;
	/** The registry's capability checker over KERNEL_CATALOG; KernelService writes each project's version into it. */
	capabilities: CatalogCapabilityChecker;
	app: AppService;
	window: WindowService;
	masker: SecretMasker;
	events: EventBus;
	streams: StreamHub;
	scopes: ProjectScopes;
	/** Runs, records and streams every process the Studio starts. */
	commands: CommandRunner;
	jobs: JobService;
	sessions: SessionService;
}

/** Builds the registry and registers every service on it. The caller starts it (`registry.start()`). */
export function registerServices(deps: ServiceDeps): Services {
	const { log } = deps;
	// The record store logs a corrupt file's name: masked with the registry's masker, which createCore makes, so it
	// is bound once the core exists. createCore already starts reading the store (the start-up drop of old records),
	// so this rests on order: the masker is bound synchronously below, before the first await, and the store can only
	// log after one.
	let masker: SecretMasker | undefined;
	const records = new NodeJobRecordStore(deps.jobRecordsDir, {
		log: (message) => log(masker ? masker.mask(message) : message),
	});
	const app = new AppService(deps.app);
	const { version, platform } = app.info();
	const home = homedir();
	const core = createCore({
		app: { version, platform },
		clock: systemClock,
		log,
		records,
		// The real ports (P2 Task 5): processes, the project folder and its changes, on Node.
		launcher: new NodeProcessLauncher(),
		toolPath: () =>
			toolPath({
				path: process.env.PATH,
				home,
				platform: process.platform,
				isDirectory,
			}),
		home,
		projectFs: (root) => new NodeProjectFs(root),
		recent: new NodeRecentStore(deps.recentFile, {
			log: (message) => log(masker ? masker.mask(message) : message),
		}),
		watcher: new ChokidarWatcher({
			onError: (error) => {
				const message = `file watching failed: ${error instanceof Error ? error.message : String(error)}`;
				log(masker ? masker.mask(message) : message);
			},
		}),
		catalog: KERNEL_CATALOG,
		confirmClose: deps.confirmClose,
		...(deps.jobKinds === undefined ? {} : { jobKinds: deps.jobKinds }),
	});
	masker = core.masker;
	const { registry } = core;
	registry.register(app);
	const window = new WindowService(deps.window);
	// Desktop-only feature services follow WindowService, each built from the runtime's feature dependencies,
	// `registry.register(new XService(core.deps))` (`pnpm new:operation --desktop` adds the line).
	registry.register(window);
	registry.register(
		new ProjectDialogService({ chooseFolder: deps.chooseFolder }),
	);
	registry.register(new LinkService({ openExternal: deps.openExternal }));
	return {
		registry,
		capabilities: core.capabilities,
		app,
		window,
		masker: core.masker,
		events: core.events,
		streams: core.streams,
		scopes: core.scopes,
		commands: core.commands,
		jobs: core.jobs,
		sessions: core.sessions,
	};
}

function isDirectory(dir: string): boolean {
	try {
		return statSync(dir).isDirectory();
	} catch {
		return false;
	}
}
