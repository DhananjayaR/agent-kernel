// readDependency's tests: the project's own `agentkernel` line in `[project].dependencies` (P2 spec 2.4, source 3),
// read from each fixture and from the shapes PEP 508 allows: extras in order, no extras, a marker, a parenthesised
// specifier, a URL, the name's other spellings. A file that is not TOML throws PyprojectUnreadableError. The
// runtime's tests may not touch the disk, so the fixtures' lines are copied here; apps/desktop's projectOnDisk.test.ts
// reads the real files.
import { describe, expect, it } from "vitest";
import {
	PyprojectUnreadableError,
	parseRequirement,
	readDependency,
} from "./pyproject";

/** A fixture's pyproject.toml, as ak-studio/fixtures/<name>/pyproject.toml holds it (the parts read here). */
const FIXTURES: Record<string, string> = {
	"support-triage": `[project]
name = "support-triage"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
    "agentkernel[openai,langgraph,adk,api,slack,whatsapp,gmail,redis,langfuse]>=0.10.2",
    "langchain-anthropic>=1.0.0,<2.0.0",
]

[dependency-groups]
dev = [
    "agentkernel[test]>=0.10.2",
]

[tool.uv]
package = false
`,
	"older-minor": `[project]
name = "older-minor"
dependencies = [
    "agentkernel[openai]==0.9.3",
]
`,
	"no-environment": `[project]
name = "no-environment"
dependencies = [
    "agentkernel[openai]>=0.10",
]
`,
	"not-oak": `[project]
name = "not-oak"
dependencies = [
    "httpx>=0.27.0,<0.29.0",
    "rich>=13.0.0,<15.0.0",
]
`,
};
const fixture = (name: string): string => FIXTURES[name] ?? "";

const withDependencies = (...lines: string[]): string =>
	`[project]\nname = "x"\nversion = "0.1.0"\ndependencies = [\n${lines.map((l) => `    ${JSON.stringify(l)},`).join("\n")}\n]\n`;

describe("readDependency", () => {
	it("reads support-triage's line, its extras in their order", () => {
		expect(readDependency(fixture("support-triage"))).toEqual({
			extras: [
				"openai",
				"langgraph",
				"adk",
				"api",
				"slack",
				"whatsapp",
				"gmail",
				"redis",
				"langfuse",
			],
			specifier: ">=0.10.2",
			line: "agentkernel[openai,langgraph,adk,api,slack,whatsapp,gmail,redis,langfuse]>=0.10.2",
		});
	});

	it("reads the version-test fixtures, and nothing from a project without OAK", () => {
		expect(readDependency(fixture("older-minor"))).toMatchObject({
			extras: ["openai"],
			specifier: "==0.9.3",
		});
		expect(readDependency(fixture("no-environment"))).toMatchObject({
			extras: ["openai"],
			specifier: ">=0.10",
		});
		expect(readDependency(fixture("not-oak"))).toBeUndefined();
	});

	it("reads only [project].dependencies, not a dependency group", () => {
		const text = `[project]\nname = "x"\ndependencies = []\n\n[dependency-groups]\ndev = ["agentkernel[test]>=0.10.2"]\n`;
		expect(readDependency(text)).toBeUndefined();
	});

	it("answers undefined for a file with no [project] table or no dependencies", () => {
		expect(readDependency("")).toBeUndefined();
		expect(readDependency(`[tool.uv]\npackage = false\n`)).toBeUndefined();
		expect(readDependency(`[project]\nname = "x"\n`)).toBeUndefined();
	});

	it("throws PyprojectUnreadableError for text that is not TOML", () => {
		expect(() => readDependency("[project\nname = ")).toThrow(
			PyprojectUnreadableError,
		);
	});

	it("takes the first agentkernel line, whatever the spelling of its name", () => {
		expect(
			readDependency(withDependencies("httpx>=0.27", "AgentKernel>=0.10.1")),
		).toMatchObject({ specifier: ">=0.10.1", extras: [] });
	});
});

describe("parseRequirement", () => {
	it.each([
		[
			"agentkernel",
			{ name: "agentkernel", extras: [], specifier: "", marker: undefined },
		],
		[
			"agentkernel >= 0.10.2 , < 0.11",
			{
				name: "agentkernel",
				extras: [],
				specifier: ">=0.10.2,<0.11",
				marker: undefined,
			},
		],
		[
			"agentkernel[ openai , adk ](>=0.10)",
			{
				name: "agentkernel",
				extras: ["openai", "adk"],
				specifier: ">=0.10",
				marker: undefined,
			},
		],
		[
			"agentkernel[openai]>=0.10.2; python_version >= '3.12'",
			{
				name: "agentkernel",
				extras: ["openai"],
				specifier: ">=0.10.2",
				marker: "python_version >= '3.12'",
			},
		],
		[
			"agent-kernel>=0.10",
			{
				name: "agent-kernel",
				extras: [],
				specifier: ">=0.10",
				marker: undefined,
			},
		],
	])("%j", (line, expected) => {
		expect(parseRequirement(line)).toEqual(expected);
	});

	it("reads a direct URL as no specifier, and refuses what is not a requirement", () => {
		expect(
			parseRequirement("agentkernel @ https://example.com/a.whl"),
		).toMatchObject({ name: "agentkernel", specifier: "" });
		expect(parseRequirement("")).toBeUndefined();
		expect(parseRequirement("[openai]>=1")).toBeUndefined();
	});
});
