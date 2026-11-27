// The mock Transport, for the browser, tests and Storybook. It runs a real ServiceRegistry from
// @ak-studio/runtime (pre-flight ruling 9), built by createCore, the same factory the main process builds with
// (P2-plan ruling 7), so the renderer behaves the same against it as against the app: the input parsed, the
// output and stream events parsed and stripped, exceptions turned into StudioErrors, errors masked. createCore
// gives the core services (over in-memory job-record and recent-projects stores and the ports' fakes) and the runtime's feature
// services; this adds only the mock's own parts: fixture handlers for `app.*` and `window.*` and for the
// operations of desktop-only feature services (desktopFixtures.ts), and the caller's overrides. In the app's
// renderer this module is loaded only when there is no `window.studio` (client.ts imports it lazily).
import {
	type Contract,
	contract,
	DEFAULT_SHELL_LAYOUT,
	type HandlerInputOf,
	type HandlerResultOf,
	type InputOf,
	type Job,
	type OperationMap,
	type OperationName,
	type Operations,
	type OutputOf,
	type ShellLayout,
	type StreamEventOf,
	type StreamHandlerEventOf,
	type StreamHandlerInputOf,
	type StreamInputOf,
	type StreamMap,
	type StreamName,
	type Streams,
	type StudioError,
	StudioFailure,
	type ThemePreference,
	type Transport,
} from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import {
	type CatalogCapabilityChecker,
	type Clock,
	type CommandRunner,
	createCore,
	type EventBus,
	type FakeLaunchScript,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
	type JobService,
	type LaunchRequest,
	type Log,
	type ProjectScopes,
	type RecentEntry,
	type SecretMasker,
	type ServiceRegistry,
	type SessionService,
	type StreamHub,
	systemClock,
} from "@ak-studio/runtime";
import { desktopFixtureHandlers, type FixtureDeps } from "./desktopFixtures";
import { MOCK_PROJECTS, type MockProjectName } from "./fixtures";
import { logStreamError, type StreamErrorHandler } from "./ipcTransport";
import { defaultMockLauncherScript } from "./mockToolchain";

/**
 * The runtime's fake clock, for the mock's `clock` option: steps and ticks run when the caller moves time on. Exported
 * here because screen stories cannot import @ak-studio/runtime (only shared/bridge may, and unit tests).
 */
export { FakeClock } from "@ak-studio/runtime";
export {
	defaultMockLauncherScript,
	MOCK_TOOL_OUTPUT,
} from "./mockToolchain";

export type MockHandlers = {
	[N in OperationName]: (
		input: HandlerInputOf<Operations[N]>,
	) => HandlerResultOf<Operations[N]> | Promise<HandlerResultOf<Operations[N]>>;
};

export type MockStreamHandlers = {
	[N in StreamName]: (
		input: StreamHandlerInputOf<Streams[N]>,
		emit: (event: StreamHandlerEventOf<Streams[N]>) => void,
	) => () => void;
};

/**
 * The operations the mock answers from fixtures here: the app's own and the window's. The services serve the rest,
 * and desktopFixtures.ts answers the desktop-only services' (`app.openExternal` among them).
 */
export type MockFixtureName = Exclude<
	Extract<OperationName, `app.${string}` | `window.${string}`>,
	"app.openExternal"
>;

/**
 * The default project's folder: the mock's ProjectFs factory answers the support-triage fixture here, and an empty
 * folder for any other root (declared in fixtures.ts, beside the files, so the desktop fixtures can answer it too).
 */
export {
	MOCK_PROJECT_ROOT,
	MOCK_PROJECTS,
	type MockProjectName,
} from "./fixtures";

/** The mock's home folder: the working directory of a command run with no project open. */
export const MOCK_HOME = "/home/studio";

/** The PATH the mock's commands are given (they run nothing; FakeProcessLauncher only records it). */
export const MOCK_TOOL_PATH = "/usr/local/bin:/usr/bin:/bin";

/** The version the mock reports for `app.info`. */
export const MOCK_VERSION = "0.0.0-mock";

/** A fake window for the mock: a maximised flag that `window.toggleMaximize` flips and `window.state` reports. */
export interface MockWindow {
	maximized: boolean;
	listeners: Set<(maximized: boolean) => void>;
}

export function createMockWindow(): MockWindow {
	return { maximized: false, listeners: new Set() };
}

