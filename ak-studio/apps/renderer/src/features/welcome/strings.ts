// The Welcome feature's copy, in one place (copy rules: sentence case, OAK's words, one strings module per
// feature), so it is reviewed and later translated together. P2 design gate row (a) (signed off 26 November 2026)
// and the canvas's Start-Welcome boards give the words: "Open a project", the folder line shown in every view, the
// banner naming only the missing required tools, the not-yet caption of the two entry points P4 and P6 wire, and the
// not-an-OAK-project modals. The tools' and components' own words (the card's title and tiers, a row's states, the
// recent row's version words) are the design system's defaults.
import type { ToolId } from "@ak-studio/contract";

/** "a and b", "a, b and c". */
function joinNames(names: readonly string[]): string {
	if (names.length <= 1) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const welcomeStrings = {
	title: "Welcome",
	heading: "Open a project",
	/** Shown in every view (the canvas's change to brief 02). */
	folderLine:
		"A project is a folder on this computer. Everything the app creates stays in it.",
	openFolder: "Open folder",
	newProject: "New project",
	describeProject: "Describe a project",
	/** The not-yet caption under the two entry points (P2: shown, not runnable, until P4 and P6). */
	laterBuild: "New project and Describe a project arrive in a later build.",
	/** Why "New project" cannot run: the missing required tools ("New project needs uv."). */
	newProjectNeeds: (tools: readonly string[]) =>
		`New project needs ${joinNames(tools)}.`,
	/** The danger banner over the actions, naming only the missing required tools. */
	installRequired: (tools: readonly string[]) =>
		`Install ${joinNames(tools)} to create or run a project.`,
	/** Under the banner's title: what still works, and what to do once installed (`count` tools named). */
	installRequiredDetail: (count: number) =>
		`Open folder still works. Install ${count === 1 ? "it" : "them"}, then press Recheck.`,
	/** An install link's words, in the banner. */
	howToInstall: (tool: string) => `How to install ${tool}`,
	/** The clipboard refused a path's Copy (a recent row's, a tool's). */
	copyPathFailed: {
		title: "The path could not be copied",
		description: "Select it and copy it with the keyboard instead.",
	},
	recent: "Recent",
	noProjects: "No projects yet",
	noProjectsDetail: "Projects you open or create appear here.",
	/** When a recent project was last opened, from whole days before today. */
	lastOpened: (days: number): string => {
		if (days <= 0) return "today";
		if (days === 1) return "yesterday";
		if (days < 14) return `${days} days ago`;
		if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
		const months = Math.floor(days / 30);
		return months < 24
			? `${months} months ago`
			: `${Math.floor(days / 365)} years ago`;
	},
	/** The opening job's title, naming the folder (the canvas's "Opening support-triage"). */
	opening: (folder: string) => `Opening ${folder}`,
	/** `project.open` ended with "stayed": nothing opened (only from the shell's Open folder; kept for completeness). */
	stayed: "Kept the project that was open.",
	/** Each tool as the person knows it, and what it is needed for (brief 02, P2 design gate row (a)). */
	tools: {
		python: { name: "Python 3.12 or 3.13", neededFor: "Everything" },
		uv: { name: "uv", neededFor: "Everything" },
		git: {
			name: "git",
			neededFor: "Optional. Shows the branch and changed files.",
		},
		claude: {
			name: "Claude Code",
			neededFor: "Build with AI. Only Claude Agent is affected.",
		},
		terraform: {
			name: "Terraform",
			neededFor: "Deploy. Only deploying is affected.",
		},
		docker: {
			name: "Docker",
			neededFor:
				"Deploy targets that ship a container image, Google Cloud serverless among them",
		},
		aws: { name: "AWS CLI", neededFor: "Deploy to AWS" },
		az: { name: "Azure CLI", neededFor: "Deploy to Azure" },
		gcloud: { name: "Google Cloud CLI", neededFor: "Deploy to Google Cloud" },
	} satisfies Record<ToolId, { name: string; neededFor: string }>,
	/** The not-an-OAK-project modals (the canvas's Start-Welcome-NotAProject family). `{folder}` is the folder's name. */
	notAProject: {
		otherTitle: (folder: string) => `No OAK project in ${folder}`,
		otherBody:
			"This folder has no config.yaml and no Python file that uses OAK. Choose the folder that holds your project, or create a project here.",
		pythonTitle: (folder: string) =>
			`${folder} is a Python project without OAK`,
		pythonBody:
			"It has Python files, but none of them uses OAK and pyproject.toml does not list agentkernel. Choose another folder, or create an OAK project here.",
		emptyTitle: (folder: string) => `${folder} is empty`,
		emptyBody:
			"There is nothing in this folder yet. Choose another folder, or create a project here.",
		unreadableTitle: (folder: string) => `The app cannot read ${folder}`,
		unreadableBody:
			"The app may not list this folder. Check its permissions, then try again, or choose another folder.",
		cancel: "Cancel",
		chooseAnother: "Choose another folder",
		createHere: "Create a project here",
		createLater: "Creating a project arrives in a later build.",
		tryAgain: "Try again",
	},
} as const;
