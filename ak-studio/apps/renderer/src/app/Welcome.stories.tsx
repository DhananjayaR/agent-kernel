// Storybook stories for the Welcome screen (P2 design gate row (a); P2-plan Task 13), one per approved state, as the
// app shows it: in the bare layout (its top bar with the settings control, and the Commands dialog that "Show
// commands" opens), on the mock with no project open. They live in app/, not beside WelcomeScreen, because only app/
// may compose the layout with a feature's screen; tools/story-requirements.json lists WelcomeScreen and its parts as
// covered here. Each story scripts the mock: the recent list (`recentProjects`), this computer's programs (the mock's
// launcher script, replaced per story), and what the folder dialog answers. A FakeClock from a loader freezes every
// time shown. The returning state is drawn at 1440, 1100 and 1000 px (the gate's widths and the window's minimum).
import { WelcomeScreen } from "../features/welcome/screens/WelcomeScreen";
import { defaultMockLauncherScript } from "../shared/bridge/mockToolchain";
import {
	FakeClock,
	MOCK_PROJECT_ROOT,
	type MockBackend,
	type MockTransportOptions,
} from "../shared/bridge/mockTransport";
import { MockApp } from "../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../test/stories";
import { BareLayout } from "./Root";

type RecentEntry = NonNullable<MockTransportOptions["recentProjects"]>[number];
type LaunchScript = NonNullable<MockTransportOptions["launcherScript"]>;
type LaunchRequest = Parameters<LaunchScript>[0];
type FakeLaunchScript = Awaited<ReturnType<LaunchScript>>;
type Loaded = { loaded: { clock: FakeClock } };
type Play = StoryPlay & Loaded;

const DAY = 86_400_000;

/** The gate's widths and the window's minimum (as packages/ui's shell stories name them). */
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
		parameters: { fullBleed: true, viewport: { options: VIEWPORTS } },
		globals: { viewport: { value: viewport, isRotated: false } },
	};
}

const TRIAGE: RecentEntry = {
	root: MOCK_PROJECT_ROOT,
	name: "support-triage",
	lastOpenedAt: STORY_START - 2 * 3_600_000,
	version: "0.10.2",
	frameworks: ["openai", "langgraph", "adk"],
};
// Under the mock's home folder (/home/studio): its row reads "~/code/research-crew".
const RESEARCH: RecentEntry = {
	root: "/home/studio/code/research-crew",
	name: "research-crew",
	lastOpenedAt: STORY_START - 3 * DAY,
	version: "0.9.3",
	versionNote: "readOnly",
	frameworks: ["crewai"],
};

/** The default machine with some programs changed (missing, another version, or still running). */
function machine(
	change: Record<string, FakeLaunchScript>,
): (request: LaunchRequest) => FakeLaunchScript | Promise<FakeLaunchScript> {
	return (request) =>
		change[[request.executable, ...request.args].join(" ")] ??
		change[request.executable] ??
		defaultMockLauncherScript(request);
}

/** A program that runs until it is stopped (its time limit waits on the frozen clock): the job stays running. */
const RUNS_ON: FakeLaunchScript = { hang: true };

interface WelcomeStory extends Omit<MockTransportOptions, "clock"> {
	/** What the folder dialog answers. */
	folder?: string;
	/** Scripts the mock's folders. */
	prepare?: (backend: MockBackend) => void;
}

/** The mock of the story on screen (a play function reads its jobs). */
let backendShown: MockBackend | undefined;

function story({ folder, prepare, ...options }: WelcomeStory = {}) {
	return {
		...atViewport("studio1440"),
		loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
		render: (_args: unknown, { loaded }: Loaded) => (
			<MockApp
				options={{
					project: null,
					clock: loaded.clock,
					...options,
					handlers: {
						...options.handlers,
						"project.chooseFolder": () => ({
							path: folder ?? MOCK_PROJECT_ROOT,
						}),
					},
				}}
				onReady={(backend) => {
					backendShown = backend;
					prepare?.(backend);
				}}
			>
				<BareLayout error={null}>
					<WelcomeScreen />
				</BareLayout>
			</MockApp>
		),
	};
}

/** Every button, link and option under `root` whose name (its label or its words) is `name`. */
function named(root: ParentNode, name: string): HTMLElement | undefined {
	return [
		...root.querySelectorAll<HTMLElement>(
			"button, [role=link], [role=option], a",
		),
	].find(
		(el) =>
			el.getAttribute("aria-label") === name || el.textContent?.trim() === name,
	);
}

/** Waits until `name` is on the page (a modal is in a portal, outside the canvas) and answers it. */
async function find(name: string): Promise<HTMLElement> {
	await waitUntil(() => named(document.body, name) !== undefined);
	return named(document.body, name) as HTMLElement;
}

