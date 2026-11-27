// ChokidarWatcher: the desktop's Watcher (P2-plan ruling 13), on chokidar (pure JavaScript, no native code). It
// watches a project folder and hands the services the changed paths, relative to the root with "/" separators,
// debounced: 300 ms after the last change, or at most WATCH_MAX_WAIT_MS after the first while changes keep coming,
// without repeats. The spec's ignore list applies at any depth (`.venv/`, `.git/`, `node_modules/`, `.terraform/`,
// `.akstudio/runs/`), except that `.git/HEAD` is let through so the branch stays right; the `.git` folder itself is
// watched for that reason. A ProjectFs write's temporary file is left out too. Links are not followed out of the
// folder. Errors (a folder the app may not read) are passed to `onError` and never end the app.
import { basename, relative, sep } from "node:path";
import type { Watcher } from "@ak-studio/runtime";
import { type FSWatcher, watch } from "chokidar";
import { TEMPORARY_FILE_SUFFIX } from "./NodeProjectFs";

/** How long the watcher waits after the last change before it hands the batch over. */
export const WATCH_DEBOUNCE_MS = 300;
/** The longest a batch is held while changes keep coming (a log being written). */
export const WATCH_MAX_WAIT_MS = 1000;

/** Folders whose contents are never reported, at any depth. */
const IGNORED_FOLDERS = new Set([".venv", "node_modules", ".terraform"]);

/** Whether a path relative to the root ("/" separators) is left out. */
export function isIgnored(path: string): boolean {
	const parts = path.split("/");
	if (basename(path).endsWith(TEMPORARY_FILE_SUFFIX)) return true;
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i];
		if (part !== undefined && IGNORED_FOLDERS.has(part)) return true;
		if (part === ".akstudio" && parts[i + 1] === "runs") return true;
		if (part === ".git") {
			// The folder itself is watched, so HEAD is seen; HEAD is the only thing in it reported.
			const rest = parts.slice(i + 1);
			return !(rest.length === 0 || (rest.length === 1 && rest[0] === "HEAD"));
		}
	}
	return false;
}

/** Collects paths and hands them over once, debounced. */
export class PathBatcher {
	readonly #flush: (paths: string[]) => void;
	readonly #paths = new Set<string>();
	#timer: ReturnType<typeof setTimeout> | undefined;
	#first = 0;
	#stopped = false;

	constructor(flush: (paths: string[]) => void) {
		this.#flush = flush;
	}

	add(path: string): void {
		if (this.#stopped) return;
		if (this.#paths.size === 0) this.#first = Date.now();
		this.#paths.add(path);
		if (this.#timer) clearTimeout(this.#timer);
		const wait = Math.min(
			WATCH_DEBOUNCE_MS,
			Math.max(0, this.#first + WATCH_MAX_WAIT_MS - Date.now()),
		);
		this.#timer = setTimeout(() => this.#hand(), wait);
	}

	stop(): void {
		this.#stopped = true;
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#paths.clear();
	}

	#hand(): void {
		this.#timer = undefined;
		const paths = [...this.#paths];
		this.#paths.clear();
		if (paths.length > 0) this.#flush(paths);
	}
}

export interface ChokidarWatcherOptions {
	/** Where a watching error goes (masked by the caller if it logs it). Defaults to dropping it. */
	onError?: (error: unknown) => void;
	/** Called once a watch has read the folder: from then on, every change is reported. */
	onReady?: (root: string) => void;
}

export class ChokidarWatcher implements Watcher {
	readonly #options: ChokidarWatcherOptions;

	constructor(options: ChokidarWatcherOptions = {}) {
		this.#options = options;
	}

	watch(root: string, onChange: (paths: string[]) => void): () => void {
		const toKey = (path: string): string =>
			relative(root, path).split(sep).join("/");
		const batcher = new PathBatcher(onChange);
		const watcher: FSWatcher = watch(root, {
			ignoreInitial: true,
			followSymlinks: false,
			ignorePermissionErrors: true,
			ignored: (path: string) => {
				const key = toKey(path);
				return key !== "" && !key.startsWith("..") && isIgnored(key);
			},
		});
		watcher.on("all", (_event, path) => {
			const key = toKey(path);
			if (key === "" || key === ".git" || isIgnored(key)) return;
			batcher.add(key);
		});
		watcher.on("error", (error) => this.#options.onError?.(error));
		watcher.on("ready", () => this.#options.onReady?.(root));
		let stopped = false;
		return () => {
			if (stopped) return;
			stopped = true;
			batcher.stop();
			watcher.close().catch((error) => this.#options.onError?.(error));
		};
	}
}
