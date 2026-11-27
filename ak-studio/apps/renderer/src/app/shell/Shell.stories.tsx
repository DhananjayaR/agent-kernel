// Storybook stories for the app's shell on the mock backend (MockApp: its router, query client and the mock's
// services): the default shell with nothing open (tabs from the feature manifests, the bottom panel, the status
// bar with the mock's version), and the bridge-error banner when `app.info` fails, as Shell.test.tsx checks it.
// The screen under each tab is not shown: MockApp's router has only "/", so the shell's outlet is empty.
import { StudioFailure, studioError } from "@ak-studio/contract";
import {
	FakeClock,
	type MockTransportOptions,
} from "../../shared/bridge/mockTransport";
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay } from "../../test/stories";
import { Shell } from "./Shell";
import { shellStrings } from "./strings";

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
