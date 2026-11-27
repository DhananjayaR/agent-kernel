// The Project service's copy (architecture.md, "Which strings module"): the open job's step labels and the
// messages of the errors it fails with. The renderer shows these from the job and the error, never from a copy of
// its own.
export const projectStrings = {
	/** `project.open`'s steps, in order. */
	steps: {
		reading: "Reading the folder",
		version: "Finding the OAK version",
	},
	/** `project.notFound`. */
	notFound:
		"This folder is not there any more. It may have been moved or deleted: choose it again where it is now.",
	/** `project.unreadable`. */
	unreadable:
		"The app may not read this folder. Check its permissions, then open it again.",
} as const;
