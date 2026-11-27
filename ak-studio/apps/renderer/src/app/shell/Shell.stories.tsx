// Storybook stories for the app's shell on the mock backend (MockApp: its router, query client and the mock's
// services): the default shell with nothing open (tabs from the feature manifests, the bottom panel, the status
// bar with the mock's version), and the bridge-error banner when `app.info` fails, as Shell.test.tsx checks it.
// The screen under each tab is not shown: MockApp's router has only "/", so the shell's outlet is empty. The status
// bar and the banner are the Status feature's slots (P2 Task 15): `BelowFloorAt1440`, `At1100` and `At1000` open the
// older-minor fixture (OAK 0.9.3), so the below-floor warning shows full width under the top bar, above the tab's
// content, and the bar reads "OAK 0.9.3 · read-only", at the three widths the gate checks.
import { StudioFailure, studioError } from "@ak-studio/contract";
import {
	FakeClock,
	type MockTransportOptions,
} from "../../shared/bridge/mockTransport";
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay } from "../../test/stories";
import { Shell } from "./Shell";
import { shellStrings } from "./strings";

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

function story(options: Omit<MockTransportOptions, "clock"> = {}) {
	return {
		parameters: { fullBleed: true },
		render: () => (
			<MockApp options={{ ...options, clock: new FakeClock(STORY_START) }}>
				<Shell />
			</MockApp>
		),
	};
}

export default {
	title: "App shell/Shell",
	component: Shell,
};

/** Nothing open yet: the tabs, the bottom panel and the status bar with the app's version. */
export const Default = {
	...story(),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("0.0.0-mock");
	},
};

/** The bridge did not answer `app.info`: the danger banner with its message and what to do. */
export const BridgeError = {
	...story({
		handlers: {
			"app.info": () => {
				throw new StudioFailure(
					studioError("app.unavailable", "The bridge did not answer"),
				);
			},
		},
	}),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("The bridge did not answer");
		await canvas.findByText(shellStrings.bridgeError);
	},
};

const check = (ok: boolean, what: string) => {
	if (!ok) throw new Error(what);
};

/** Below the floor at a width: the warning full width under the top bar, outside the tab panel; the bar read-only. */
const belowFloorAt = (viewport: keyof typeof VIEWPORTS) => ({
	...story({ project: "older-minor" }),
	parameters: { fullBleed: true, viewport: { options: VIEWPORTS } },
	globals: { viewport: { value: viewport, isRotated: false } },
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText(
			"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		await canvas.findByRole("button", { name: "OAK 0.9.3 · read-only" });
		const slot = document.querySelector(
			"[data-slot=desktop-shell-banner]",
		) as HTMLElement;
		const shell = document.querySelector(
			"[data-slot=desktop-shell]",
		) as HTMLElement;
		check(slot.closest("[role=tabpanel]") === null, "inside the tab panel");
		check(
			slot.getBoundingClientRect().width ===
				shell.getBoundingClientRect().width,
			"not full width",
		);
		const top = document.querySelector("header") as HTMLElement;
		check(
			slot.getBoundingClientRect().top >= top.getBoundingClientRect().bottom,
			"not under the top bar",
		);
		check(
			document.documentElement.scrollWidth <= window.innerWidth,
			"the page scrolls sideways",
		);
	},
});

/** Below the floor at 1440 px. */
export const BelowFloorAt1440 = belowFloorAt("studio1440");
/** Below the floor at 1100 px. */
export const BelowFloorAt1100 = belowFloorAt("studio1100");
/** Below the floor at 1000 px, the window's minimum. */
export const BelowFloorAt1000 = belowFloorAt("studio1000");
