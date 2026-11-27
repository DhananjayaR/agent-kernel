// The shell's manifest: the shell joins the registry like a feature (app/features.ts lists it first), with no tab
// and no route, only its app commands. shell.toggleBottomPanel takes Mod+J over from the bottom panel (P1b-plan
// ruling 13); it acts in text fields too (`whileTyping`), as Mod+J did in P1a, since it types nothing.
// shell.showCommands opens the Commands view, filtered to a job's commands when given `{ jobId }` (the job progress
// pattern's "Show commands" passes its job's): the bottom panel on Commands in the shell, the Commands dialog on
// Welcome (P2 Task 12). shell.openFolder asks for a folder and opens it (`project.chooseFolder`, then the
// `project.open` job; the project switcher's "Open folder…"). shell.closeProject closes the open project (`project.close`; with jobs running the main
// process asks first, and "stayed" leaves everything as it is); hidden with no project open. shell.openCommandPalette opens the command palette on Mod+K, the shortcut RESERVED_SHORTCUTS keeps for this id
// (shared/commands/shortcuts.ts); like Mod+J it acts in text fields too. The palette does not list it (it is open
// already). The shell's title, "View", is the palette's prefix for these commands.
import { z } from "zod";
import { defineCommand } from "../../shared/commands/command";
import { defineFeature } from "../../shared/commands/feature";
import {
	closeCurrentProject,
	hasCurrentProject,
} from "../../shared/project/currentProject";
import { chooseAndOpenFolder } from "../../shared/project/openFolder";
import {
	type ShowCommandsArgs,
	shellAction,
	shellActionBound,
} from "./shellActions";
import { shellStrings } from "./strings";

/** The bottom panel's show/hide command id (the Shell reads its shortcut through the registry). */
const TOGGLE_BOTTOM_PANEL = "shell.toggleBottomPanel";

/** Opens a project's folder (the project switcher's "Open folder…"). */
export const OPEN_FOLDER = "shell.openFolder";

/** The command palette's command id (shared/commands/shortcuts.ts reserves Mod+K for it). */
export const OPEN_COMMAND_PALETTE = "shell.openCommandPalette";

export const shellFeature = defineFeature({
	id: "shell",
	// Its commands act on the window's views: "View: Show or hide the panel" in the command palette.
	title: shellStrings.title,
	commands: [
		defineCommand({
			id: TOGGLE_BOTTOM_PANEL,
			title: shellStrings.commands.toggleBottomPanel,
			shortcut: "Mod+J",
			whileTyping: true,
			when: () => shellActionBound("toggleBottomPanel"),
			run: () => shellAction("toggleBottomPanel")(),
		}),
		// The job progress pattern's "Show commands" (shared/patterns/JobProgress.tsx runs it by id, with its job).
		defineCommand<ShowCommandsArgs | undefined>({
			id: "shell.showCommands",
			title: shellStrings.commands.showCommands,
			args: z
				.strictObject({ jobId: z.string().min(1).max(200).optional() })
				.optional(),
			when: () => shellActionBound("showCommands"),
			run: (args) => shellAction("showCommands")(args),
		}),
		defineCommand({
			id: OPEN_FOLDER,
			title: shellStrings.commands.openFolder,
			run: async () => {
				await chooseAndOpenFolder();
			},
		}),
		defineCommand({
			id: "shell.closeProject",
			title: shellStrings.commands.closeProject,
			when: hasCurrentProject,
			run: async () => {
				await closeCurrentProject();
			},
		}),
		defineCommand({
			id: OPEN_COMMAND_PALETTE,
			title: shellStrings.commands.openCommandPalette,
			shortcut: "Mod+K",
			whileTyping: true,
			when: () => shellActionBound("openCommandPalette"),
			run: () => shellAction("openCommandPalette")(),
		}),
	],
	capabilities: [],
});
