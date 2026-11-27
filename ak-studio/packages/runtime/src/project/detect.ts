// detectProject: is a folder an OAK project, and which of the spec's signals said so (P2 spec 2.3, P2-plan Task 8)?
// The signals, tried in the spec's order: `pyproject.toml` depends on `agentkernel` (`dependency`); `config.yaml`
// and `app.py` are at the top level (`configAndApp`); `config.yaml` and a top-level Python file that imports
// `agentkernel` (`configAndModule`, the team's signal from brief 02). A folder that is none of these is a Python
// project without OAK, an empty folder (nothing in it but hidden entries such as `.git`) or something else.
//
// Detection only reads, through the folder's ProjectFs: it never runs a process and never writes. It reads the top
// level only, `pyproject.toml` and at most MAX_MODULE_FILES top-level Python files in name order, and never a file
// over MAX_MODULE_BYTES (its size is asked first). A file it may not read, that went away while it looked, or that
// is a link leading outside the folder is skipped. A folder that is not there fails with `project.notFound`; one it
// may not list with `project.unreadable`.
//
// The dependency is found by text, not by a TOML parser (smol-toml arrives with KernelService in P2 Task 9): a
// quoted requirement whose name is `agentkernel` (case-insensitive, as Python package names are), anywhere a list
// of requirements can hold one (`[project].dependencies`, optional dependencies, dependency groups), comments left
// out. A `key = "agentkernel"` assignment (the project's own name) is not a dependency.
import {
	ERROR_CODES,
	isStudioFailure,
	type ProjectSignal,
	StudioFailure,
} from "@ak-studio/contract";
import {
	type FsEntry,
	type ProjectFs,
	UnreadablePathError,
} from "../ports/projectFs";
import { projectStrings } from "./strings";

/** What a folder is. */
export type Detection =
	| { kind: "oak"; signal: ProjectSignal }
	| { kind: "python" }
	| { kind: "empty" }
	| { kind: "other" };

/** The most top-level Python files the third signal reads. */
export const MAX_MODULE_FILES = 50;

/** The largest file detection reads, in bytes (a larger one is skipped unread). */
export const MAX_MODULE_BYTES = 256 * 1024;

/** Top-level files that make a folder a Python project, beside any `.py` file. */
const PYTHON_MARKERS = new Set([
	"pyproject.toml",
	"setup.py",
	"setup.cfg",
	"requirements.txt",
	"Pipfile",
	"uv.lock",
]);

/** A quoted string on one line (TOML's basic or literal string; the other quote may appear inside). */
const QUOTED = /"([^"\n]*)"|'([^'\n]*)'/g;

