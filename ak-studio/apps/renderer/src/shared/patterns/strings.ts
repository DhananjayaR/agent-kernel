// The shared patterns' own copy (copy rules: sentence case, say what happened, then what to do), in one place.
// `{command}` is an app command's title.
export const patternStrings = {
	/** A version-gated command run anyway (its shortcut): the toast's title; its description is the gate's reason. */
	commandUnavailable: "{command} is not available",
	/** The clipboard refused a streaming list's Copy. */
	copyFailed: {
		title: "The output could not be copied",
		description:
			"Select the lines in the list and copy them with the keyboard instead.",
	},
	/** A save from the unsaved changes dialog found the file changed on disk: its description (what to do). */
	saveConflict:
		"The file behind {what} changed while you were editing. Stay to keep yours or take theirs, or discard your changes.",
	/** Several unsaved views named together in one dialog: "{first} and {last}", the rest joined with ", ". */
	unsavedJoin: "{first} and {last}",
	unsavedJoinComma: ", ",
	/** A job an earlier run left unfinished (InterruptedJobs): `{job}` is its title. */
	interruptedJob: {
		title: "{job} was interrupted",
		description:
			"The app closed while it ran, so it did not finish. Check what it was changing before you run it again.",
		dismiss: "Dismiss",
	},
	/**
	 * A version gate while the project's OAK version cannot be read: why (`{reason}`, the runtime's words, which say
	 * what to do) after what it means for `{feature}` (VersionNotice fills `{feature}`).
	 */
	versionUnknownBecause:
		"The Studio cannot tell which OAK version this project uses, so it cannot check that {feature} is supported. {reason}",
	/** The clipboard refused a version gate's Copy. */
	copyCommandFailed: {
		title: "The upgrade command could not be copied",
		description: "Select the command and copy it with the keyboard instead.",
	},
} as const;
