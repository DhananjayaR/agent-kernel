// In-memory fakes of the ports, for tests and for the browser's mock transport (Task 7), which runs the
// runtime's real services over them. They keep the ports' rules (FakeProjectFs refuses paths outside the root
// and stale writes) so a service tested against them behaves the same against the desktop's Node versions.
import type { JobId, JobState, Revision } from "@ak-studio/contract";
import type { Clock } from "./clock";
import type { JobRecord, JobRecordStore } from "./jobRecordStore";
import type {
	LaunchOutputChannel,
	LaunchRequest,
	LaunchResult,
	ProcessLauncher,
} from "./processLauncher";
import {
	FileChangedOnDiskFailure,
	type FileSnapshot,
	type FsEntry,
	type FsStat,
	fileNotFound,
	outsideProject,
	type ProjectFs,
	UnreadablePathError,
} from "./projectFs";
import type { RecentEntry, RecentStore } from "./recentStore";
import type { Watcher } from "./watcher";

// ---- Revisions ----

/**
 * A content hash in the contract's Revision format (64 hex digits), in plain JavaScript: eight seeded FNV-1a
 * lanes. Not SHA-256 and not for security; only equal content gives equal revisions, as the real one does.
 */
export function fakeRevision(content: string): Revision {
	let out = "";
	for (let lane = 0; lane < 8; lane++) {
		let h = (0x811c9dc5 ^ Math.imul(lane + 1, 0x9e3779b1)) >>> 0;
		for (let i = 0; i < content.length; i++) {
			h ^= content.charCodeAt(i);
			h = Math.imul(h, 0x01000193);
		}
		h ^= content.length;
		h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
		h ^= h >>> 13;
		out += (h >>> 0).toString(16).padStart(8, "0");
	}
	return out;
}

// ---- ProjectFs ----

const SEPARATORS = /[\\/]+/;

function isAbsolute(path: string): boolean {
	return /^[\\/]/.test(path) || /^[A-Za-z]:/.test(path);
}

/** Resolves "." and ".." in `parts`; undefined if ".." climbs above the first part. */
function normalize(parts: string[]): string[] | undefined {
	const out: string[] = [];
	for (const part of parts) {
		if (part === "" || part === ".") continue;
		if (part === "..") {
			if (out.length === 0) return undefined;
			out.pop();
		} else out.push(part);
	}
	return out;
}

/** `path`'s parts relative to `root` (none for the root itself), or undefined when it resolves outside it. */
function partsInRoot(root: string, path: string): string[] | undefined {
	const rootParts = normalize(root.split(SEPARATORS)) ?? [];
	if (!isAbsolute(path)) return normalize(path.split(SEPARATORS));
	const absolute = normalize(path.split(SEPARATORS));
	if (!absolute || absolute.length < rootParts.length) return undefined;
	if (rootParts.some((part, i) => absolute[i] !== part)) return undefined;
	return absolute.slice(rootParts.length);
}

/** `path` as a normalised path relative to `root`, or undefined when it resolves outside it (or to it). */
export function resolveInRoot(root: string, path: string): string | undefined {
	const parts = partsInRoot(root, path);
	if (!parts || parts.length === 0) return undefined;
	return parts.join("/");
}

/**
 * A project folder in memory: files by path relative to `root`. Folders are implied by the files under them (an
 * empty project lists nothing). `setUnreadable` makes a path, and everything under it, fail to read or list;
 * `setMissing` takes the whole folder away, as a folder moved or deleted on disk.
 */
export class FakeProjectFs implements ProjectFs {
	readonly root: string;
	readonly #files = new Map<string, string>();
	/** Unreadable paths relative to the root; "" is the root itself. */
	readonly #unreadable = new Set<string>();
	/** The folder itself is not there (`setMissing`): nothing exists, nothing reads or lists. */
	#missing = false;

	constructor(root: string, files: Readonly<Record<string, string>> = {}) {
		// A relative root would make every relative path resolve against nothing: a bug in the caller.
		if (!isAbsolute(root)) {
			throw new Error(`FakeProjectFs needs an absolute root, not "${root}"`);
		}
		this.root = root;
		for (const [path, content] of Object.entries(files)) {
			this.setFile(path, content);
		}
	}