/** A PEP 508 requirement whose name is agentkernel: the name, then extras, a version, a marker, a URL or nothing. */
const AGENTKERNEL_REQUIREMENT = /^\s*agentkernel\s*(?:[[<>=!~;@(]|$)/i;

/** An import of agentkernel at the start of a line: `import agentkernel[.x]` or `from agentkernel[.x] import ...`. */
const AGENTKERNEL_IMPORT = /^[ \t]*(?:import|from)[ \t]+agentkernel(?![\w])/m;

/** Whether `pyproject.toml`'s text lists `agentkernel` as a requirement. */
export function dependsOnAgentkernel(pyprojectText: string): boolean {
	for (const raw of pyprojectText.split(/\r?\n/)) {
		const line = withoutComment(raw);
		for (const match of line.matchAll(QUOTED)) {
			const before = line.slice(0, match.index);
			// `name = "agentkernel"` is the project's own name, not one of its requirements.
			if (/=\s*$/.test(before)) continue;
			if (AGENTKERNEL_REQUIREMENT.test(match[1] ?? match[2] ?? "")) return true;
		}
	}
	return false;
}

/** Whether a Python file's text imports agentkernel at the start of a line. */
export function importsAgentkernel(pythonText: string): boolean {
	return AGENTKERNEL_IMPORT.test(pythonText);
}

/** The line up to a `#` that is outside quotes (TOML's comment). */
function withoutComment(line: string): string {
	let quote: string | undefined;
	for (let i = 0; i < line.length; i += 1) {
		const c = line[i];
		if (quote) {
			if (c === quote) quote = undefined;
		} else if (c === '"' || c === "'") quote = c;
		else if (c === "#") return line.slice(0, i);
	}
	return line;
}

/**
 * What the folder `fs` is rooted at is. Reads only (never runs a process, never writes); `signal` stops it between
 * reads (it rejects with the signal's reason). Fails with `project.notFound` or `project.unreadable` (a
 * StudioFailure whose detail is the folder).
 */
export async function detectProject(
	fs: ProjectFs,
	signal?: AbortSignal,
): Promise<Detection> {
	signal?.throwIfAborted();
	const entries = await listRoot(fs);
	const files = new Set(
		entries.filter((e) => e.kind === "file").map((e) => e.name),
	);

	if (files.has("pyproject.toml")) {
		const text = await readBounded(fs, "pyproject.toml", signal);
		if (text !== undefined && dependsOnAgentkernel(text)) {
			return { kind: "oak", signal: "dependency" };
		}
	}
	if (files.has("config.yaml") && files.has("app.py")) {
		return { kind: "oak", signal: "configAndApp" };
	}
	// The list is sorted by name, so the files read are the first MAX_MODULE_FILES by name.
	const modules = entries
		.filter((e) => e.kind === "file" && e.name.endsWith(".py"))
		.map((e) => e.name);
	if (files.has("config.yaml")) {
		for (const name of modules.slice(0, MAX_MODULE_FILES)) {
			const text = await readBounded(fs, name, signal);
			if (text !== undefined && importsAgentkernel(text)) {
				return { kind: "oak", signal: "configAndModule" };
			}
		}
	}
	if (modules.length > 0 || [...files].some((n) => PYTHON_MARKERS.has(n))) {
		return { kind: "python" };
	}
	if (entries.every((e) => e.name.startsWith("."))) return { kind: "empty" };
	return { kind: "other" };
}

/** The folder's top-level entries; a folder that is not there or cannot be listed fails with the project's code. */
async function listRoot(fs: ProjectFs): Promise<FsEntry[]> {
	try {
		return await fs.list("");
	} catch (err) {
		if (err instanceof UnreadablePathError) {
			throw new StudioFailure({
				code: ERROR_CODES.projectUnreadable,
				message: projectStrings.unreadable,
				detail: fs.root,
			});
		}
		if (isStudioFailure(err) && err.error.code === ERROR_CODES.fileNotFound) {
			throw new StudioFailure({
				code: ERROR_CODES.projectNotFound,
				message: projectStrings.notFound,
				detail: fs.root,
			});
		}
		throw err;
	}
}

/**
 * A top-level file's text, or undefined when it is over MAX_MODULE_BYTES (asked before it is read, and checked
 * again after, in case it grew), cannot be read, went away, or is a link that leads outside the folder (the port
 * refuses it, so nothing outside is read).
 */
async function readBounded(
	fs: ProjectFs,
	path: string,
	signal: AbortSignal | undefined,
): Promise<string | undefined> {
	signal?.throwIfAborted();
	try {
		const { kind, size } = await fs.stat(path);
		if (kind !== "file" || size > MAX_MODULE_BYTES) return undefined;
		signal?.throwIfAborted();
		const { content } = await fs.read(path);
		if (new TextEncoder().encode(content).length > MAX_MODULE_BYTES) {
			return undefined;
		}
		return content;
	} catch (err) {
		if (err instanceof UnreadablePathError) return undefined;
		if (
			isStudioFailure(err) &&
			(err.error.code === ERROR_CODES.fileNotFound ||
				err.error.code === ERROR_CODES.fileOutsideProject)
		) {
			return undefined;
		}
		throw err;
	}
}
