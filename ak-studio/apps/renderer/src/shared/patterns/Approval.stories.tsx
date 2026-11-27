// Storybook stories for the approval pattern over a job's open request (its states are the design system's
// ApprovalCard and ConfirmModal stories): the card frame for a plain confirm, and the modal for confirm-by-name. The
// job is a fixture handed in as a prop; answering goes to the mock (MockApp), as in the app.
import type { Job } from "@ak-studio/contract";
import { MockApp } from "../../test/MockApp";
import { STORY_START } from "../../test/stories";
import { FakeClock } from "../bridge/mockTransport";
import { Approval } from "./Approval";

const confirm: Job = {
	id: "job-story-1",
	kind: "about.demoJob",
	title: "Demo job",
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
	commandIds: [],
	cancellable: true,
	survivesQuit: false,
	seq: 1,
};

const byName: Job = {
	...confirm,
	id: "job-story-2",
	title: "Destroy",
	request: {
		id: "req-2",
		kind: "confirm-by-name",
		title: "Destroy the deployment?",
		summary: "terraform destroy removes every resource.",
		affects: ["AWS account 1234-5678-9012"],
		expectedName: "support-triage",
		options: [
			{ id: "approve", label: "Destroy deployment", destructive: true },
			{ id: "deny", label: "Keep deployment" },
		],
	},
};

function story(job: Job) {
	return {
		render: () => (
			<MockApp options={{ clock: new FakeClock(STORY_START) }}>
				<Approval job={job} />
			</MockApp>
		),
	};
}

export default {
	title: "Connected patterns/Approval",
	component: Approval,
};

/** A confirm where the work happens: the card, its buttons labelled with what they do. */
export const Card = story(confirm);

/** Confirm-by-name with a destructive approve: the modal, which asks for the name first. */
export const ConfirmByName = story(byName);
