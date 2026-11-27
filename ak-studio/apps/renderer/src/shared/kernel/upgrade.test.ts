// The status bar's kernel helpers: the floor as people read it and the upgrade command from the dependency line.
import { describe, expect, it } from "vitest";
import { RELEASE_NOTES_URL, shortVersion, upgradeCommandFor } from "./upgrade";

describe("shortVersion", () => {
	it.each([
		["0.10.0", "0.10"],
		["0.10.2", "0.10.2"],
		["1.0.0", "1.0"],
		["0.10", "0.10"],
		["0.11.0rc1", "0.11.0rc1"],
	])("reads %s as %s", (version, shown) => {
		expect(shortVersion(version)).toBe(shown);
	});
});

describe("upgradeCommandFor", () => {
	it("keeps the project's extras and raises the lower bound to `since`", () => {
		expect(
			upgradeCommandFor({ extras: ["openai", "langgraph", "adk"] }, "0.10"),
		).toBe('uv add "agentkernel[openai,langgraph,adk]>=0.10"');
	});

	it("has none without a dependency line, or for a `since` that is not a plain version", () => {
		expect(upgradeCommandFor(undefined, "0.10")).toBeUndefined();
		expect(upgradeCommandFor({ extras: [] }, "latest")).toBeUndefined();
	});

	it("links OAK's changelog in the agent-kernel repository", () => {
		expect(RELEASE_NOTES_URL).toBe(
			"https://github.com/yaalalabs/agent-kernel/blob/develop/CHANGELOG.md",
		);
	});
});