/**
 * Fixture answers: `app.info` reports the browser platform; `app.setTheme` and `app.setLayout` keep their values in
 * memory (a reload starts again from the defaults, as on a first run); `app.setUnsaved` is accepted and ignored (a
 * browser has no quit rule). The window requests act on `mockWindow` (minimise and close do nothing in a browser).
 */
export function defaultMockHandlers(
	initialTheme: ThemePreference = "system",
	initialLayout: ShellLayout = DEFAULT_SHELL_LAYOUT,
	mockWindow: MockWindow = createMockWindow(),
): Pick<MockHandlers, MockFixtureName> {
	let theme = initialTheme;
	let layout = initialLayout;
	return {
		"app.info": () => ({
			version: MOCK_VERSION,
			platform: "browser",
			theme,
			layout,
		}),
		"app.setLayout": (input) => {
			layout = input.layout;
			return { layout };
		},
		"app.setTheme": (input) => {
			theme = input.theme;
			return { theme };
		},
		"app.setUnsaved": () => ({}),
		"window.close": () => ({}),
		"window.minimize": () => ({}),
		"window.toggleMaximize": () => {
			mockWindow.maximized = !mockWindow.maximized;
			for (const listener of [...mockWindow.listeners])
				listener(mockWindow.maximized);
			return { maximized: mockWindow.maximized };
		},
	};
}

/** Fixture streams: `window.state` reports `mockWindow`'s flag at once and on every change. */
export function defaultMockStreams(
	mockWindow: MockWindow = createMockWindow(),
): Pick<MockStreamHandlers, "window.state"> {
	return {
		"window.state": (_input, emit) => {
			const listener = (maximized: boolean) => emit({ maximized });
			mockWindow.listeners.add(listener);
			emit({ maximized: mockWindow.maximized });
			return () => {
				mockWindow.listeners.delete(listener);
			};
		},
	};
}

export interface MockTransportOptions {
	/** Replace any handler: a fixture's, or one a service registers. */
	handlers?: Partial<MockHandlers>;
	streams?: Partial<MockStreamHandlers>;
	/** The contract to serve (default: the app's). Tests pass a test-local one; only what it declares is served. */
	contract?: Contract;
	/** Delay before each answer, to show pending states (default 0). */
	latencyMs?: number;
	onStreamError?: StreamErrorHandler;
	/** Where the registry and the services report bugs, as main's log does (default: the console). */
	log?: Log;
	/** The feature services' clock (default: the real one). Tests pass a FakeClock to run steps and ticks at once. */
	clock?: Clock;
	/**
	 * What the mock's processes do (default: `defaultMockLauncherScript`, every tool found). A story or test passes its
	 * own to show a machine with a tool missing.
	 */
	launcherScript?: (
		request: LaunchRequest,
	) => FakeLaunchScript | Promise<FakeLaunchScript>;
	/** The recent-projects list the mock starts with (default: empty); a story or test passes its own entries. */
	recentProjects?: readonly RecentEntry[];
	/**
	 * The scripted answer to "close this project while jobs run?" (default "close"); a test changes it later through
	 * `backend.closePrompt.answer`.
	 */
	closeAnswer?: "close" | "stay";
	/**
	 * The fixture project open when the mock starts (P2 Task 12), opened by the real `project.open` job before the
	 * transport answers its first request; none (the default) starts with no project open, at Welcome. MockApp,
	 * connectMock and the shell screens' stories pass "support-triage".
	 */
	project?: MockProjectName | null;
}

/** The mock's close prompt: answers `answer` and keeps each plan it was asked about. */
export interface MockClosePrompt {
	answer: "close" | "stay";
	asked: { toCancel: Job[]; blocking: Job[] }[];
}

