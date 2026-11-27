// Storybook stories for the connected status bar (the Status feature's `statusBar` slot; P2 design gate row (b);
// P2-plan Task 15), on the mock: the fixture projects opened through the real `project.open` job, a probe scripted to
// answer a newer OAK or nothing usable, a pyproject.toml made unreadable with the watch told, a resolve held open, and
// a failed `kernel.resolve` announced. One story per state of the version item (each with its popover open where it
// has one: supported, not installed, below the floor, newer, unknown, unknown after a failed resolve; resolving has
// none), of the Python item (ready, none, cannot be read) and of the file sync item (in sync, reading, cannot be
// read); the branch of a repository; and the drop order at 1440, 1100 and 1000 px on the widest bar P2 draws (a newer
// version and a long branch). The bar sits at the foot of the page, as in the shell, so the popover opens
// above it. The full shell with the below-floor banner is in app/shell/Shell.stories.tsx. Type-free CSF, as the
// renderer does not depend on Storybook.
import type { Job } from "@ak-studio/contract";
import {
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import { MockApp } from "../../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../../test/stories";
import {
	GIT_HEAD,
	garbledProbe,
	hangingProbe,
	installedProbe,
	newerProbe,
	PROJECT_ROOT,
	statusScript,
} from "../testing/scripts";
import { StatusBarSlot } from "./StatusBarSlot";

type Loaded = { loaded: { clock: FakeClock } };

const VIEWPORTS = {
	studio1440: {
		name: "1440 px",
		styles: { width: "1440px", height: "900px" },
		type: "desktop",
	},
	studio1100: {
		name: "1100 px",
		styles: { width: "1100px", height: "720px" },
		type: "desktop",
	},
	studio1000: {
		name: "1000 px (the window's minimum)",
		styles: { width: "1000px", height: "600px" },
		type: "desktop",
	},
} as const;

function atViewport(viewport: keyof typeof VIEWPORTS) {
	return {
		globals: { viewport: { value: viewport, isRotated: false } },
		parameters: { fullBleed: true, viewport: { options: VIEWPORTS } },
	};
}

type StoryOptions = Omit<MockTransportOptions, "clock">;

/**
 * The bar at the foot of a page-high frame, on the mock; `ready` scripts the backend once it is made. `options` may
 * be a function, called once per render, for a script that keeps state (a count of probes).
 */
function story(
	options: StoryOptions | (() => StoryOptions) = {},
	ready?: (backend: MockBackend) => void,
) {
	return {
		parameters: { fullBleed: true },
		loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
		render: (_args: unknown, { loaded }: Loaded) => (
			<MockApp
				options={{
					clock: loaded.clock,
					...(typeof options === "function" ? options() : options),
				}}
				onReady={(backend) => ready?.(backend)}
			>
				<div className="flex h-dvh flex-col justify-end">
					<StatusBarSlot />
				</div>
			</MockApp>
		),
	};
}

const bar = () => document.querySelector<HTMLElement>("[data-slot=status-bar]");
const barText = () => bar()?.textContent ?? "";
const versionItem = () =>
	document.querySelector<HTMLElement>("[data-slot=version-item]");
const popover = () =>
	document.querySelector<HTMLElement>("[data-slot=version-popover]");

const check = (ok: boolean, what: string) => {
	if (!ok) throw new Error(what);
};

/** Waits for the bar to read `text`. */
const shows = (text: string) => waitUntil(() => barText().includes(text));

/** Waits for the version item to read `name`, opens its popover, and answers the popover's text. */
async function openVersion(
	{ userEvent }: Pick<StoryPlay, "userEvent">,
	name: string,
): Promise<string> {
	await waitUntil(() => versionItem()?.textContent === name);
	await userEvent.click(versionItem() as HTMLElement);
	await waitUntil(() => popover() !== null);
	return popover()?.textContent ?? "";
}

/** Announces a change to the fixture project's pyproject.toml, as the watch would. */
const changed = (backend: MockBackend, root = PROJECT_ROOT) =>
	backend.watcher.change(root, ["pyproject.toml"]);

export default {
	title: "Connected patterns/Status bar",
	component: StatusBarSlot,
};

/** Supported: "OAK 0.10.2", Python ready, files in sync; the popover says where the version came from. */
export const Supported = {
	...story(),
	play: async ({ userEvent }: StoryPlay) => {
		const text = await openVersion({ userEvent }, "OAK 0.10.2");
		check(text.includes("Installed in .venv"), "no source");
		check(text.includes("3.12.8 (.venv)"), "no Python");
		check(text.includes("OpenAI Agents SDK"), "no frameworks");
		check(text.includes("langgraph"), "no extras");
		check(
			popover()?.querySelector("[data-slot=code-block]") === null,
			"a supported project has a command",
		);
		check(barText().includes("Python environment ready"), "Python not ready");
		check(barText().includes("Files in sync"), "not in sync");
		check(barText().includes("Claude Agent not set up"), "no coding agent");
		check(
			bar()?.querySelector("[data-slot=git-branch]") === null,
			"a branch outside a repository",
		);
	},
};

/** A repository: its branch after the path, read by the git the toolchain check found. */
export const WithBranch = {
	...story({ launcherScript: statusScript() }, (backend) => {
		backend.projectFs(PROJECT_ROOT).setFile(".git/HEAD", GIT_HEAD);
		void backend.transport.request("toolchain.detect", {});
	}),
	play: async () => {
		await waitUntil(
			() =>
				bar()
					?.querySelector("[data-slot=git-branch]")
					?.textContent?.includes("main") === true,
		);
	},
};

/** Not installed: a constraint only ("OAK >=0.10 · not installed"), no Python environment, no command. */
export const NotInstalled = {
	...story({ project: "no-environment" }),
	play: async ({ userEvent }: StoryPlay) => {
		const text = await openVersion({ userEvent }, "OAK >=0.10 · not installed");
		check(
			text.includes(
				"This project asks for OAK >=0.10, which is not installed in its Python environment yet.",
			),
			"no reason",
		);
		check(text.includes("From pyproject.toml, not installed yet"), "no source");
		check(barText().includes("No Python environment"), "Python shown ready");
	},
};

/** Below the floor: "OAK 0.9.3 · read-only"; the popover's upgrade command at the floor and the release notes. */
export const BelowFloor = {
	...story({ project: "older-minor" }),
	play: async ({ userEvent }: StoryPlay) => {
		const text = await openVersion({ userEvent }, "OAK 0.9.3 · read-only");
		check(
			text.includes(
				"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
			),
			"no reason",
		);
		check(text.includes('uv add "agentkernel[openai]>=0.10"'), "no command");
		check(text.includes("Release notes"), "no release notes");
		const code = popover()?.querySelector("code");
		check(
			code?.classList.contains("mono-literal") === true,
			"the command is not mono-literal",
		);
	},
};

/** Newer than this Studio knows: the item and its popover only, no command. */
export const Newer = {
	...story({ launcherScript: statusScript({ probe: newerProbe }) }),
	play: async ({ userEvent }: StoryPlay) => {
		const text = await openVersion(
			{ userEvent },
			"OAK 0.12.0 · Studio update available",
		);
		check(
			text.includes("This Studio knows OAK up to 0.10.2."),
			"no newer reason",
		);
		check(
			popover()?.querySelector("[data-slot=code-block]") === null,
			"a newer project has a command",
		);
	},
};

/** Unknown: pyproject.toml cannot be read; the popover gives the reason, and the file sync item names the file. */
export const Unknown = {
	...story({}, (backend) => {
		void backend.ready.then(() => {
			backend.projectFs(PROJECT_ROOT).setUnreadable("pyproject.toml");
			changed(backend);
		});
	}),
	play: async ({ userEvent }: StoryPlay) => {
		await shows("pyproject.toml cannot be read");
		const text = await openVersion({ userEvent }, "OAK version unknown");
		check(text.includes("pyproject.toml cannot be read"), "no reason");
		check(
			text.includes("Fix pyproject.toml, or save it again"),
			"the next step does not follow the cause",
		);
	},
};

/** A `kernel.resolve` that failed: unknown, with the failure's reason (a failed background resolve shows here only). */
export const UnknownAfterFailedResolve = {
	...story({}, (backend) => {
		void backend.ready.then(async () => {
			const answer = await backend.transport.request("project.current", {});
			const projectId = (answer as { project?: { id: string } }).project?.id;
			const failed = {
				id: "story-failed-resolve",
				kind: "kernel.resolve",
				title: "Find the OAK version",
				state: "failed",
				commandIds: [],
				cancellable: true,
				survivesQuit: false,
				projectId,
				error: {
					code: "internal.unexpected",
					message: "The project's interpreter stopped the version check.",
				},
				seq: 1,
			} as unknown as Job;
			backend.events.emit({ type: "job.updated", job: failed });
		});
	}),
	play: async ({ userEvent }: StoryPlay) => {
		const text = await openVersion({ userEvent }, "OAK version unknown");
		check(
			text.includes("The project's interpreter stopped the version check."),
			"no reason",
		);
		check(
			text.includes("Show the commands"),
			"no next step for a failed check",
		);
	},
};

/** Resolving: before the version's first answer, a spinner and its words, not pressable; no Python item yet. */
export const Resolving = {
	...story({
		handlers: {
			"kernel.version": () => ({
				version: { state: "resolving" },
				pythonEnvironment: "none",
				frameworks: [],
				extras: [],
				knownUpTo: "0.10.2",
				floor: "0.10.0",
			}),
		},
	}),
	play: async () => {
		await shows("Reading the OAK version");
		check(versionItem()?.tagName === "SPAN", "the resolving item is pressable");
		check(!barText().includes("Python environment"), "a Python state shown");
	},
};

/** The interpreter gives no usable answer: "Python environment cannot be read"; the version from uv.lock. */
export const PythonCannotBeRead = {
	...story({ launcherScript: statusScript({ probe: garbledProbe }) }),
	play: async () => {
		await shows("Python environment cannot be read");
		await shows("OAK 0.10.2 · not installed");
	},
};

/** A resolve the app started is running: "Reading changes" beside the steady installed version, until it ends. */
export const ReadingChanges = {
	...story(
		() => {
			// The open's probe answers; the next one (the resolve below) never does.
			let probes = 0;
			return {
				launcherScript: statusScript({
					probe: () => {
						probes += 1;
						return probes > 1 ? hangingProbe() : installedProbe();
					},
				}),
			};
		},
		(backend) => {
			void backend.ready.then(async () => {
				const answer = await backend.transport.request("project.current", {});
				const projectId = (answer as { project?: { id: string } }).project?.id;
				if (projectId)
					await backend.transport.request("kernel.resolve", { projectId });
			});
		},
	),
	play: async () => {
		await shows("Reading changes");
		// A re-resolve publishes no fast answer: the installed version stands while it reads.
		check(versionItem()?.textContent === "OAK 0.10.2", "the version flipped");
	},
};

/** The widest bar P2 draws: a newer version ("Studio update available") and a long branch. */
const WIDEST: Parameters<typeof story> = [
	{
		launcherScript: statusScript({
			branch: "feature/escalation-routing",
			probe: newerProbe,
		}),
	},
	(backend) => {
		backend.projectFs(PROJECT_ROOT).setFile(".git/HEAD", GIT_HEAD);
		void backend.transport.request("toolchain.detect", {});
	},
];

/** At a width: the bar holds one row, nothing past its edge, the version item whole; `drop` is StatusBar's `data-drop` reached (null: none). */
const atWidth = (viewport: keyof typeof VIEWPORTS, drop: string | null) => ({
	...story(...WIDEST),
	...atViewport(viewport),
	play: async () => {
		await waitUntil(
			() =>
				bar()?.querySelector("[data-slot=git-branch]") !== null &&
				versionItem()?.textContent === "OAK 0.12.0 · Studio update available",
		);
		await document.fonts.ready;
		// The bar settles in one pass (StatusBar's measure): give it a few frames, then read how far it dropped.
		for (let i = 0; i < 10; i++)
			await new Promise((resolve) => requestAnimationFrame(resolve));
		check(
			bar()?.getAttribute("data-drop") === drop,
			`dropped to ${bar()?.getAttribute("data-drop")}, not ${drop}`,
		);
		const el = bar() as HTMLElement;
		check(
			el.getBoundingClientRect().height === 32,
			`the bar is ${el.getBoundingClientRect().height} px high`,
		);
		const end = el.querySelector("[data-slot=status-bar-end]") as HTMLElement;
		check(end.scrollWidth <= end.clientWidth + 0.5, "the end overflows");
		const item = versionItem() as HTMLElement;
		check(
			item.getBoundingClientRect().right <= el.getBoundingClientRect().right,
			"the version item is cut",
		);
		check(
			document.documentElement.scrollWidth <= window.innerWidth,
			"the page scrolls sideways",
		);
	},
});

/** 1440 px: every item in full, the Studio's version included. */
export const At1440 = atWidth("studio1440", null);
/** 1100 px: still every item; the folder's path has shrunk first (step 1 of the drop order), cut in the middle. */
export const At1100 = atWidth("studio1100", null);
/** 1000 px, the window's minimum: the Studio's version hidden too (About has it); the version item stays whole. */
export const At1000 = atWidth("studio1000", "1");
