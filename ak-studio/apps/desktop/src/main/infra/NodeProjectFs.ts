// NodeProjectFs: the desktop's ProjectFs, one per open project (P2-plan ruling 6), the only thing that touches the
// project folder. It keeps the port's rules exactly as FakeProjectFs does (projectFsContract.test.ts runs both):
// every path, relative to the root or absolute, is resolved, symbolic links included (dangling ones too), and refused
// with `file.outsideProject` when it ends outside the root; `read` answers the content and its SHA-256 revision;
// `write` checks the base revision (null creates a file that must not exist yet), then writes a temporary file beside
// the target, flushes it and renames it over the target, so a crash never leaves half a file. A write through a link
// inside the root writes the file the link leads to and keeps the link; an existing file keeps its mode. Writes to one
// file are taken one at a time, so two writes on one base cannot both win. A path the app may not read is an
// UnreadablePathError. A root that is not there holds nothing: `exists` answers false and the rest fail with
// `file.notFound` (asked again on each call, so a folder put back is seen). `stat` answers a size without reading.
// Backslashes are read as separators on every system, as the fake reads them.
import { createHash, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import {
	lstat,
	mkdir,
	open,
	readdir,
	readFile,
	readlink,
	realpath,
	rename,
	rm,
	stat,
} from "node:fs/promises";
import {
	basename,
	dirname,
	isAbsolute,
	join,
	relative,
	resolve,
	sep,
} from "node:path";
import {
	ERROR_CODES,
	isStudioFailure,
	type Revision,
} from "@ak-studio/contract";
import {
	FileChangedOnDiskFailure,
	type FileSnapshot,
	type FsEntry,
	type FsStat,
	fileNotFound,
	outsideProject,
	type ProjectFs,
	UnreadablePathError,
} from "@ak-studio/runtime";

/** The ending of a write's temporary file, `.<name>.<uuid>.akstudio-tmp`: the watcher leaves these out. */
export const TEMPORARY_FILE_SUFFIX = ".akstudio-tmp";

/** How many links one path may pass through before it is refused, as the system's own limit does. */
const MAX_LINKS = 40;

export interface NodeProjectFsOptions {
	/** Tests: called with the temporary file once it is written and flushed, just before the rename. */
	onTemporaryFile?: (path: string) => void;
}

interface Located {
	/** The path relative to the root, with "/" separators ("" for the root). */
	key: string;
	/** The real path on disk, links resolved. */
	real: string;
}

export class NodeProjectFs implements ProjectFs {
	readonly root: string;
	readonly #options: NodeProjectFsOptions;
	#realRoot: Promise<string> | undefined;
	/** The write in progress on each real path; the next one waits for it. */
	readonly #writes = new Map<string, Promise<unknown>>();

	constructor(root: string, options: NodeProjectFsOptions = {}) {
		// A relative root would make every relative path resolve against the app's working folder: a bug in the caller.
		if (!isAbsolute(root)) {
			throw new Error(`NodeProjectFs needs an absolute root, not "${root}"`);
		}
		this.root = resolve(root);
		this.#options = options;
	}

	async read(path: string): Promise<FileSnapshot> {
		const { key, real } = await this.#locate(path, false);
		let content: string;
		try {
			content = await readFile(real, "utf8");
		} catch (err) {
			throw failure(err, key);
		}
		return { content, revision: revisionOf(content) };
	}

	async write(
		path: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }> {
		const { key, real } = await this.#locate(path, false);
		const previous = this.#writes.get(real) ?? Promise.resolve();
		const next = previous
			.catch(() => {})
			.then(() => this.#writeNow(key, real, content, baseRevision));
		this.#writes.set(real, next);
		try {
			return await next;
		} finally {
			if (this.#writes.get(real) === next) this.#writes.delete(real);
		}
	}

	async list(path: string): Promise<FsEntry[]> {
		const { key, real } = await this.#locate(path, true);
		let dirents: Dirent[];
		try {
			dirents = await readdir(real, { withFileTypes: true });
		} catch (err) {
			throw failure(err, key);
		}
		const entries: FsEntry[] = [];
		for (const dirent of dirents) {
			const name = String(dirent.name);
			if (dirent.isDirectory()) entries.push({ name, kind: "folder" });
			else if (dirent.isFile()) entries.push({ name, kind: "file" });
			else if (dirent.isSymbolicLink()) {
				// A link is listed as what it leads to; a dangling one is left out.
				const target = await stat(join(real, name)).catch(() => undefined);
				if (target?.isDirectory()) entries.push({ name, kind: "folder" });
				else if (target?.isFile()) entries.push({ name, kind: "file" });
			}
		}
		return entries.sort((a, b) =>
			a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
		);
	}

	async exists(path: string): Promise<boolean> {
		let real: string;
		try {
			({ real } = await this.#locate(path, true));
		} catch (err) {
			if (isNotFound(err)) return false;
			throw err;
		}
		try {
			await stat(real);
			return true;
		} catch {
			return false;
		}
	}

	async stat(path: string): Promise<FsStat> {
		const { key, real } = await this.#locate(path, true);
		try {
			const found = await stat(real);
			if (found.isDirectory()) return { kind: "folder", size: 0 };
			if (found.isFile()) return { kind: "file", size: found.size };
		} catch (err) {
			throw failure(err, key);
		}
		// Neither a file nor a folder (a socket, a device): nothing the project can use.
		throw fileNotFound(key);
	}

	async #writeNow(
		key: string,
		real: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }> {
		try {
			return await this.#replace(key, real, content, baseRevision);
		} catch (err) {
			throw writeFailure(err, key);
		}
	}

	async #replace(
		key: string,
		real: string,
		content: string,
		baseRevision: Revision | null,
	): Promise<{ revision: Revision }> {
		let current: string | undefined;
		let mode: number | undefined;
		try {
			current = await readFile(real, "utf8");
			mode = (await stat(real)).mode & 0o7777;
		} catch (err) {
			// Only a missing file may be created; a folder at the path, or a file above it, is refused (writeFailure).
			if (errorCode(err) !== "ENOENT") throw err;
		}
		if (current === undefined && baseRevision !== null) {
			throw fileNotFound(key);
		}
		if (current !== undefined) {
			const revision = revisionOf(current);
			if (revision !== baseRevision) {
				throw new FileChangedOnDiskFailure(key, { content: current, revision });
			}
		}
		const folder = dirname(real);
		await mkdir(folder, { recursive: true });
		const temporary = join(
			folder,
			`.${basename(real)}.${randomUUID()}${TEMPORARY_FILE_SUFFIX}`,
		);
		try {
			const handle = await open(temporary, "wx");
			try {
				await handle.writeFile(content, "utf8");
				if (mode !== undefined) await handle.chmod(mode);
				await handle.sync();
			} finally {
				await handle.close();
			}
			this.#options.onTemporaryFile?.(temporary);
			await rename(temporary, real);
		} catch (err) {
			// The cleanup must never replace the write's own failure.
			await rm(temporary, { force: true }).catch(() => {});
			throw err;
		}
		return { revision: revisionOf(content) };
	}

	/** Resolves `path` against the root, links included; refuses it outside the root (and the root itself unless allowed). */
	async #locate(path: string, allowRoot: boolean): Promise<Located> {
		const absolute = resolve(this.root, path.replaceAll("\\", "/"));
		const key = within(this.root, absolute);
		if (key === undefined || (key === "" && !allowRoot)) {
			throw outsideProject(path);
		}
		this.#realRoot ??= realpath(this.root);
		let realRoot: string;
		let real: string;
		try {
			realRoot = await this.#realRoot;
		} catch (err) {
			// Not kept: the root may be put back, or its permissions changed, before the next call.
			this.#realRoot = undefined;
			if (isDenied(err)) throw new UnreadablePathError(key);
			if (isMissing(err)) throw fileNotFound(key);
			throw err;
		}
		try {
			real = await realPathOf(absolute, 0);
		} catch (err) {
			if (isDenied(err)) throw new UnreadablePathError(key);
			throw err;
		}
		if (within(realRoot, real) === undefined) throw outsideProject(path);
		return { key, real };
	}
}

/** `path` relative to `root` with "/" separators ("" for the root), or undefined when it is outside. */
function within(root: string, path: string): string | undefined {
	const rel = relative(root, path);
	if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
		return undefined;
	}
	return rel.split(sep).join("/");
}

