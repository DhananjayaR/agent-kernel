// The RecentStore port: the recent-projects list, kept in the app's own data folder and never in a project (P2 spec
// 2.3). ProjectService owns the list's rules (most recent first, one entry per folder, RECENT_PROJECTS_LIMIT at
// most) and reads and writes it whole through this port. The desktop keeps it in `<userData>/recent-projects.json`,
// written atomically (NodeRecentStore); tests and the browser's mock keep it in memory (InMemoryRecentStore). What
// the store keeps is a recent project without `missing`, which is checked on disk each time the list is read.
import type { RecentProject } from "@ak-studio/contract";

/** One stored entry: a recent project as `project.recent` answers it, without `missing`. */
export type RecentEntry = Omit<RecentProject, "missing">;

export interface RecentStore {
	/** The stored list, as last written; empty when nothing was written yet, or what was written cannot be read. */
	read(): Promise<RecentEntry[]>;
	/** Replaces the stored list. */
	write(entries: readonly RecentEntry[]): Promise<void>;
}
