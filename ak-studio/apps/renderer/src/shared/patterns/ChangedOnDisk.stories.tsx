// Storybook stories for the changed-on-disk pattern over a view's working copy (its banners are the design system's
// ChangedOnDiskBanner stories): the copy conflicts with the file (Keep mine, Take theirs), and the file was re-read
// after an outside change with nothing to keep. The working copy is a fixture with the fields the pattern reads.
import { ChangedOnDisk, type ChangedOnDiskProps } from "./ChangedOnDisk";

const conflicting: NonNullable<ChangedOnDiskProps["workingCopy"]> = {
	conflict: true,
	dirty: true,
	saving: false,
	showPending: false,
	error: undefined,
	keepMine: async () => ({ clean: true, conflict: false, error: undefined }),
	takeTheirs: () => {},
};

export default {
	title: "Connected patterns/ChangedOnDisk",
	component: ChangedOnDisk,
};

/** The file changed under the person's edits: the warning, with Keep mine and Take theirs. */
export const Conflict = {
	render: () => (
		<ChangedOnDisk file="src/support/config.yaml" workingCopy={conflicting} />
	),
};

/** Re-read after an outside change, with no edits to keep: the info banner. */
export const Reread = {
	render: () => (
		<ChangedOnDisk
			file="src/support/config.yaml"
			changed
			onDismiss={() => {}}
			description="The config was updated."
		/>
	),
};
