// The Status feature's copy, in one place (copy rules: sentence case, OAK's words, one strings module per feature),
// so it is reviewed and later translated together. The version item's and popover's own words are their component's
// defaults (packages/ui, `versionItem`); this module holds what the status bar's items and the below-floor banner
// say. `{version}` is the project's OAK version (or its constraint, ">=0.10"), `{floor}` the oldest supported
// ("0.10"), `{file}` a file in the project.
export const statusStrings = {
	title: "Status",
	python: {
		ready: "Python environment ready",
		none: "No Python environment",
		/** An interpreter is in `.venv`, but it gave no usable answer in time. */
		unreadable: "Python environment cannot be read",
	},
	fileSync: {
		inSync: "Files in sync",
		reading: "Reading changes",
		/** P2 ruling 22: "cannot be read", never an I/O error. */
		unreadable: (file: string): string => `${file} cannot be read`,
	},
	/** The coding agent, until P6 sets it up (the shell's not-yet state). */
	codingAgentNotSetUp: "Claude Agent not set up",
	/** The Python version and where it is, in the version popover ("3.12.8 (.venv)"). */
	pythonIn: (version: string): string => `${version} (.venv)`,
	/**
	 * What to do when the version is unknown, by its cause (fix round 1: the next step follows the cause, never a
	 * generic hint).
	 */
	unknownNext: {
		unreadable:
			"Fix pyproject.toml, or save it again: the Studio reads the version again when it changes.",
		noLowerBound:
			"Add a lower bound for agentkernel in pyproject.toml (such as agentkernel>=0.10.2), or install the project with uv sync.",
		noDependency:
			"Add agentkernel to the project's dependencies with uv add agentkernel.",
		/** The version check failed (a failed `kernel.resolve`, or `kernel.version` refused). */
		failed:
			"Show the commands (the bottom panel's Commands tab) to see what the version check printed. The Studio checks again when pyproject.toml or uv.lock changes.",
		/** No cause given. */
		other:
			"The Studio reads the version again when pyproject.toml or uv.lock changes.",
	},
	/** A `kernel.resolve` that failed with no message of its own. */
	resolveFailed:
		"Reading the OAK version failed. Save pyproject.toml again, and the Studio reads it again.",
	/** The clipboard refused a Copy. */
	copyPathFailed: {
		title: "The path could not be copied",
		description:
			"Select the folder's path and copy it with the keyboard instead.",
	},
	/** `app.openExternal` refused or failed for the release notes. */
	releaseNotesFailed: {
		title: "The release notes could not be opened",
		description:
			"Open CHANGELOG.md in the agent-kernel repository on GitHub in your browser instead.",
	},
	copyCommandFailed: {
		title: "The upgrade command could not be copied",
		description: "Select the command and copy it with the keyboard instead.",
	},
	/** The full-width warning under the top bar while the project is below the floor (P2 design gate row (b)). */
	belowFloor: {
		title: (version: string, floor: string): string =>
			`This project uses OAK ${version}. OAK Studio supports ${floor} and later, so it opens read-only.`,
		/** Known only by its constraint (">=0.9", nothing installed or locked). */
		titleConstraint: (version: string, floor: string): string =>
			`This project asks for OAK ${version} and it is not installed yet. OAK Studio supports ${floor} and later, so it opens read-only.`,
		upgrade: "To change it here, upgrade OAK in this project:",
		/** No safe dependency line to build a command from. */
		upgradeNoCommand: (floor: string): string =>
			`To change it here, upgrade OAK in this project to ${floor} or later.`,
		command: "Upgrade command",
		commandHint:
			"Run it in a terminal in the project's folder. The Studio does not run it for you.",
		releaseNotes: "Release notes",
	},
} as const;
