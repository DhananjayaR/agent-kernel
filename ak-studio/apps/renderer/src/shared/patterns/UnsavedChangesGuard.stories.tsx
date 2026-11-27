// Storybook story for the unsaved changes guard (its dialog is the design system's UnsavedChangesDialog stories): a
// view with unsaved edits, and the person leaving it, so the guard asks with Save, Discard and Stay. On the mock
// (MockApp), whose router has a second route to leave to; the working copy is a fixture with the fields the guard
// reads.
import { MockApp, type MockRouter } from "../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../test/stories";
import { FakeClock } from "../bridge/mockTransport";
import {
	UnsavedChangesGuard,
	type UnsavedChangesGuardProps,
} from "./UnsavedChangesGuard";

const edited: UnsavedChangesGuardProps["workingCopy"] = {
	dirty: true,
	saving: false,
	save: async () => ({ clean: true, conflict: false, error: undefined }),
	discard: () => {},
};

let router: MockRouter | undefined;

export default {
	title: "Connected patterns/UnsavedChangesGuard",
	component: UnsavedChangesGuard,
};

/** Leaving a view with unsaved edits: the dialog names them, with Save, Discard and Stay. */
export const Leaving = {
	render: () => (
		<MockApp
			options={{ clock: new FakeClock(STORY_START) }}
			onReady={(_backend, made) => {
				router = made;
			}}
		>
			<p>config.yaml, edited</p>
			<UnsavedChangesGuard
				label="config.yaml"
				file="src/support/config.yaml"
				workingCopy={edited}
			/>
		</MockApp>
	),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("config.yaml, edited");
		void router?.navigate({ to: "/other" });
		// The dialog is a modal, in a portal on the page's body (outside the canvas).
		await waitUntil(() =>
			Boolean(
				document.body
					.querySelector('[role="alertdialog"]')
					?.textContent?.includes("config.yaml"),
			),
		);
	},
};
