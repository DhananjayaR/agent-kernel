// PLACEHOLDERS, until P2 Task 5 brings the real ports (NodeProcessLauncher, NodeProjectFs, the chokidar watcher).
// createCore needs a launcher, a ProjectFs factory and a watcher; the desktop has none yet, so registerServices
// passes these. Building them, and passing them, does nothing; using one fails loudly, so no feature can seem to
// work on the desktop without the real port. Task 5 deletes this file. Nothing calls them in Task 1: no service
// launches, opens a project's files or watches before Tasks 4, 8 and 10. `placeholderToolPath` is the one that
// works: the app's own PATH, until Task 5's toolPath adds where uv installs itself (ruling 14).
import type { ProcessLauncher, ProjectFs, Watcher } from "@ak-studio/runtime";

const NOT_YET = "not available until P2 Task 5 (the desktop's real ports)";

function unavailable(port: string): Error {
	return new Error(`${port} is ${NOT_YET}`);
}

/** The PATH commands are given until Task 5: the app's own, as it was started. */
export const placeholderToolPath = (): string => process.env.PATH ?? "";

/** A ProcessLauncher whose every launch rejects. */
export const unavailableLauncher: ProcessLauncher = {
	launch: () => Promise.reject(unavailable("ProcessLauncher")),
};

/** A ProjectFs factory that throws when called (ProjectService calls it when it opens a project). */
export const unavailableProjectFs = (_root: string): ProjectFs => {
	throw unavailable("ProjectFs");
};

/** A Watcher that throws when asked to watch. */
export const unavailableWatcher: Watcher = {
	watch: () => {
		throw unavailable("Watcher");
	},
};
