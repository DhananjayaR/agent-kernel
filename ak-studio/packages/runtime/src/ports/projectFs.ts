// The ProjectFs port: the only thing that touches the project's working directory (architecture, "Writing
// files safely"). Every read answers a revision (a content hash); every write carries the revision it was
// edited from, and a stale one fails with `file.changedOnDisk`, whose `current` holds the file's content inside the
// main process only (across the bridge the error carries no content). Paths that resolve outside the project
// folder fail with `file.outsideProject`. A path the app may not read (its permissions) fails with
// UnreadablePathError, a port-level error the service that catches it turns into its own code. A root that is not
// there (moved or deleted, or a file) has nothing in it: `exists("")` answers false, and listing it fails with
// `file.notFound`, which is how ProjectService tells `project.notFound` (P2 Task 8). There is one
// ProjectFs per open project (P2-plan ruling 6): a host passes a factory, `(root) => ProjectFs`, and the scope
// holds the one its project was opened with. The desktop implements it on Node from P2 Task 5; tests and the
// browser's mock use FakeProjectFs.
import { ERROR_CODES, type Revision, StudioFailure } from "@ak-studio/contract";
import { strings } from "../strings";

export interface FileSnapshot {
	content: string;
	revision: Revision;
}

/** What `stat` answers: a file's or folder's kind, and a file's size in bytes (a folder's is 0). */
export interface FsStat {
	kind: "file" | "folder";
	size: number;
}

/** One entry of a folder, as `list` answers it. */
export interface FsEntry {
	name: string;
	kind: "file" | "folder";
}

export interface ProjectFs {
	/** The project folder every path is resolved against. */
	readonly root: string;
	/** Reads a file: a path relative to the root, or an absolute path inside it. */
	read(path: string): Promise<FileSnapshot>;
	/**
	 * Writes a file if its current revision is `baseRevision`; `null` creates a file that must not exist yet.
	 * Answers the new revision.
	 */
	write(
		path: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }>;
	/**
	 * A folder's entries, sorted by name: a path relative to the root (`""` or `"."` for the root itself), or an
	 * absolute path inside it. A missing folder, or a file, fails with `file.notFound`.
	 */
	list(path: string): Promise<FsEntry[]>;
	/** Whether a file or folder exists at the path (the root does, unless it was moved or deleted). */
	exists(path: string): Promise<boolean>;
	/**
	 * A file's or folder's kind and size, without reading it (ProjectService checks a file's size before it reads
	 * one). A missing path fails with `file.notFound`.
	 */
	stat(path: string): Promise<FsStat>;
}

/**
 * The path exists but the app may not read it, or (on a write) may not write it: its permissions. Port-level: it carries the path and no code, so
 * the service that catches it answers with its own (`project.unreadable` from P2 Task 8). Anything else uncaught
 * becomes `internal.unexpected`.
 */
export class UnreadablePathError extends Error {
	readonly path: string;

	constructor(path: string) {
		super(`cannot read ${path}`);
		this.name = "UnreadablePathError";
		this.path = path;
	}
}

/**
 * `file.changedOnDisk`: the write's base revision is not the file's current one. `current` carries the file as
 * it is now, for the changed-on-disk pattern; it does not cross the bridge inside the StudioError (which has no
 * field for it), so the service that catches this decides what to answer.
 */
export class FileChangedOnDiskFailure extends StudioFailure {
	readonly current: FileSnapshot;

	constructor(path: string, current: FileSnapshot) {
		super({
			code: ERROR_CODES.fileChangedOnDisk,
			message: strings.fileChangedOnDisk,
			file: path,
		});
		this.current = current;
	}
}

/** `file.outsideProject`, for a path that resolves outside the project folder. */
export function outsideProject(path: string): StudioFailure {
	return new StudioFailure({
		code: ERROR_CODES.fileOutsideProject,
		message: strings.fileOutsideProject,
		detail: path,
	});
}

/** `file.notFound`, for a file that does not exist in the project folder. */
export function fileNotFound(path: string): StudioFailure {
	return new StudioFailure({
		code: ERROR_CODES.fileNotFound,
		message: strings.fileNotFound,
		file: path,
	});
}
