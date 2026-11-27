// upgradeCommand's tests: the command a person pastes into a terminal to upgrade OAK, in the form
// docs/docs/installation.md uses (`uv add "agentkernel[...]..."`), keeping the project's extras in their order and a
// marker that is safe inside double quotes; and upgradeDependency, the filter that decides which pieces of the
// project's own line may reach it (the runtime sends only what it passes, in `kernel.version`'s `dependency`).
// Nothing from pyproject.toml that a shell would act on reaches the command.
import { describe, expect, it } from "vitest";
import { upgradeCommand, upgradeDependency } from "./upgradeCommand";

describe("upgradeCommand", () => {
	it("keeps the fixture's extras in their order, and takes a two-part since as written", () => {
		expect(
			upgradeCommand({ extras: ["openai", "langgraph", "adk"] }, "0.10"),
		).toBe('uv add "agentkernel[openai,langgraph,adk]>=0.10"');
		expect(
			upgradeCommand({ extras: ["openai", "langgraph", "adk"] }, "0.10.2"),
		).toBe('uv add "agentkernel[openai,langgraph,adk]>=0.10.2"');
	});

	it("writes no brackets for a line with no extras", () => {
		expect(upgradeCommand({ extras: [] }, "0.10.2")).toBe(
			'uv add "agentkernel>=0.10.2"',
		);
	});

	it("keeps a marker, with its quotes as single quotes", () => {
		expect(
			upgradeCommand(
				{ extras: ["openai"], marker: 'python_version >= "3.12"' },
				"0.10.2",
			),
		).toBe("uv add \"agentkernel[openai]>=0.10.2; python_version >= '3.12'\"");
	});

	it("drops a marker or an extra a shell would act on, whoever passes them", () => {
		expect(
			upgradeCommand(
				{
					extras: ["openai", "a`b`"],
					marker: 'python_version >= "$(touch x)"',
				},
				"0.10.2",
			),
		).toBe('uv add "agentkernel[openai]>=0.10.2"');
	});

	it("refuses a version that is not one", () => {
		expect(() => upgradeCommand({ extras: [] }, '0.10"; rm -rf ~')).toThrow();
		expect(() => upgradeCommand({ extras: [] }, "")).toThrow();
	});
});

describe("upgradeDependency", () => {
	it("keeps the extras in order and the marker with single quotes", () => {
		expect(upgradeDependency(["openai", "adk"], undefined)).toEqual({
			extras: ["openai", "adk"],
		});
		expect(upgradeDependency(["openai"], 'python_version >= "3.12"')).toEqual({
			extras: ["openai"],
			marker: "python_version >= '3.12'",
		});
	});

	it("answers nothing for a line with an extra or a marker a shell would act on", () => {
		expect(upgradeDependency(["openai", "a`b`"], undefined)).toBeUndefined();
		expect(
			upgradeDependency(["openai"], 'python_version >= "$(touch x)"'),
		).toBeUndefined();
		expect(upgradeDependency(["openai"], "x == '\\\\'")).toBeUndefined();
	});
});