/**
 * The real path of `path`: links resolved, a dangling link followed to where it points, and a missing tail kept as
 * it is under its nearest existing folder's real path.
 */
async function realPathOf(path: string, links: number): Promise<string> {
	try {
		return await realpath(path);
	} catch (err) {
		if (!isMissing(err)) throw err;
	}
	const link = await lstat(path).catch(() => undefined);
	if (link?.isSymbolicLink()) {
		if (links >= MAX_LINKS) throw new Error(`too many links in ${path}`);
		const target = resolve(dirname(path), await readlink(path));
		return realPathOf(target, links + 1);
	}
	const parent = dirname(path);
	if (parent === path) return path;
	return join(await realPathOf(parent, links), basename(path));
}

function revisionOf(content: string): Revision {
	return createHash("sha256").update(content, "utf8").digest("hex");
}

function errorCode(err: unknown): string | undefined {
	return (err as NodeJS.ErrnoException | undefined)?.code;
}

/** Nothing there: missing, a file where a folder was expected, or a folder where a file was. */
function isMissing(err: unknown): boolean {
	const code = errorCode(err);
	return code === "ENOENT" || code === "ENOTDIR" || code === "EISDIR";
}

/** The port's own `file.notFound` failure. */
function isNotFound(err: unknown): boolean {
	return isStudioFailure(err) && err.error.code === ERROR_CODES.fileNotFound;
}

function isDenied(err: unknown): boolean {
	const code = errorCode(err);
	return code === "EACCES" || code === "EPERM";
}

/**
 * The port's failure for a write that failed on disk. A folder at the path, or a file where a folder of the path
 * should be, is `file.notFound` (no file can be written there), as FakeProjectFs answers; a write the app may not
 * make is an UnreadablePathError, the port's permission failure. The port's own failures pass through.
 */
function writeFailure(err: unknown, key: string): unknown {
	const code = errorCode(err);
	if (
		code === "EISDIR" ||
		code === "ENOTDIR" ||
		code === "EEXIST" ||
		code === "ENOENT"
	) {
		return fileNotFound(key);
	}
	if (isDenied(err)) return new UnreadablePathError(key);
	return err;
}

/** The port's failure for a read or list that failed on disk. */
function failure(err: unknown, key: string): unknown {
	if (isMissing(err)) return fileNotFound(key);
	if (isDenied(err)) return new UnreadablePathError(key);
	return err;
}
