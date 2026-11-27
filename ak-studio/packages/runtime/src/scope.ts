// ProjectScopes: one scope per open project. Anything that belongs to a project (a job, a session, a watcher)
// registers a disposer on the project's scope, so closing the project stops all of it. `require` is how a
// handler refuses an operation for a project that is not open (`project.notOpen`). Each scope holds the project's
// own ProjectFs (P2-plan ruling 6; handlers read `scopes.require(projectId).fs`), never shared with another open
// project, and its `readOnly` flag, which KernelService sets for a project below the version floor (P2 Task 9).
// Read-only is enforced here, in one place (ruling 11): `scope.fs` is a guard over the ProjectFs the scope was opened
// with, and while the flag is set every write through it fails with `project.readOnly`; reads, lists and checks go
// through. A later operation that changes the project another way (a command, P4's `uv add`) checks the same flag.
// ProjectService opens and closes scopes.
import {
	ERROR_CODES,
	type ProjectId,
	type Revision,
	StudioFailure,
} from "@ak-studio/contract";
import { defaultLog, type Log, maskedLog } from "./host";
import type {
	FileSnapshot,
	FsEntry,
	FsStat,
	ProjectFs,
} from "./ports/projectFs";
import { SecretMasker } from "./secrets";
import { strings } from "./strings";

/** Stops something a project owns. May be async; disposal waits for it. */
export type Disposer = () => void | Promise<void>;

export interface ProjectScopeOptions {
	/** The project's folder. */
	root: string;
	/** The project's own ProjectFs, rooted at `root` (built by the host's factory). */
	fs: ProjectFs;
}

/**
 * The scope's ProjectFs: every call goes to the one the scope was opened with, except a write while the scope is
 * read-only, which fails with `project.readOnly` and touches nothing. A plain delegating object, not a Proxy (the
 * wrapped ProjectFs keeps private fields).
 */
class ScopeFs implements ProjectFs {
	readonly #inner: ProjectFs;
	readonly #readOnly: () => boolean;

	constructor(inner: ProjectFs, readOnly: () => boolean) {
		this.#inner = inner;
		this.#readOnly = readOnly;
	}

	get root(): string {
		return this.#inner.root;
	}

	/** Whether this guard is over `fs`. */
	isOver(fs: ProjectFs): boolean {
		return this.#inner === fs;
	}

	read(path: string): Promise<FileSnapshot> {
		return this.#inner.read(path);
	}

	async write(
		path: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }> {
		if (this.#readOnly()) {
			throw new StudioFailure({
				code: ERROR_CODES.projectReadOnly,
				message: strings.projectReadOnly,
				file: path,
			});
		}
		return this.#inner.write(path, content, baseRevision);
	}

	list(path: string): Promise<FsEntry[]> {
		return this.#inner.list(path);
	}

	exists(path: string): Promise<boolean> {
		return this.#inner.exists(path);
	}

	stat(path: string): Promise<FsStat> {
		return this.#inner.stat(path);
	}
}

export interface DisposeOptions {
	/** Once this settles, disposal stops waiting for a disposer that has not finished. */
	deadline?: Promise<unknown>;
}

export class ProjectScope {
	readonly projectId: ProjectId;
	readonly root: string;
	/**
	 * The only way a service touches this project's files: the ProjectFs the scope was opened with, behind the
	 * read-only guard.
	 */
	readonly fs: ProjectFs;
	/** True when the project is open read-only (below the version floor; KernelService sets it). Writes fail then. */
	readOnly = false;
	readonly #fs: ScopeFs;
	readonly #log: Log;
	readonly #disposers = new Set<Disposer>();
	#disposing: Promise<void> | undefined;

	constructor(projectId: ProjectId, options: ProjectScopeOptions, log: Log) {
		this.projectId = projectId;
		this.root = options.root;
		this.#fs = new ScopeFs(options.fs, () => this.readOnly);
		this.fs = this.#fs;
		this.#log = log;
	}

