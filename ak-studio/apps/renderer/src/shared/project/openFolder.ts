// Opening a project's folder (P2 Task 12): the folder dialog (`project.chooseFolder`), then the `project.open` job on
// the folder chosen; nothing when the dialog is cancelled. Welcome's "Open folder" and the shell's `shell.openFolder`
// (the project switcher's "Open folder…") both run it; a recent row and "Try again" open a known folder with
// `openFolderAt`. The job's states arrive as events (the job store); once it opens a project, `project.current`
// changes and the app shows the shell.
//
// Each open started here is recorded with its folder (`useFolderOpens`): a Job carries no input, and whoever shows
// how an open ended (Welcome, or the shell's outcome host; P2 Task 13 fix round 1) names the folder and can try it
// again. The record is the newest opens, in the order they started.
import type { JobId } from "@ak-studio/contract";
import { create } from "zustand";
import { startJob } from "../jobs/jobStore";
import { requestStudio } from "../query/hooks";

/** One open started: its job and the folder it opens. */
export interface FolderOpen {
	jobId: JobId;
	path: string;
}

/** How many opens the record keeps (only the newest is ever followed). */
const KEPT = 20;

/** The newest opens started here, oldest first, and how many were started in all (a view follows only opens after it mounted). */
export const useFolderOpens = create<{
	opens: readonly FolderOpen[];
	started: number;
}>()(() => ({ opens: [], started: 0 }));

/** Starts `project.open` on `path` and records it; rejects with the start's failure. */
export async function openFolderAt(path: string): Promise<FolderOpen> {
	const opened = { jobId: await startJob("project.open", { path }), path };
	useFolderOpens.setState((state) => ({
		opens: [...state.opens, opened].slice(-KEPT),
		started: state.started + 1,
	}));
	return opened;
}

/** Asks for a folder and starts `project.open` on it; rejects with the dialog's or the start's failure. */
export async function chooseAndOpenFolder(): Promise<FolderOpen | undefined> {
	const { path } = await requestStudio("project.chooseFolder", {});
	if (path === undefined) return undefined;
	return openFolderAt(path);
}
