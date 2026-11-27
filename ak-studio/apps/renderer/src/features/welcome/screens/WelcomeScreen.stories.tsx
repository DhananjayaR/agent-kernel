// Storybook stories for the Welcome screen (indexed from the renderer, P1b-plan ruling 16), one per state, on the
// mock with no project open. Type-free CSF, as the renderer does not depend on Storybook. Until Task 13 the screen is
// plain: its title and "Open folder".
import { FakeClock } from "../../../shared/bridge/mockTransport";
import { MockApp } from "../../../test/MockApp";
import { STORY_START, type StoryPlay } from "../../../test/stories";
import { welcomeStrings } from "../strings";
import { WelcomeScreen } from "./WelcomeScreen";

export default {
	title: "Screens/Welcome",
	component: WelcomeScreen,
};

/** No project open: the title and the one primary action, "Open folder". */
export const Default = {
	render: () => (
		<MockApp options={{ project: null, clock: new FakeClock(STORY_START) }}>
			<WelcomeScreen />
		</MockApp>
	),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByRole("button", { name: welcomeStrings.openFolder });
	},
};