	async read(path: string): Promise<FileSnapshot> {
		const key = this.#resolve(path);
		if (this.#missing) throw fileNotFound(key);
		this.#checkReadable(key);
		const content = this.#files.get(key);
		if (content === undefined) throw fileNotFound(key);
		return { content, revision: fakeRevision(content) };
	}

	async write(
		path: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }> {
		const key = this.#resolve(path);
		if (this.#missing) throw fileNotFound(key);
		// No file can be written onto a folder, or under a file: as on disk, file.notFound whatever the base.
		if (this.#isFolder(key) || this.#fileAbove(key)) throw fileNotFound(key);
		const current = this.#files.get(key);
		if (current === undefined && baseRevision !== null) {
			throw fileNotFound(key);
		}
		if (current !== undefined) {
			const revision = fakeRevision(current);
			if (revision !== baseRevision) {
				throw new FileChangedOnDiskFailure(key, {
					content: current,
					revision,
				});
			}
		}
		this.#files.set(key, content);
		return { revision: fakeRevision(content) };
	}

	async list(path: string): Promise<FsEntry[]> {
		const key = this.#resolveAny(path);
		if (this.#missing) throw fileNotFound(key);
		this.#checkReadable(key);
		const prefix = key === "" ? "" : `${key}/`;
		const entries = new Map<string, FsEntry>();
		for (const file of this.#files.keys()) {
			if (!file.startsWith(prefix)) continue;
			const [name = "", ...rest] = file.slice(prefix.length).split("/");
			entries.set(name, { name, kind: rest.length > 0 ? "folder" : "file" });
		}
		if (entries.size === 0 && key !== "") throw fileNotFound(key);
		return [...entries.values()].sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
	}

	async exists(path: string): Promise<boolean> {
		const key = this.#resolveAny(path);
		if (this.#missing) return false;
		if (key === "" || this.#files.has(key)) return true;
		for (const file of this.#files.keys())
			if (file.startsWith(`${key}/`)) return true;
		return false;
	}

	async stat(path: string): Promise<FsStat> {
		const key = this.#resolveAny(path);
		if (this.#missing) throw fileNotFound(key);
		this.#checkReadable(key);
		const content = this.#files.get(key);
		if (content !== undefined) {
			return { kind: "file", size: new TextEncoder().encode(content).length };
		}
		if (key === "" || this.#isFolder(key)) return { kind: "folder", size: 0 };
		throw fileNotFound(key);
	}

	/** Takes the folder away (true), as a folder moved or deleted on disk, or puts it back with its files (false). */
	setMissing(missing = true): void {
		this.#missing = missing;
	}

	/** From now on, reading or listing `path` (or anything under it) fails with UnreadablePathError. */
	setUnreadable(path: string): void {
		this.#unreadable.add(this.#resolveAny(path));
	}

	/** Changes a file as something outside the app would (no revision check). */
	setFile(path: string, content: string): void {
		this.#files.set(this.#resolve(path), content);
	}

	/** Removes a file as something outside the app would. */
	deleteFile(path: string): void {
		this.#files.delete(this.#resolve(path));
	}

	/** Every file, by path relative to the root. */
	snapshot(): Record<string, string> {
		return Object.fromEntries(this.#files);
	}

	#resolve(path: string): string {
		const key = resolveInRoot(this.root, path);
		if (key === undefined) throw outsideProject(path);
		return key;
	}

	/** Like #resolve, but the root itself is allowed (as ""). */
	#resolveAny(path: string): string {
		const parts = partsInRoot(this.root, path);
		if (parts === undefined) throw outsideProject(path);
		return parts.join("/");
	}

	/** Whether `key` is a folder: some file is under it. */
	#isFolder(key: string): boolean {
		for (const file of this.#files.keys())
			if (file.startsWith(`${key}/`)) return true;
		return false;
	}

	/** Whether a folder of `key`'s path is a file. */
	#fileAbove(key: string): boolean {
		const parts = key.split("/");
		for (let i = 1; i < parts.length; i++)
			if (this.#files.has(parts.slice(0, i).join("/"))) return true;
		return false;
	}

	#checkReadable(key: string): void {
		for (const path of this.#unreadable) {
			if (path === "" || key === path || key.startsWith(`${path}/`)) {
				throw new UnreadablePathError(key);
			}
		}
	}
}

// ---- ProcessLauncher ----

/** What a fake launch does: the output it writes, then how it ends. */
export interface FakeLaunchScript {
	/** The executable is missing: nothing is written and the launch answers `notFound`. */
	notFound?: boolean;
	/** The file the launch reports as resolved (`LaunchResult.executablePath`). */
	executablePath?: string;
	output?: ReadonlyArray<readonly [LaunchOutputChannel, string]>;
	exitCode?: number | null;
	/** After its output the process runs until the signal aborts (a server, a watch). */
	hang?: boolean;
}

/**
 * Starts nothing: answers what `script` says for each request (the script may wait, to hold a launch open). It
 * honours the signal as a real process does: aborted before or while it runs, the launch answers a null exit
 * code. Every request is kept in `calls`; durations are 0.
 */
export class FakeProcessLauncher implements ProcessLauncher {
	readonly calls: LaunchRequest[] = [];
	readonly #script: (
		request: LaunchRequest,
	) => FakeLaunchScript | Promise<FakeLaunchScript>;

	constructor(
		script: (
			request: LaunchRequest,
		) => FakeLaunchScript | Promise<FakeLaunchScript> = () => ({}),
	) {
		this.#script = script;
	}

	async launch(request: LaunchRequest): Promise<LaunchResult> {
		this.calls.push(request);
		const { signal } = request;
		if (signal.aborted) return { exitCode: null, durationMs: 0 };
		const script = await this.#script(request);
		if (signal.aborted) return { exitCode: null, durationMs: 0 };
		if (script.notFound) {
			return { exitCode: null, durationMs: 0, notFound: true };
		}
		for (const [channel, text] of script.output ?? []) {
			request.onOutput?.(channel, text);
		}
		if (script.hang) {
			await new Promise<void>((resolve) => {
				if (signal.aborted) resolve();
				else signal.addEventListener("abort", () => resolve(), { once: true });
			});
		}
		if (signal.aborted) return { exitCode: null, durationMs: 0 };
		return {
			exitCode: script.exitCode === undefined ? 0 : script.exitCode,
			durationMs: 0,
			...(script.executablePath === undefined
				? {}
				: { executablePath: script.executablePath }),
		};
	}
}

// ---- Watcher ----

/** Reports only the changes a test announces with `change`. */
export class FakeWatcher implements Watcher {
	readonly #watches = new Map<string, Set<(paths: string[]) => void>>();

	watch(root: string, onChange: (paths: string[]) => void): () => void {
		let set = this.#watches.get(root);
		if (!set) {
			set = new Set();
			this.#watches.set(root, set);
		}
		set.add(onChange);
		return () => {
			set.delete(onChange);
			if (set.size === 0) this.#watches.delete(root);
		};
	}

	/** Announces that `paths` changed under `root`. */
	change(root: string, paths: string[]): void {
		for (const onChange of [...(this.#watches.get(root) ?? [])]) {
			onChange([...paths]);
		}
	}

	watching(root: string): boolean {
		return this.#watches.has(root);
	}
}

// ---- Clock ----

interface Sleeper {
	at: number;
	wake: () => void;
}

/**
 * A clock that moves only when a test calls `advance`. Each sleep is woken when time reaches it, earliest first;
 * between wakes the woken code runs on (a macrotask), so a sleep it starts then is woken in the same `advance`
 * when it falls inside it. Times are whole milliseconds since the start value. `advance` waits on a real
 * setTimeout(0) between wakes, so do not combine it with `vi.useFakeTimers()` (it would never resolve).
 */
export class FakeClock implements Clock {
	#now: number;
	readonly #sleepers = new Set<Sleeper>();

	constructor(start = 0) {
		this.#now = start;
	}

	now(): number {
		return this.#now;
	}

	sleep(ms: number, signal?: AbortSignal): Promise<void> {
		return new Promise<void>((resolve, reject) => {
			if (signal?.aborted) {
				reject(signal.reason);
				return;
			}
			const onAbort = (): void => {
				this.#sleepers.delete(sleeper);
				reject(signal?.reason);
			};
			const sleeper: Sleeper = {
				at: this.#now + Math.max(0, ms),
				wake: () => {
					signal?.removeEventListener("abort", onAbort);
					resolve();
				},
			};
			this.#sleepers.add(sleeper);
			signal?.addEventListener("abort", onAbort, { once: true });
		});
	}

	/** Moves time on by `ms`, waking every sleep that falls due on the way; resolves once their code has run on. */
	async advance(ms: number): Promise<void> {
		const end = this.#now + ms;
		for (;;) {
			await settle();
			let next: Sleeper | undefined;
			for (const sleeper of this.#sleepers)
				if (sleeper.at <= end && (!next || sleeper.at < next.at))
					next = sleeper;
			if (!next) break;
			this.#sleepers.delete(next);
			this.#now = next.at;
			next.wake();
		}
		this.#now = end;
		await settle();
	}

	/** How many sleeps are waiting. */
	get sleeping(): number {
		return this.#sleepers.size;
	}
}

/** Lets every pending promise callback run (one macrotask). */
function settle(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

// ---- RecentStore ----

/**
 * The recent-projects list in memory. Pass one store's `data` to a new store to model a restart: the list is still
 * there. Writes copy the entries, so a caller's array is never kept.
 */
export class InMemoryRecentStore implements RecentStore {
	readonly data: { entries: RecentEntry[] };

	constructor(data: { entries: RecentEntry[] } = { entries: [] }) {
		this.data = data;
	}

	async read(): Promise<RecentEntry[]> {
		return this.data.entries.map(copyEntry);
	}

	async write(entries: readonly RecentEntry[]): Promise<void> {
		this.data.entries = entries.map(copyEntry);
	}
}

function copyEntry(entry: RecentEntry): RecentEntry {
	return { ...entry, frameworks: [...entry.frameworks] };
}

// ---- JobRecordStore ----

/**
 * Records in a Map. Pass one store's `data` to a new store to model a restart: the unfinished records are
 * still there.
 */
export class InMemoryJobRecordStore implements JobRecordStore {
	readonly data: Map<JobId, JobRecord>;

	constructor(data: Map<JobId, JobRecord> = new Map()) {
		this.data = data;
	}

	async started(record: JobRecord): Promise<void> {
		this.data.set(record.jobId, copy(record));
	}

	async ended(jobId: JobId, _state: JobState): Promise<void> {
		this.data.delete(jobId);
	}

	async unfinished(): Promise<JobRecord[]> {
		return [...this.data.values()]
			.map(copy)
			.sort((a, b) => a.startedAt - b.startedAt);
	}

	async dismiss(jobId: JobId): Promise<boolean> {
		return this.data.delete(jobId);
	}
}

function copy(record: JobRecord): JobRecord {
	return { ...record, commandIds: [...record.commandIds] };
}
