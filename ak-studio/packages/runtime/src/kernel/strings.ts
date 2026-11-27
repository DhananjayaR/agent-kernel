// The Kernel service's copy (architecture.md, "Which strings module"): why a project's OAK version is unknown, each
// saying what to do. The renderer shows these from the version state (or chooses its own by `cause`), never from a
// copy of its own.
export const kernelStrings = {
	/** The `reason` of an unknown version, by its `cause`. */
	reasons: {
		noDependency:
			"pyproject.toml does not list agentkernel in its dependencies, and no environment or uv.lock names a version. Add it with uv add agentkernel, or open the project's own folder.",
		noLowerBound:
			"pyproject.toml has no lower bound for agentkernel, and it is not installed or locked yet, so the Studio cannot tell which OAK version the project needs. Add a lower bound (such as agentkernel>=0.10.2), or install the project with uv sync.",
		/** The file could not be read, or is not valid TOML. */
		unreadable: (file: string): string =>
			`${file} cannot be read: it is missing a permission or is not valid TOML. Fix the file, and the Studio reads it again.`,
	},
} as const;
