// upgradeCommand's tests: the command a person pastes into a terminal to upgrade OAK, in the form
// docs/docs/installation.md uses (`uv add "agentkernel[...]..."`), keeping the project's extras in their order and a
// marker that is safe inside double quotes. Nothing from pyproject.toml that a shell would act on reaches it.
import { describe, expect, it } from "vitest";
import { upgradeCommand } from "./upgradeCommand";

const dependency = (line: string, extras: string[], specifier: string) => ({
	line,
	extras,
	specifier,
});

describe("upgradeCommand", () => {
	it("keeps the fixture's extras in their order", () => {
		expect(
			upgradeCommand(
				dependency(
					"agentkernel[openai,langgraph,adk]>=0.9.3",
					["openai", "langgraph", "adk"],
					">=0.9.3",
				),
				"0.10",
			),
		).toBe('uv add "agentkernel[openai,langgraph,adk]>=0.10"');
	});

	it("writes no brackets for a line with no extras, and for no line at all", () => {
		expect(
			upgradeCommand(dependency("agentkernel>=0.9", [], ">=0.9"), "0.10.2"),
		).toBe('uv add "agentkernel>=0.10.2"');
		expect(upgradeCommand(undefined, "0.10.0")).toBe(
			'uv add "agentkernel>=0.10.0"',
		);
	});

	it("keeps a marker, with its quotes as single quotes", () => {
		expect(
			upgradeCommand(
				dependency(
					'agentkernel[openai]==0.9.3; python_version >= "3.12"',
					["openai"],
					"==0.9.3",
				),
				"0.10.2",
			),
		).toBe("uv add \"agentkernel[openai]>=0.10.2; python_version >= '3.12'\"");
	});

	it("drops a marker or an extra a shell would act on", () => {
		expect(
			upgradeCommand(
				dependency(
					'agentkernel[openai]==0.9.3; python_version >= "$(touch x)"',
					["openai", "a`b`"],
					"==0.9.3",
				),
				"0.10.2",
			),
		).toBe('uv add "agentkernel[openai]>=0.10.2"');
	});

	it("refuses a version that is not one", () => {
		expect(() => upgradeCommand(undefined, '0.10"; rm -rf ~')).toThrow();
	});
});