/** The mock's transport and the services behind it, for tests that emit events or watch jobs and sessions. */
export interface MockBackend {
	transport: Transport;
	registry: ServiceRegistry<OperationMap, StreamMap>;
	/** The registry's capability checker over KERNEL_CATALOG, for tests and stories to set a project's version. */
	capabilities: CatalogCapabilityChecker;
	masker: SecretMasker;
	events: EventBus;
	streams: StreamHub;
	scopes: ProjectScopes;
	/** Runs, records and streams every process the Studio starts. */
	commands: CommandRunner;
	jobs: JobService;
	sessions: SessionService;
	window: MockWindow;
	/** The ports' fakes the features' runtime services are built with, for tests to script and inspect. */
	launcher: FakeProcessLauncher;
	/** The ProjectFs factory: one FakeProjectFs per root, the same each time it is asked for that root. */
	projectFs: (root: string) => FakeProjectFs;
	/** The recent-projects list, in memory (`recent.data.entries`). */
	recent: InMemoryRecentStore;
	watcher: FakeWatcher;
	/** Every address `app.openExternal` was asked to open, in order: the mock opens nothing. */
	openedLinks: string[];
	/** The scripted close prompt (`answer`, "close" unless the options say otherwise) and what it was asked. */
	closePrompt: MockClosePrompt;
	/**
	 * Settles once the start project (the `project` option) is open, or at once with none. The transport answers no
	 * request before it, so the first `project.current` already names the project.
	 */
	ready: Promise<void>;
}

type AnyRequestHandler = (input: unknown) => unknown;
type AnyStreamHandler = (
	input: unknown,
	emit: (event: unknown) => void,
) => () => void;

const consoleLog: Log = (message) => console.error(`[studio mock] ${message}`);

/**
 * Builds the mock: createCore's services first, then the fixtures, then the caller's overrides (an override of a
 * service's handler replaces it), each registered if the served contract declares it. The registry starts at
 * once, so a declared operation with no handler throws here, as the app refuses to start.
 */
export function createMockBackend(
	options: MockTransportOptions = {},
): MockBackend {
	const log = options.log ?? consoleLog;
	const served: Contract = options.contract ?? contract;
	const clock = options.clock ?? systemClock;
	// The ports' fakes: processes run nothing, each project folder is in memory (the support-triage fixture at
	// MOCK_PROJECT_ROOT), and the watcher reports only what a test announces.
	const launcher = new FakeProcessLauncher(
		options.launcherScript ?? defaultMockLauncherScript,
	);
	const folders = new Map<string, FakeProjectFs>();
	const projectFs = (root: string): FakeProjectFs => {
		let fs = folders.get(root);
		if (!fs) {
			const fixture = Object.values(MOCK_PROJECTS).find(
				(project) => project.root === root,
			);
			fs = new FakeProjectFs(root, fixture?.files ?? {});
			folders.set(root, fs);
		}
		return fs;
	};
	const watcher = new FakeWatcher();
	const recent = new InMemoryRecentStore({
		entries: (options.recentProjects ?? []).map((entry) => ({
			...entry,
			frameworks: [...entry.frameworks],
		})),
	});
	const closePrompt: MockClosePrompt = {
		answer: options.closeAnswer ?? "close",
		asked: [],
	};
	const core = createCore({
		...(options.contract === undefined ? {} : { contract: options.contract }),
		confirmClose: async (plan) => {
			closePrompt.asked.push(plan);
			return closePrompt.answer;
		},
		app: { version: MOCK_VERSION, platform: "browser" },
		clock,
		log,
		records: new InMemoryJobRecordStore(),
		launcher,
		toolPath: () => MOCK_TOOL_PATH,
		home: MOCK_HOME,
		projectFs,
		watcher,
		recent,
		catalog: KERNEL_CATALOG,
	});
	const registry = core.registry as unknown as ServiceRegistry<
		OperationMap,
		StreamMap
	>;
	const { scopes } = core;
	// What createCore's services serve; anything else the mock serves is added, not replaced.
	const left = new Set(registry.missingHandlers());
	const mockWindow = createMockWindow();
	const openedLinks: string[] = [];
	const requests: Record<string, AnyRequestHandler> = {
		...(defaultMockHandlers(
			"system",
			DEFAULT_SHELL_LAYOUT,
			mockWindow,
		) as Record<string, AnyRequestHandler>),
		...Object.fromEntries(
			Object.entries(desktopFixtureHandlers).map(([name, answer]) => [
				name,
				(input: unknown) =>
					(answer as (input: unknown, deps: FixtureDeps) => unknown)(input, {
						scopes,
						openedLinks,
					}),
			]),
		),
		...(options.handlers as Record<string, AnyRequestHandler> | undefined),
	};
	const streamHandlers: Record<string, AnyStreamHandler> = {
		...(defaultMockStreams(mockWindow) as Record<string, AnyStreamHandler>),
		...(options.streams as Record<string, AnyStreamHandler> | undefined),
	};
	for (const [name, handler] of Object.entries(requests)) {
		if (!Object.hasOwn(served.operations, name)) continue;
		if (left.has(name)) registry.handle(name, handler as never);
		else registry.replace(name, handler as never);
	}
	for (const [name, handler] of Object.entries(streamHandlers)) {
		if (Object.hasOwn(served.streams, name))
			registry.handleStream(name, handler as never);
	}
	registry.start();

	const ready = openStartProject(core.jobs, registry, options.project, log);
	const transport = createRegistryTransport(registry, {
		ready,
		latencyMs: options.latencyMs ?? 0,
		onStreamError: options.onStreamError ?? logStreamError,
		log,
	});
	return {
		transport,
		registry,
		capabilities: core.capabilities,
		masker: core.masker,
		events: core.events,
		streams: core.streams,
		scopes,
		commands: core.commands,
		jobs: core.jobs,
		sessions: core.sessions,
		window: mockWindow,
		launcher,
		projectFs,
		recent,
		watcher,
		openedLinks,
		closePrompt,
		ready,
	};
}

