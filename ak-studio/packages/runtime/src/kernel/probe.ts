// The environment probe (P2 spec 2.4, the first version source; ruling 15): a short Python script run by the
// project's own interpreter (`.venv/bin/python -I -c PROBE_SCRIPT`, never `uv run`, which can create `.venv` and
// rewrite `uv.lock`). It reads the installed agentkernel's version with `importlib.metadata.version`, the call
// ak-py/src/agentkernel/__init__.py makes; the Python version; and which of the eight framework packages are
// present, with `importlib.util.find_spec`. That does not run the framework module itself, but it is not import-free
// (P2 ruling 15 says "nothing is imported", which is not so): for a dotted name it imports the parent package, so
// `find_spec("google.adk")` imports `google` from the environment's site-packages, and any `__init__.py` code there
// runs. `google` is usually a namespace package with no code, but nothing guarantees it; the interpreter is the
// project's own anyway (the same trust as running it). `-I` keeps the project folder,
// the user's site folder and PYTHON* variables off the path, so a project's own `agents/` folder is not taken for the
// OpenAI Agents SDK. It prints one line of JSON. Its output is untrusted (a folder from anywhere can hold any
// interpreter), so parseProbe reads it strictly and keeps only what it expects. tools/check-kernel-probe.mjs runs the
// script against ak-py's own environment.
//
// This module imports nothing, so the check script can load it as it is.

/**
 * The module each framework adapter in ak-py/src/agentkernel/framework/<name>/ imports from its framework package
 * (`from google.adk.runners import Runner`, `from agents import Agent`, ...), by the catalog's framework name.
 */
export const FRAMEWORK_MODULES: Readonly<Record<string, string>> = {
	adk: "google.adk",
	claude: "claude_agent_sdk",
	crewai: "crewai",
	langgraph: "langgraph",
	maf: "agent_framework",
	openai: "agents",
	pydanticai: "pydantic_ai",
	smolagents: "smolagents",
};

/** The script the project's interpreter runs with `-I -c`: one line of JSON, `{ version, python, frameworks }`. */
export const PROBE_SCRIPT = [
	"import importlib.metadata as metadata, importlib.util as util, json, sys",
	"def found(name):",
	"    try:",
	"        return util.find_spec(name) is not None",
	"    except Exception:",
	"        return False",
	"try:",
	'    version = metadata.version("agentkernel")',
	"except Exception:",
	"    version = None",
	`modules = ${JSON.stringify(FRAMEWORK_MODULES)}`,
	'python = "%d.%d.%d" % tuple(sys.version_info[:3])',
	"frameworks = [name for name, module in modules.items() if found(module)]",
	'print(json.dumps({"version": version, "python": python, "frameworks": frameworks}))',
].join("\n");

/** What the probe found: agentkernel's version (absent when it is not installed), Python's, and the frameworks. */
export interface ProbeAnswer {
	version?: string;
	python: string;
	frameworks: string[];
}

const MAX_TEXT = 64;

const isText = (value: unknown): value is string =>
	typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT;

/**
 * Reads the probe's answer from the interpreter's stdout: the last line that is not blank, as JSON of the expected
 * shape. Anything else (nothing, a traceback, another shape, overlong text) answers undefined. Only the eight known
 * framework names are kept, each once, in the order printed.
 */
export function parseProbe(stdout: string): ProbeAnswer | undefined {
	const line = stdout
		.split("\n")
		.map((text) => text.trim())
		.filter((text) => text !== "")
		.at(-1);
	if (line === undefined) return undefined;
	let raw: unknown;
	try {
		raw = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (typeof raw !== "object" || raw === null || Array.isArray(raw))
		return undefined;
	const { version, python, frameworks } = raw as Record<string, unknown>;
	if (!isText(python) || !Array.isArray(frameworks)) return undefined;
	if (version !== null && version !== undefined && !isText(version))
		return undefined;
	const known = Object.keys(FRAMEWORK_MODULES);
	const names = [
		...new Set(
			frameworks.filter(
				(name): name is string =>
					typeof name === "string" && known.includes(name),
			),
		),
	];
	return {
		...(typeof version === "string" ? { version } : {}),
		python,
		frameworks: names,
	};
}
