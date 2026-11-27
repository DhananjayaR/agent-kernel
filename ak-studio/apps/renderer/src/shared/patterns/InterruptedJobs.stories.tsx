// Storybook story for the interrupted jobs notice: a job an earlier run left unfinished (the app was killed), read
// from `jobs.interrupted` on the mock (MockApp), shown as a warning banner with Dismiss.
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay } from "../../test/stories";
import { FakeClock } from "../bridge/mockTransport";
import { InterruptedJobs } from "./InterruptedJobs";

export default {
	title: "Connected patterns/InterruptedJobs",
	component: InterruptedJobs,
};

/** One interrupted job of the view's kinds: what happened, what to check, and Dismiss. */
export const OneJob = {
	render: () => (
		<MockApp
			options={{
				clock: new FakeClock(STORY_START),
				handlers: {
					"jobs.interrupted": () => ({
						records: [
							{
								jobId: "job-earlier-1",
								kind: "about.demoJob",
								title: "Demo job",
								startedAt: STORY_START - 60_000,
								commandIds: [],
							},
						],
					}),
				},
			}}
		>
			<InterruptedJobs kinds={["about.demoJob"]} />
		</MockApp>
	),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("Demo job was interrupted");
	},
};
