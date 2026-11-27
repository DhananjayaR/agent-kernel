// The Welcome copy that changes with a count or a list: when a recent project was last opened, and the names of the
// missing required tools in the banner and New project's reason.
import { describe, expect, it } from "vitest";
import { welcomeStrings } from "./strings";

describe("welcomeStrings", () => {
	it("says when a project was last opened in words", () => {
		expect(welcomeStrings.lastOpened(0)).toBe("today");
		expect(welcomeStrings.lastOpened(1)).toBe("yesterday");
		expect(welcomeStrings.lastOpened(3)).toBe("3 days ago");
		expect(welcomeStrings.lastOpened(20)).toBe("2 weeks ago");
		expect(welcomeStrings.lastOpened(90)).toBe("3 months ago");
		expect(welcomeStrings.lastOpened(800)).toBe("2 years ago");
	});

	it("names one, two or three missing tools", () => {
		expect(welcomeStrings.installRequired(["uv"])).toBe(
			"Install uv to create or run a project.",
		);
		expect(welcomeStrings.installRequired(["Python 3.12 or 3.13", "uv"])).toBe(
			"Install Python 3.12 or 3.13 and uv to create or run a project.",
		);
		expect(welcomeStrings.installRequiredDetail(1)).toBe(
			"Open folder still works. Install it, then press Recheck.",
		);
		expect(welcomeStrings.installRequiredDetail(2)).toBe(
			"Open folder still works. Install them, then press Recheck.",
		);
		expect(welcomeStrings.newProjectNeeds(["a", "b", "c"])).toBe(
			"New project needs a, b and c.",
		);
	});
});
