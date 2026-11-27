// The recent-projects list's rules and a project's identity (P2-plan Task 8). The list is kept most recently opened
// first, one entry per folder, RECENT_PROJECTS_LIMIT entries at most; ProjectService applies these rules, so the
// mock's in-memory store behaves as the desktop's file does. `parseRecentEntries` reads a stored list leniently: an
// entry it cannot use (not an object of the right shape, a relative root, a second entry for one folder) is dropped,
// never a failed start. A project's root is its folder path with trailing separators removed; its id is the first 16
// hex characters of the SHA-256 of that root (Web Crypto, so it runs in the browser's mock too).
import {
	type ProjectId,
	projectPathSchema,
	RECENT_PROJECTS_LIMIT,
	RecentVersionNote,
} from "@ak-studio/contract";
import { z } from "zod";
import type { RecentEntry } from "../ports/recentStore";

/** One stored entry, as `parseRecentEntries` accepts it: bounded, so a damaged file cannot make the list huge. */
const recentEntrySchema = z.object({
	root: projectPathSchema,
	name: z.string().min(1).max(1000),
	lastOpenedAt: z.number().int().nonnegative(),
	version: z.string().max(100).optional(),
	versionNote: RecentVersionNote.optional(),
	constraint: z.string().max(100).optional(),
	frameworks: z.array(z.string().max(100)).max(50),
});

/** A stored list as ProjectService uses it: the entries it can use, in stored order, one per folder, capped. */
export function parseRecentEntries(raw: unknown): RecentEntry[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const entries: RecentEntry[] = [];
	for (const item of raw) {
		const parsed = recentEntrySchema.safeParse(item);
		if (!parsed.success) continue;
		const entry = { ...parsed.data, root: normaliseRoot(parsed.data.root) };
		if (seen.has(entry.root)) continue;
		seen.add(entry.root);
		entries.push(entry as RecentEntry);
		if (entries.length === RECENT_PROJECTS_LIMIT) break;
	}
	return entries;
}

/** The list with `entry` first and any older entry for its folder removed, capped at RECENT_PROJECTS_LIMIT. */
export function withOpened(
	entries: readonly RecentEntry[],
	entry: RecentEntry,
): RecentEntry[] {
	return [entry, ...entries.filter((e) => e.root !== entry.root)].slice(
		0,
		RECENT_PROJECTS_LIMIT,
	);
}

/** The list without the entry for `root`. */
export function withoutRoot(
	entries: readonly RecentEntry[],
	root: string,
): RecentEntry[] {
	return entries.filter((e) => e.root !== root);
}

/**
 * One spelling per folder, so one folder gives one id, one scope and one recent entry: `.` and `..` resolved,
 * doubled and trailing separators removed, the file system's root (`/`, `C:\`, `\\`) kept, and the separator of the
 * path's start used throughout (`\` after `C:\` or `\\`, else `/`). Symbolic links are not followed (no disk read).
 */
export function normaliseRoot(path: string): string {
	const prefix = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.exec(path)?.[0] ?? "";
	const separator = prefix.includes("\\") ? "\\" : "/";
	const parts: string[] = [];
	for (const part of path.slice(prefix.length).split(/[\\/]+/)) {
		if (part === "" || part === ".") continue;
		if (part === "..") parts.pop();
		else parts.push(part);
	}
	return prefix + parts.join(separator);
}

/** A folder's name: the last part of its root (the root itself for a file system's root). */
export function folderName(root: string): string {
	const parts = root.split(/[\\/]+/).filter((part) => part !== "");
	return parts.at(-1) ?? root;
}

/** A project's id: the first 16 hex characters of the SHA-256 of its root. */
export async function projectIdOf(root: string): Promise<ProjectId> {
	const digest = new Uint8Array(
		await crypto.subtle.digest("SHA-256", new TextEncoder().encode(root)),
	);
	return Array.from(digest.subarray(0, 8), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}
