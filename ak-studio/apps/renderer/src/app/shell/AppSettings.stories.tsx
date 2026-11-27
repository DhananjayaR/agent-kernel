// Storybook stories for the app's settings control (the shell's and the bare layout's top bar; P2 Task 13), on the
// mock: the control, and its dialog open with the stored theme. Welcome's whole top bar is in app/Welcome.stories.tsx.
import { FakeClock } from "../../shared/bridge/mockTransport";
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../test/stories";
import { AppSettings } from "./AppSettings";

const render = () => (
	<MockApp options={{ project: null, clock: new FakeClock(STORY_START) }}>
		<AppSettings theme="system" />
	</MockApp>
);

export default {
	title: "App shell/App settings",
	component: AppSettings,
};

/** The control, as the top bar holds it. */
export const Default = {
	render,
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByRole("button", { name: "Settings" });
	},
};

/** Pressed: the settings dialog (P1a: the theme), over the page. */
export const Open = {
	render,
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await userEvent.click(
			await canvas.findByRole("button", { name: "Settings" }),
		);
		await waitUntil(() =>
			Boolean(document.querySelector('[role=dialog] [role="radiogroup"]')),
		);
	},
};
