// Storybook story for the command palette over app commands (its rows are the design system's CommandPaletteView
// stories): open, listing commands with their features' titles and shortcuts in Linux form. The commands are
// fixtures defined here; running one does nothing.
import { defineCommand } from "../commands/command";
import { CommandPalette, type PaletteCommand } from "./CommandPalette";

const commands: PaletteCommand[] = [
	{
		featureTitle: "Shell",
		command: defineCommand({
			id: "shell.toggleBottomPanel",
			title: "Show or hide the bottom panel",
			shortcut: "Mod+J",
			run: () => {},
		}),
	},
	{
		featureTitle: "Code",
		command: defineCommand({
			id: "code.revealFile",
			title: "Reveal the file in the tree",
			run: () => {},
		}),
	},
];

export default {
	title: "Connected patterns/CommandPalette",
	component: CommandPalette,
	parameters: {
		fullBleed: true,
		a11y: {
			config: {
				// A row's shortcut is its description (React Aria links it), so its name stays the title; axe's
				// label-content-name-mismatch counts that visible text as label text. The same ruling as the design
				// system's command palette and Menu stories.
				rules: [{ id: "label-content-name-mismatch", enabled: false }],
			},
		},
	},
};

/** Open: every command with its feature's title, and its shortcut. */
export const Open = {
	render: () => (
		<CommandPalette
			isOpen
			onOpenChange={() => {}}
			commands={commands}
			platform="other"
		/>
	),
};
