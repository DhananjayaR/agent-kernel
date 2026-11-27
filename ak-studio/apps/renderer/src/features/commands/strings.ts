// The Commands feature's copy, in one place (copy rules: sentence case, OAK's words, one strings module per feature),
// so it is reviewed and later translated together. The Commands view's own words are its component's defaults
// (packages/ui, `commandsView`); this module holds what the feature adds.
export const commandsStrings = {
	title: "Commands",
	/** The job filter chip's name when the job is no longer listed ("Job: earlier job"). */
	unknownJob: "earlier job",
} as const;
