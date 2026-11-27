// Storybook stories for how an open started from the shell ends (OpenOutcome; P2 Task 13 fix round 1), on the mock
// with support-triage open: a folder with nothing in it shows Welcome's empty-folder modal over the shell, and a
// folder that is gone raises a danger toast. The modal's other forms are Welcome's stories (app/Welcome.stories.tsx).
import { createToastQueue, ToastRegion } from "@ak-studio/ui";
import { useState } from "react";
import { FakeClock } from "../../shared/bridge/mockTransport";
import { openFolderAt } from "../../shared/project/openFolder";
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../test/stories";
import { OpenOutcome } from "./OpenOutcome";

function Host() {
	const [toasts] = useState(createToastQueue);
	return (
		<>
			<p>support-triage is open</p>
			<OpenOutcome toasts={toasts} />
			<ToastRegion queue={toasts} />
		</>
	);
}

function story(folder: string, gone = false) {
	return {
		render: () => (
			<MockApp
				options={{
					project: "support-triage",
					clock: new FakeClock(STORY_START),
				}}
				onReady={(backend) => {
					if (gone) backend.projectFs(folder).setMissing();
				}}
			>
				<Host />
			</MockApp>
		),
		play: async ({ canvas }: StoryPlay) => {
			await canvas.findByText("support-triage is open");
			await openFolderAt(folder);
		},
	};
}

export default {
	title: "App shell/Open outcome",
	component: OpenOutcome,
};

/** An empty folder opened from the project switcher: the empty-folder modal, the project still open behind it. */
export const EmptyFolder = {
	...story("/projects/notes"),
	play: async (context: StoryPlay) => {
		await story("/projects/notes").play(context);
		await waitUntil(() =>
			Boolean(document.body.textContent?.includes("notes is empty")),
		);
	},
};

/** A folder that is gone: a danger toast with the error's message. */
export const FolderGone = {
	...story("/projects/gone", true),
	play: async (context: StoryPlay) => {
		await story("/projects/gone", true).play(context);
		await waitUntil(() =>
			Boolean(
				document.body.textContent?.includes(
					"This folder is not there any more",
				),
			),
		);
	},
};
