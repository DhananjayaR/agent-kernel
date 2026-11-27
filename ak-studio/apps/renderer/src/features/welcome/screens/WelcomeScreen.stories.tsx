// Storybook stories for the Welcome screen (indexed from the renderer, P1b-plan ruling 16), one per state.
// Type-free CSF, as the renderer does not depend on Storybook.
import { WelcomeScreen } from "./WelcomeScreen";

export default {
	title: "Screens/Welcome",
	component: WelcomeScreen,
};

/** The screen with the feature's title. */
export const Default = {};
