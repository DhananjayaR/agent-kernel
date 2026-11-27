// resolveExecutable: finds a tool by its bare name on a search path, as NodeProcessLauncher does before it starts
// anything (P2 Task 5). The first entry holding the name wins; on Windows each PATHEXT ending (`.exe`, `.cmd`, ...)
// is tried in turn on every entry. Empty and relative entries are skipped: they would be searched from the working
// folder, which is the project's, so a folder from an untrusted source could put a tool of its own first. A name
// with a path separator is refused (a path is not a name); the launcher runs an absolute path as it is and never
// calls this for one. The platform and the file check are passed in, so Windows and macOS run in unit tests.
import { posix, win32 } from "node:path";

export interface ResolveExecutableOptions {
	/** The search path: PATH as the process will get it. */
	path: string | undefined;
	/** Windows only: the endings to try, as PATHEXT holds them (`.EXE;.CMD`). Defaults to `.exe` and `.cmd`. */
	pathExt?: string | undefined;
	platform: NodeJS.Platform;
	/** Whether `file` is an executable file. */
	exists: (file: string) => Promise<boolean>;
}

const DEFAULT_PATH_EXT = [".exe", ".cmd"];

/** The full path of the first match on the search path, or undefined when no entry holds the name. */
export async function resolveExecutable(
	name: string,
	options: ResolveExecutableOptions,
): Promise<string | undefined> {
	const windows = options.platform === "win32";
	if (name === "") throw new Error("an executable's name is empty");
	if (name.includes("/") || (windows && name.includes("\\"))) {
		throw new Error(
			`"${name}" contains a path separator: pass a bare name to look up, or an absolute path`,
		);
	}
	const path = windows ? win32 : posix;
	const entries = (options.path ?? "")
		.split(path.delimiter)
		.filter((entry) => entry !== "" && path.isAbsolute(entry));
	const candidates = windows ? windowsNames(name, options.pathExt) : [name];
	for (const entry of entries) {
		for (const candidate of candidates) {
			const file = path.join(entry, candidate);
			if (await options.exists(file)) return file;
		}
	}
	return undefined;
}

/** The names to try on Windows: the name as it is when it already has one of the endings, then each ending added. */
function windowsNames(name: string, pathExt: string | undefined): string[] {
	const endings = pathExt
		? pathExt
				.split(";")
				.filter((ending) => ending !== "")
				.map((ending) => ending.toLowerCase())
		: DEFAULT_PATH_EXT;
	const lower = name.toLowerCase();
	const hasEnding = endings.some((ending) => lower.endsWith(ending));
	return [...(hasEnding ? [name] : []), ...endings.map((e) => name + e)];
}