/** Waits until the page shows `text`. */
async function shows(text: string): Promise<void> {
	await waitUntil(() => Boolean(document.body.textContent?.includes(text)));
}

/** Waits until the toolchain check has ended, and the rows show it. */
async function checked(): Promise<void> {
	await waitUntil(
		() =>
			document.querySelectorAll(
				'[data-slot=toolchain-row]:not([data-state="checking"])',
			).length === 9,
	);
}

export default {
	title: "Screens/Welcome",
	component: WelcomeScreen,
};

/** A returning person: two recent projects with their versions, every tool found. */
export const Returning = {
	...story({ recentProjects: [TRIAGE, RESEARCH] }),
	play: async ({ canvas }: Play) => {
		await canvas.findByRole("button", { name: "Open support-triage" });
		await checked();
		await shows("OAK 0.9.3 · read-only");
	},
};

/** The returning person at 1100 px, the gate's width: two columns, nothing scrolls sideways. */
export const Returning1100 = {
	...Returning,
	...atViewport("studio1100"),
};

/** At 1000 px, the window's minimum. */
export const Returning1000 = {
	...Returning,
	...atViewport("studio1000"),
};

/** First launch: no recent projects (what the list is for), "Open folder" primary, the two entry points not yet. */
export const FirstLaunch = {
	...story(),
	play: async ({ canvas }: Play) => {
		await canvas.findByText("No projects yet");
		await checked();
	},
};

/** First launch with uv missing: the banner names only uv, with its link; Terraform is not installed, no red. */
export const FirstLaunchToolMissing = {
	...story({
		launcherScript: machine({
			uv: { notFound: true },
			terraform: { notFound: true },
		}),
	}),
	play: async ({ canvas }: Play) => {
		await canvas.findByText("Install uv to create or run a project.");
		await canvas.findByText("New project needs uv.");
		await checked();
	},
};

/** A returning person whose Python is the wrong version: the banner and New project's reason name Python. */
export const PythonWrongVersion = {
	...story({
		recentProjects: [TRIAGE],
		launcherScript: machine({
			"python3.12 --version": { output: [["stdout", "Python 3.11.9\n"]] },
		}),
	}),
	play: async ({ canvas }: Play) => {
		await canvas.findByText(
			"Install Python 3.12 or 3.13 to create or run a project.",
		);
		await checked();
	},
};

/** The first check running: every tool reads "Checking", and the check's job shows in the card with Stop. */
export const ToolchainSectionChecking = {
	...story({
		recentProjects: [TRIAGE],
		launcherScript: machine({ gcloud: RUNS_ON }),
	}),
	play: async ({ canvas }: Play) => {
		await canvas.findByRole("region", { name: "Check the toolchain" });
		// Every tool but the Google Cloud CLI has answered.
		await shows("Step 8 of 9");
	},
};

/** A recent folder that is gone: its row keeps its place, "Folder not found" and "Remove from list". */
export const RecentListFolderMissing = {
	...story({
		recentProjects: [TRIAGE, RESEARCH],
		prepare: (backend) => backend.projectFs(RESEARCH.root).setMissing(),
	}),
	play: async ({ canvas }: Play) => {
		await canvas.findByText("Folder not found");
		await checked();
	},
};

/** The recent rows' version forms: supported, read-only, newer, not installed (the constraint), none on record. */
export const RecentListVersions = {
	...story({
		recentProjects: [
			TRIAGE,
			RESEARCH,
			{
				root: "/projects/next-gen",
				name: "next-gen",
				lastOpenedAt: STORY_START - DAY,
				version: "0.12.0",
				versionNote: "newer",
				frameworks: ["claude"],
			},
			{
				root: "/projects/fresh-start",
				name: "fresh-start",
				lastOpenedAt: STORY_START - 20 * DAY,
				version: "0.10.0",
				versionNote: "notInstalled",
				constraint: ">=0.10",
				frameworks: [],
			},
			{
				root: "/projects/notes-bot",
				name: "notes-bot",
				lastOpenedAt: STORY_START - 90 * DAY,
				frameworks: [],
			},
		],
	}),
	play: async () => {
		await shows("OAK 0.12.0 · newer");
		await shows("OAK >=0.10 · not installed");
		await checked();
	},
};

