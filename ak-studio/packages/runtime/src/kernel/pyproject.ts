// The project's own `agentkernel` line (P2 spec 2.4, the third version source; ruling 12): `pyproject.toml` is parsed
// with smol-toml, and the line itself (a PEP 508 requirement) by our own small reader. Only `[project].dependencies`
// is read: a dependency group (`dev = ["agentkernel[test]..."]`) is not what the project runs on. Pure functions over
// text; KernelService reads the file through the scope's ProjectFs.
import { parse } from "smol-toml";

/** The project's `agentkernel` requirement: its extras in their order, its version specifier, and the line itself. */
export interface Dependency {
	extras: string[];
	/** The version specifier, spaces removed (`">=0.10.2,<0.11"`); empty for none or a direct URL. */
	specifier: string;
	/** The requirement as `pyproject.toml` writes it. */
	line: string;
}

/** `pyproject.toml` (or `uv.lock`) is not valid TOML. */
export class PyprojectUnreadableError extends Error {
	constructor(cause: unknown) {
		super(
			`not valid TOML: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
		this.name = "PyprojectUnreadableError";
	}
}

/** A requirement's parts, as PEP 508 writes them: `name[extra,...] specifier ; marker`, or `name @ url`. */
export interface Requirement {
	name: string;
	extras: string[];
	specifier: string;
	marker: string | undefined;
}

const REQUIREMENT =
	/^\s*([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)\s*(?:\[([^\]]*)\])?\s*(.*)$/s;

/** Reads one PEP 508 requirement, or answers undefined when the text does not start with a project name. */
export function parseRequirement(line: string): Requirement | undefined {
	const m = REQUIREMENT.exec(line);
	if (m === null) return undefined;
	const [, name = "", rawExtras, rest = ""] = m;
	const semicolon = rest.indexOf(";");
	const before = (semicolon === -1 ? rest : rest.slice(0, semicolon)).trim();
	const marker =
		semicolon === -1
			? undefined
			: rest.slice(semicolon + 1).trim() || undefined;
	const extras = (rawExtras ?? "")
		.split(",")
		.map((extra) => extra.trim())
		.filter((extra) => extra !== "");
	// `name @ url` installs from an address: it has no version specifier.
	const specifier = before.startsWith("@")
		? ""
		: before.replace(/^\(|\)$/g, "").replace(/\s+/g, "");
	return { name, extras, specifier, marker };
}

/** A project name as PEP 503 compares it: lower case, each run of `-`, `_` and `.` one `-`. */
export function normaliseName(name: string): string {
	return name.toLowerCase().replace(/[-_.]+/g, "-");
}

/** Parses TOML text, throwing PyprojectUnreadableError when it is not valid TOML. */
export function parseToml(text: string): Record<string, unknown> {
	try {
		return parse(text) as Record<string, unknown>;
	} catch (err) {
		throw new PyprojectUnreadableError(err);
	}
}

/**
 * The project's `agentkernel` line in `[project].dependencies` (the first, if it is listed twice), or undefined when
 * it is not there. Throws PyprojectUnreadableError for text that is not valid TOML.
 */
export function readDependency(pyprojectText: string): Dependency | undefined {
	const project = parseToml(pyprojectText).project;
	if (typeof project !== "object" || project === null) return undefined;
	const dependencies = (project as { dependencies?: unknown }).dependencies;
	if (!Array.isArray(dependencies)) return undefined;
	for (const line of dependencies) {
		if (typeof line !== "string") continue;
		const requirement = parseRequirement(line);
		if (requirement && normaliseName(requirement.name) === "agentkernel") {
			return {
				extras: requirement.extras,
				specifier: requirement.specifier,
				line,
			};
		}
	}
	return undefined;
}
