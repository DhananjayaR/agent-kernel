// Storybook stories for the job progress pattern over the job store (its states are the design system's
// JobProgressView stories): a running job at its second step, 42 seconds in, and one waiting for an answer with the
// approval inline. Each job is a fixture put in the store by a loader; the patterns' clock is frozen
// (ClockProvider), so the elapsed time never moves.
import type { Job } from "@ak-studio/contract";
import { STORY_START } from "../../test/stories";
import { applyJobs } from "../jobs/jobStore";
import { ClockProvider } from "./clock";
import { JobProgress } from "./JobProgress";

const running: Job = {
	id: "job-story-running",
	kind: "about.demoJob",
	title: "Demo job",
	state: "running",
	progress: { step: 2, steps: 3, label: "Checking the project" },
	startedAt: STORY_START - 42_000,
	commandIds: [],
	cancellable: true,
	survivesQuit: false,
	seq: 3,
};

const waiting: Job = {
	...running,
	id: "job-story-waiting",
	state: "waiting-for-user",
	request: {
		id: "req-1",
		kind: "confirm",
		title: "Run the last step?",
		summary: "The job has run two of its three steps.",
		affects: [],
		options: [
			{ id: "approve", label: "Run the last step" },
			{ id: "deny", label: "Stop the job" },
		],
	},
};

function story(job: Job) {
	return {
		loaders: [
			async () => {
				applyJobs([job]);
				return {};
			},
		],
		render: () => (
			<ClockProvider now={() => STORY_START}>
				<JobProgress jobId={job.id} />
			</ClockProvider>
		),
	};
}

export default {
	title: "Connected patterns/JobProgress",
	component: JobProgress,
};

/** Running: its step, its elapsed time and Stop. */
export const Running = story(running);

/** Waiting for an answer: the approval inline, under the job it belongs to. */
export const Waiting = story(waiting);