/** Opening support-triage from its row: after a second, the job inline under the actions, Stop and Show commands. */
export const Opening = {
	...story({
		recentProjects: [TRIAGE, RESEARCH],
		launcherScript: machine({
			[`${MOCK_PROJECT_ROOT}/.venv/bin/python`]: RUNS_ON,
		}),
	}),
	play: async ({ canvas, userEvent, loaded }: Play) => {
		await checked();
		await userEvent.click(
			await canvas.findByRole("button", { name: "Open support-triage" }),
		);
		// The job runs its second step (the version probe, which runs on), not shown yet: then a second passes.
		await waitUntil(() =>
			Boolean(
				backendShown?.jobs
					.list()
					.some(
						(job) => job.kind === "project.open" && job.progress?.step === 2,
					),
			),
		);
		await loaded.clock.advance(1000);
		const job = await canvas.findByRole("region", {
			name: "Opening support-triage",
		});
		await waitUntil(() => named(job, "Show commands") !== undefined);
	},
};

/** The folder holds something else: "No OAK project in photos", as brief 02 draws it. */
export const NotAProjectModal = {
	...story({
		folder: "/projects/photos",
		prepare: (backend) =>
			backend.projectFs("/projects/photos").setFile("cat.jpg", "x"),
	}),
	play: async ({ userEvent }: Play) => {
		await checked();
		await userEvent.click(await find("Open folder"));
		await shows("No OAK project in photos");
		await find("Choose another folder");
	},
};

/** A Python project without OAK: Cancel, Create a project here (not yet) and Choose another folder. */
export const NotAProjectModalPython = {
	...story({
		folder: "/projects/scripts",
		prepare: (backend) =>
			backend.projectFs("/projects/scripts").setFile("main.py", "print(1)\n"),
	}),
	play: async ({ userEvent }: Play) => {
		await checked();
		await userEvent.click(await find("Open folder"));
		await shows("scripts is a Python project without OAK");
		await find("Choose another folder");
	},
};

/** An empty folder: the same three actions. */
export const NotAProjectModalEmpty = {
	...story({ folder: "/projects/notes" }),
	play: async ({ userEvent }: Play) => {
		await checked();
		await userEvent.click(await find("Open folder"));
		await shows("notes is empty");
		await find("Create a project here");
	},
};

/** A folder the app may not read: the danger icon, Cancel, Try again and Choose another folder (primary). */
export const NotAProjectModalUnreadable = {
	...story({
		folder: "/projects/locked",
		prepare: (backend) =>
			backend.projectFs("/projects/locked").setUnreadable(""),
	}),
	play: async ({ userEvent }: Play) => {
		await checked();
		await userEvent.click(await find("Open folder"));
		await shows("The app cannot read locked");
		await find("Try again");
	},
};

/** The Commands dialog on the check: Show commands on the card, filtered to the job, the running gcloud selected. */
export const CommandsDialog = {
	...story({
		recentProjects: [TRIAGE],
		launcherScript: machine({ gcloud: RUNS_ON }),
	}),
	play: async ({ canvas, userEvent }: Play) => {
		const card = (
			await canvas.findByRole("region", {
				name: "Check the toolchain",
			})
		).closest("[data-slot=toolchain-card]") as HTMLElement;
		// The card header's "Show commands" comes first in the card.
		await waitUntil(() => named(card, "Show commands") !== undefined);
		await userEvent.click(named(card, "Show commands") as HTMLElement);
		await shows("Job: Check the toolchain");
		await waitUntil(() =>
			[...document.querySelectorAll("[role=option]")].some((el) =>
				el.textContent?.includes("gcloud --version"),
			),
		);
		const gcloud = [
			...document.querySelectorAll<HTMLElement>("[role=option]"),
		].find((el) => el.textContent?.includes("gcloud --version")) as HTMLElement;
		await userEvent.click(gcloud);
		await find("Stop");
	},
};

/** The settings control in the bare layout's top bar opens the settings dialog over Welcome. */
export const Settings = {
	...story({ recentProjects: [TRIAGE] }),
	play: async ({ userEvent }: Play) => {
		await checked();
		await userEvent.click(await find("Settings"));
		await waitUntil(() =>
			Boolean(document.querySelector('[role=dialog] [role="radiogroup"]')),
		);
	},
};

/** The missing-tool banner and its link at 1000 px, the window's minimum. */
export const FirstLaunchToolMissing1000 = {
	...FirstLaunchToolMissing,
	...atViewport("studio1000"),
};

/** "Folder not found" and "Remove from list" in the row at 1000 px, the window's minimum. */
export const RecentListFolderMissing1000 = {
	...RecentListFolderMissing,
	...atViewport("studio1000"),
};

/** The five version forms at 1000 px, the window's minimum. */
export const RecentListVersions1000 = {
	...RecentListVersions,
	...atViewport("studio1000"),
};

/** The opening job at 1000 px, the window's minimum. */
export const Opening1000 = {
	...Opening,
	...atViewport("studio1000"),
};

/** The Commands dialog (1080 px, narrowed to the window less its margin) at 1000 px, the window's minimum. */
export const CommandsDialog1000 = {
	...CommandsDialog,
	...atViewport("studio1000"),
};
