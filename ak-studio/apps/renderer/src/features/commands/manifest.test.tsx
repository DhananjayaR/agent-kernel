// The Commands feature's manifest: no tab and no route; it fills the `commandsPanel` slot with the connected
// Commands view.
import { describe, expect, it } from "vitest";
import { CommandsPanel } from "./components/CommandsPanel";
import { commandsFeature } from "./manifest";
import { commandsStrings } from "./strings";

describe("commandsFeature", () => {
	it("fills the commandsPanel slot with the connected Commands view, with no tab and no route", () => {
		expect(commandsFeature.id).toBe("commands");
		expect(commandsFeature.title).toBe(commandsStrings.title);
		expect(commandsFeature.tab).toBeUndefined();
		expect(commandsFeature.routes ?? []).toEqual([]);
		expect(commandsFeature.slots?.commandsPanel).toBe(CommandsPanel);
	});

	it("shows through the shell's shell.showCommands (the registry test resolves it)", () => {
		expect(commandsFeature.show).toBe("shell.showCommands");
	});
});
