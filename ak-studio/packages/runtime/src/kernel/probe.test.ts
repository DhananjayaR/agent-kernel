// The environment probe's tests: what PROBE_SCRIPT asks (the installed agentkernel, the Python version, and the
// eight framework packages by the module names their adapters import, found without importing them), and
// parseProbe, which treats the interpreter's output as untrusted: anything that is not the expected JSON answers
// undefined, and only the eight known framework names are kept. tools/check-kernel-probe.mjs runs the script for real.
import { describe, expect, it } from "vitest";
import { FRAMEWORK_MODULES, PROBE_SCRIPT, parseProbe } from "./probe";

describe("PROBE_SCRIPT", () => {
	it("reads agentkernel's version with importlib.metadata and finds frameworks with find_spec only", () => {
		expect(PROBE_SCRIPT).toContain('version("agentkernel")');
		expect(PROBE_SCRIPT).toContain("find_spec");
		expect(PROBE_SCRIPT).not.toMatch(/^\s*import (?!importlib|json|sys)/m);
		expect(PROBE_SCRIPT).not.toContain("__import__");
		expect(PROBE_SCRIPT).not.toContain("import_module");
		for (const module of Object.values(FRAMEWORK_MODULES)) {
			expect(PROBE_SCRIPT).toContain(JSON.stringify(module));
		}
	});

	it("names the eight frameworks of ak-py/src/agentkernel/framework/ by the modules their adapters import", () => {
		expect(FRAMEWORK_MODULES).toEqual({
			adk: "google.adk",
			claude: "claude_agent_sdk",
			crewai: "crewai",
			langgraph: "langgraph",
			maf: "agent_framework",
			openai: "agents",
			pydanticai: "pydantic_ai",
			smolagents: "smolagents",
		});
	});
});

describe("parseProbe", () => {
	it("reads the version, the Python version and the frameworks", () => {
		expect(
			parseProbe(
				'{"version": "0.10.2", "python": "3.12.8", "frameworks": ["openai", "adk"]}\n',
			),
		).toEqual({
			version: "0.10.2",
			python: "3.12.8",
			frameworks: ["openai", "adk"],
		});
	});

	it("reads an environment without agentkernel as no version", () => {
		expect(
			parseProbe('{"version": null, "python": "3.13.1", "frameworks": []}'),
		).toEqual({ python: "3.13.1", frameworks: [] });
	});

	it("keeps only the eight known framework names, each once", () => {
		expect(
			parseProbe(
				JSON.stringify({
					version: "0.10.2",
					python: "3.12.8",
					frameworks: ["openai", "evil", "openai", "x".repeat(500)],
				}),
			),
		).toEqual({ version: "0.10.2", python: "3.12.8", frameworks: ["openai"] });
	});

	it("answers undefined for nothing, text that is not JSON, or JSON of another shape", () => {
		for (const out of [
			"",
			"   \n",
			"Traceback (most recent call last):",
			"[]",
			'{"python": 3}',
			'{"version": "0.10.2"}',
			JSON.stringify({ python: "3".repeat(200), frameworks: [] }),
		]) {
			expect(parseProbe(out), out).toBeUndefined();
		}
	});

	it("reads the last line when the interpreter printed something before the answer", () => {
		expect(
			parseProbe(
				'a warning\n{"version": "0.10.2", "python": "3.12.8", "frameworks": []}\n',
			),
		).toEqual({ version: "0.10.2", python: "3.12.8", frameworks: [] });
	});
});
