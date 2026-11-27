// NodeRecentStore: the desktop's RecentStore, the recent-projects list in one JSON file in the app's data folder
// (`<userData>/recent-projects.json`, RECENT_PROJECTS_FILE, wired by registerServices), never in a project. The file is
// `{ "version": 1, "projects": [...] }`, 20 entries at most (RECENT_PROJECTS_LIMIT). Each write goes to a temporary
// file beside it, flushed to disk (best effort) and renamed over it, as NodeJobRecordStore writes its records, so a
// crash mid-write never leaves half a list; writes are taken one at a time. An absent file is an empty list; a file
// that is not JSON is logged and read as empty; entries that cannot be used (the runtime's parseRecentEntries) are
// dropped, so a damaged file never fails a start-up.
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { RECENT_PROJECTS_LIMIT } from "@ak-studio/contract";
import {
	type Log,
	parseRecentEntries,
	type RecentEntry,
	type RecentStore,
} from "@ak-studio/runtime";

/** The list's file name inside the app's data folder. */
export const RECENT_PROJECTS_FILE = "recent-projects.json";

/** The file format's version, written beside the list. */
const FORMAT_VERSION = 1;

export interface NodeRecentStoreOptions {
	/** Where a file that cannot be read is reported. */
	log?: Log;
	/** Tests: called with the temporary file once it is written and flushed, just before the rename. */
	onTemporaryFile?: (path: string) => void;
}

export class NodeRecentStore implements RecentStore {
	readonly #file: string;
	readonly #log: Log;
	readonly #onTemporaryFile: ((path: string) => void) | undefined;
	/** The write in progress; the next one waits for it. */
	#writing: Promise<unknown> = Promise.resolve();

	/** `file` is the list's path; its folder is created on the first write. */
	constructor(file: string, options: NodeRecentStoreOptions = {}) {
		this.#file = file;
		this.#log =
			options.log ?? ((message) => console.error(`[studio] ${message}`));
		this.#onTemporaryFile = options.onTemporaryFile;
	}

	async read(): Promise<RecentEntry[]> {
		await this.#writing.catch(() => {});
		let text: string;
		try {
			text = await readFile(this.#file, "utf8");
		} catch (err) {
			if (errorCode(err) !== "ENOENT") {
				this.#log(`could not read ${basename(this.#file)}: ${describe(err)}`);
			}
			return [];
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			this.#log(
				`skipping ${basename(this.#file)}: it is not JSON (${describe(err)})`,
			);
			return [];
		}
		const projects =
			typeof parsed === "object" && parsed !== null && "projects" in parsed
				? (parsed as { projects: unknown }).projects
				: undefined;
		return parseRecentEntries(projects);
	}

	write(entries: readonly RecentEntry[]): Promise<void> {
		const content = `${JSON.stringify(
			{
				version: FORMAT_VERSION,
				projects: entries.slice(0, RECENT_PROJECTS_LIMIT),
			},
			null,
			"\t",
		)}\n`;
		const next = this.#writing
			.catch(() => {})
			.then(() => this.#writeNow(content));
		this.#writing = next;
		return next;
	}

	async #writeNow(content: string): Promise<void> {
		const folder = dirname(this.#file);
		await mkdir(folder, { recursive: true });
		// A leading dot and a suffix that is not ".json": never read as the list if a crash leaves it behind.
		const temporary = join(
			folder,
			`.${basename(this.#file)}.${randomUUID()}.tmp`,
		);
		try {
			const handle = await open(temporary, "w");
			try {
				await handle.writeFile(content, "utf8");
				try {
					await handle.sync();
				} catch {
					// Best effort: some file systems refuse fsync. The rename still keeps the list whole or absent.
				}
			} finally {
				await handle.close();
			}
			this.#onTemporaryFile?.(temporary);
			await rename(temporary, this.#file);
		} catch (err) {
			await rm(temporary, { force: true }).catch(() => {});
			throw err;
		}
	}
}

function errorCode(err: unknown): string | undefined {
	return typeof err === "object" && err !== null && "code" in err
		? String((err as { code: unknown }).code)
		: undefined;
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}
