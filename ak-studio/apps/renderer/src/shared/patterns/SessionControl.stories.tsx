// Storybook story for the session control pattern (its states are the design system's SessionControlView stories):
// no session of the kind yet, which reads as stopped, with Start. On the mock (MockApp), so Start would reach
// `session.start` as in the app.
import { MockApp } from "../../test/MockApp";
import { STORY_START } from "../../test/stories";
import { FakeClock } from "../bridge/mockTransport";
import { SessionControl } from "./SessionControl";

export default {
	title: "Connected patterns/SessionControl",
	component: SessionControl,
};

/** Not started: stopped, with Start. */
export const Stopped = {
	render: () => (
		<MockApp options={{ clock: new FakeClock(STORY_START) }}>
			<SessionControl kind="about.ticker" title="Demo ticker" />
		</MockApp>
	),
};