	/** Whether this scope was opened with `fs` (its `fs` is a guard over it). */
	holds(fs: ProjectFs): boolean {
		return this.#fs.isOver(fs);
	}

	get disposed(): boolean {
		return this.#disposing !== undefined;
	}

	/**
	 * Registers `fn` to run when the scope is disposed; answers the function that unregisters it (call it when
	 * the thing stops by itself). On a scope already disposed, `fn` runs at once.
	 */
	onDispose(fn: Disposer): () => void {
		if (this.#disposing) {
			void this.#run(fn);
			return () => {};
		}
		this.#disposers.add(fn);
		return () => {
			this.#disposers.delete(fn);
		};
	}

	/**
	 * Runs every disposer once, newest first, each after the previous one finishes. A disposer that fails is
	 * logged and the rest still run. Once `deadline` settles (closing a project waits QUIT_WAIT_MS at most), a
	 * disposer still running is no longer waited for, and the rest start at once: a job that never ends cannot keep
	 * the project's watch or sessions alive. A second call answers the same promise.
	 */
	dispose(options: DisposeOptions = {}): Promise<void> {
		this.#disposing ??= (async () => {
			const disposers = [...this.#disposers].reverse();
			this.#disposers.clear();
			const passed = options.deadline?.then(
				() => {},
				() => {},
			);
			for (const fn of disposers) {
				const running = this.#run(fn);
				await (passed ? Promise.race([running, passed]) : running);
			}
		})();
		return this.#disposing;
	}

	async #run(fn: Disposer): Promise<void> {
		try {
			await fn();
		} catch (err) {
			this.#log(
				`disposing project ${this.projectId} failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}
}

export interface ProjectScopesOptions {
	log?: Log;
	/** Masks the log line for a failing disposer (pass `registry.masker`). Defaults to one that knows none. */
	masker?: SecretMasker;
}

export class ProjectScopes {
	readonly #scopes = new Map<ProjectId, ProjectScope>();
	readonly #log: Log;

	constructor(options: ProjectScopesOptions = {}) {
		this.#log = maskedLog(
			options.log ?? defaultLog,
			options.masker ?? new SecretMasker(),
		);
	}

	/**
	 * Opens the project's scope. Throws (a bug in the caller) if the project is already open, or if its ProjectFs
	 * belongs to another open project.
	 */
	open(projectId: ProjectId, options: ProjectScopeOptions): ProjectScope {
		if (this.#scopes.has(projectId)) {
			throw new Error(`project ${projectId} is already open`);
		}
		for (const scope of this.#scopes.values()) {
			if (scope.holds(options.fs)) {
				throw new Error(
					`the ProjectFs for ${projectId} already belongs to project ${scope.projectId}`,
				);
			}
		}
		const scope = new ProjectScope(projectId, options, this.#log);
		this.#scopes.set(projectId, scope);
		return scope;
	}

	get(projectId: ProjectId): ProjectScope | undefined {
		return this.#scopes.get(projectId);
	}

	/** The project's scope; throws a `project.notOpen` StudioFailure if it is not open. */
	require(projectId: ProjectId): ProjectScope {
		const scope = this.#scopes.get(projectId);
		if (!scope) {
			throw new StudioFailure({
				code: ERROR_CODES.projectNotOpen,
				message: strings.projectNotOpen,
				detail: projectId,
			});
		}
		return scope;
	}

	/**
	 * Closes the project: it is no longer open from this call on, and its scope is disposed (waiting for each
	 * disposer until `options.deadline` settles, when given).
	 */
	close(projectId: ProjectId, options: DisposeOptions = {}): Promise<void> {
		const scope = this.#scopes.get(projectId);
		if (!scope) return Promise.resolve();
		this.#scopes.delete(projectId);
		return scope.dispose(options);
	}

	/** Closes every open project, the most recently opened first. */
	async closeAll(): Promise<void> {
		for (const projectId of [...this.#scopes.keys()].reverse()) {
			await this.close(projectId);
		}
	}
}
