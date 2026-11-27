// toolPath: the PATH every command the Studio runs is given (P2-plan ruling 14). It is the app's own PATH, then
// `~/.local/bin` and `~/.cargo/bin` when they exist (where uv and other tools install themselves, and which an app
// started from the desktop often lacks), with repeats and empty entries removed. CommandRunner asks for it on every
// run, so a tool installed while the app runs is found. Asking the login shell for its environment (needed on
// macOS) is deferred to the re-entry point. Everything is passed in, so the tests are hermetic.
import { posix, win32 } from "node:path";

export interface ToolPathOptions {
	/** The app's own PATH, as it was started. */
	path: string | undefined;
	/** The person's home folder. */
	home: string;
	platform: NodeJS.Platform;
	/** Whether `dir` is an existing folder. */
	isDirectory: (dir: string) => boolean;
}

/** The folders under the home folder where tools install themselves, in the order they are added. */
const HOME_TOOL_FOLDERS = [
	[".local", "bin"],
	[".cargo", "bin"],
] as const;

export function toolPath(options: ToolPathOptions): string {
	const windows = options.platform === "win32";
	const path = windows ? win32 : posix;
	const extra = HOME_TOOL_FOLDERS.map((parts) =>
		path.join(options.home, ...parts),
	).filter((dir) => options.isDirectory(dir));
	const seen = new Set<string>();
	const entries: string[] = [];
	for (const entry of [
		...(options.path ?? "").split(path.delimiter),
		...extra,
	]) {
		// Windows paths are compared without case, as Windows does.
		const key = windows ? entry.toLowerCase() : entry;
		if (entry === "" || seen.has(key)) continue;
		seen.add(key);
		entries.push(entry);
	}
	return entries.join(path.delimiter);
}
