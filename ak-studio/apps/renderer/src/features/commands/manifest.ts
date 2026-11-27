// The Commands feature's manifest: how it joins the app (architecture.md, Features). It has no tab and no route (P2
// ruling 20; P2-plan Task 14): it fills the shell's `commandsPanel` slot with the connected Commands view, which the
// bottom panel's Commands tab shows and, on Welcome, the Commands dialog (Root's bare layout). The only file app/
// imports (app/features.ts).
//
// Made by hand: `pnpm new:feature commands` refuses the name, since `packages/contract/src/commands.ts` (the shared
// `commands.*` operations) exists. The folder is what the generator would write, less the screen (none) and the
// query keys (its operations are shared ones, read through shared/commands-log). P2 Task 13 made it with the
// connected view, for Welcome's dialog; Task 14 completes the feature.
import { defineFeature } from "../../shared/commands/feature";
import { CommandsPanel } from "./components/CommandsPanel";
import { commandsStrings } from "./strings";

export const commandsFeature = defineFeature({
	id: "commands",
	title: commandsStrings.title,
	commands: [],
	capabilities: [],
	// No screen of its own to bring up: showing it is the shell opening its Commands panel (or Welcome's dialog).
	show: "shell.showCommands",
	slots: { commandsPanel: CommandsPanel },
});
