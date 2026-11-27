// Storybook stories for the below-floor banner (the Status feature's `shellBanner` slot; P2 design gate row (b);
// P2-plan Task 15), on the mock: the older-minor fixture (locked to OAK 0.9.3) opened through the real
// `project.open` job. One story per state: below the floor with the upgrade command to copy and the release notes;
// known only by a constraint below the floor (worded "asks for", never "uses OAK >=0.9"); no dependency line to build
// a command from; gone once the version re-resolves above the floor; and none for a newer project. The banner placed
// full width under the top bar, at 1440, 1100 and 1000 px, is in app/shell/Shell.stories.tsx. Type-free CSF, as the
// renderer does not depend on Storybook.
import type { KernelReading } from "@ak-studio/contract";
import {
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import { MockApp } from "../../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../../test/stories";
import { newerProbe, statusScript } from "../testing/scripts";
import { BelowFloorBanner } from "./BelowFloorBanner";

type Loaded = { loaded: { clock: FakeClock } };

const OLDER = "/projects/older-minor";

/** The backend of the story on screen (set as its MockApp is made), for a play that changes the project's files. */
let current: MockBackend | undefined;

function story(
	options: Omit<MockTransportOptions, "clock"> = {},
	ready?: (backend: MockBackend) => void,
) {
	return {
		loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
		render: (_args: unknown, { loaded }: Loaded) => (
			<MockApp
				options={{ project: "older-minor", clock: loaded.clock, ...options }}
				onReady={(backend) => {
					current = backend;
					ready?.(backend);
				}}
			>
				<BelowFloorBanner />
				<p className="px-4 pt-3 text-ui text-text-muted">
					The selected tab's content.
				</p>
			</MockApp>
		),
	};
}

const banner = () =>
	document.querySelector<HTMLElement>("[data-slot=below-floor-banner]");
const bannerText = () => banner()?.textContent ?? "";

const check = (ok: boolean, what: string) => {
	if (!ok) throw new Error(what);
};

/** Waits until the banner is there and reads `text`. */
const shows = (text: string) => waitUntil(() => bannerText().includes(text));

/** Tells the mock older-minor's files changed, as the watch would. */
function rewrite(backend: MockBackend, pyproject: string, lock?: string) {
	const fs = backend.projectFs(OLDER);
	fs.setFile("pyproject.toml", pyproject);
	if (lock !== undefined) fs.setFile("uv.lock", lock);
	backend.watcher.change(OLDER, ["pyproject.toml", "uv.lock"]);
}

/** A reading below the floor with no dependency line to build a command from. */
const NO_LINE: KernelReading = {
	version: {
		state: "resolved",
		version: "0.9.3",
		source: "lock",
		installed: false,
		support: "belowFloor",
		gateVersion: "0.9.3",
	},
	pythonEnvironment: "none",
	frameworks: [],
	extras: [],
	knownUpTo: "0.10.2",
	floor: "0.10.0",
};

export default {
	title: "Connected patterns/Below-floor banner",
	component: BelowFloorBanner,
};

/** Below the floor: why it opens read-only, the upgrade command at the floor to copy, the release notes; no dismiss. */
export const BelowFloor = {
	...story(),
	play: async ({ canvas }: StoryPlay) => {
		await shows(
			"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		check(
			bannerText().includes("To change it here, upgrade OAK in this project:"),
			"no upgrade line",
		);
		const code = await canvas.findByText('uv add "agentkernel[openai]>=0.10"');
		check(
			code.closest(".mono-literal") !== null,
			"the command is not mono-literal",
		);
		await canvas.findByRole("button", { name: "Copy code" });
		await canvas.findByRole("button", { name: "Release notes" });
		check(
			banner()
				?.querySelector("[data-slot=inline-banner]")
				?.getAttribute("data-tone") === "warning",
			"not the warning tone",
		);
		check(
			[...(banner()?.querySelectorAll("button") ?? [])].every(
				(button) => !/Dismiss|Close/.test(button.textContent ?? ""),
			),
			"the banner can be dismissed",
		);
	},
};

/** Known only by a constraint below the floor (">=0.9"): "asks for", never "uses OAK >=0.9". */
export const BelowFloorConstraint = {
	...story({}, (backend) => {
		void backend.ready.then(() =>
			rewrite(
				backend,
				'[project]\nname = "older-minor"\ndependencies = ["agentkernel[openai]>=0.9"]\n',
				"",
			),
		);
	}),
	play: async () => {
		await shows(
			"This project asks for OAK >=0.9 and it is not installed yet. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		check(!bannerText().includes("uses OAK"), "worded as a version it uses");
	},
};

/** Below the floor with no dependency line to build a command from: what to do, with no command. */
export const BelowFloorNoCommand = {
	...story({ handlers: { "kernel.version": () => NO_LINE } }),
	play: async () => {
		await shows(
			"To change it here, upgrade OAK in this project to 0.10 or later.",
		);
		check(
			banner()?.querySelector("[data-slot=code-block]") === null,
			"a command with no dependency line",
		);
	},
};

/** The version re-resolves above the floor (pyproject.toml and uv.lock changed): the banner goes. */
export const GoesAboveFloor = {
	...story(),
	play: async () => {
		await shows("so it opens read-only");
		rewrite(
			current as MockBackend,
			'[project]\nname = "older-minor"\ndependencies = ["agentkernel[openai]>=0.10.2"]\n',
			'version = 1\n[[package]]\nname = "agentkernel"\nversion = "0.10.2"\n',
		);
		await waitUntil(() => banner() === null);
	},
};

/** Newer than the Studio knows: no banner (the version item says it), and no toast. */
export const NoneWhenNewer = {
	...story({
		project: "support-triage",
		launcherScript: statusScript({ probe: newerProbe }),
	}),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("The selected tab's content.");
		// The version has arrived (newer), and nothing was drawn for it.
		const backend = current as MockBackend;
		const answer = await backend.transport.request("project.current", {});
		const projectId =
			(answer as { project?: { id: string } }).project?.id ?? "";
		const reading = (await backend.transport.request("kernel.version", {
			projectId,
		})) as KernelReading;
		check(
			reading.version.state === "resolved" &&
				reading.version.support === "newer",
			"the version is not newer",
		);
		await new Promise((resolve) => requestAnimationFrame(resolve));
		check(banner() === null, "a banner for a newer project");
	},
};