/**
 * Opens the start project through the real `project.open` job (no shortcut past ProjectService), and settles once
 * that job has ended. A start project that does not open is a bug in the mock's fixtures: logged, and the mock
 * starts with no project.
 */
async function openStartProject(
	jobs: JobService,
	registry: ServiceRegistry<OperationMap, StreamMap>,
	name: MockProjectName | null | undefined,
	log: Log,
): Promise<void> {
	if (name === undefined || name === null) return;
	const started = await registry.request("project.open", {
		path: MOCK_PROJECTS[name].root,
	});
	if (!started.ok) {
		log(`the start project ${name} did not open: ${started.error.message}`);
		return;
	}
	const { jobId } = started.value as { jobId: string };
	await jobs.ended(jobId);
	const job = jobs.list().find((listed) => listed.id === jobId);
	if (job?.state !== "succeeded")
		log(`the start project ${name} did not open: its job ${job?.state}`);
}

export function createMockTransport(
	options: MockTransportOptions = {},
): Transport {
	return createMockBackend(options).transport;
}

/**
 * A Transport over a registry in the same page: what IPC does in the app, without the wire. A request rejects
 * with a StudioFailure; a stream's events and its end reach the caller through callbacks that never throw back
 * into the services (StreamHub calls them from a timer, EventBus from inside `emit`).
 */
function createRegistryTransport(
	registry: ServiceRegistry<OperationMap, StreamMap>,
	options: {
		/** Every request waits for it first (the start project's open). */
		ready: Promise<void>;
		latencyMs: number;
		onStreamError: StreamErrorHandler;
		log: Log;
	},
): Transport {
	const { ready, latencyMs, onStreamError, log } = options;
	const guarded =
		<A extends unknown[]>(what: string, fn: (...args: A) => void) =>
		(...args: A): void => {
			try {
				fn(...args);
			} catch (err) {
				log(
					`${what} failed: ${err instanceof Error ? err.message : String(err)}`,
				);
			}
		};
	return {
		async request<N extends OperationName>(
			name: N,
			input: InputOf<N>,
		): Promise<OutputOf<N>> {
			await ready;
			if (latencyMs > 0) await new Promise((r) => setTimeout(r, latencyMs));
			const result = await registry.request(name, input);
			if (!result.ok) throw new StudioFailure(result.error);
			return result.value as OutputOf<N>;
		},

		subscribe<N extends StreamName>(
			name: N,
			input: StreamInputOf<N>,
			onEvent: (event: StreamEventOf<N>) => void,
			onError?: (error: StudioError) => void,
		): () => void {
			const deliver = guarded(`${name}: a subscriber`, onEvent);
			const logError = guarded(`${name}: the error handler`, onStreamError);
			const tell = guarded(
				`${name}: the subscriber's error handler`,
				(error: StudioError) => onError?.(error),
			);
			const report = (error: StudioError): void => {
				logError(name, error);
				tell(error);
			};
			const result = registry.subscribe(name, input, (message) => {
				if (message.ok) deliver(message.event as StreamEventOf<N>);
				else report(message.error);
			});
			if (!result.ok) {
				report(result.error);
				return () => {};
			}
			return result.value;
		},
	};
}
