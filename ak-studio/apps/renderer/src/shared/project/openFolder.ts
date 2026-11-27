// Opening a project's folder (P2 Task 12): the folder dialog (`project.chooseFolder`), then the `project.open` job on
// the folder chosen; nothing when the dialog is cancelled. Welcome's "Open folder" and the shell's `shell.openFolder`
// (the project switcher's "Open folder…") both run it. The job's states arrive as events (the job store); once it
// opens a project, `project.current` changes and the app shows the shell. Answers the job's id and the folder, if a
// job started (Welcome keeps the folder: a Job carries no input, and its modals name the folder and try it again).
import type { JobId } from "@ak-studio/contract";
import { startJob } from "../jobs/jobStore";
import { requestStudio } from "../query/hooks";

/** The open a folder dialog started: its job and the folder it opens. */
export interface FolderOpen {
	jobId: JobId;
	path: string;
}

/** Asks for a folder and starts `project.open` on it; rejects with the dialog's or the start's failure. */
export async function chooseAndOpenFolder(): Promise<FolderOpen | undefined> {
	const { path } = await requestStudio("project.chooseFolder", {});
	if (path === undefined) return undefined;
	return { jobId: await startJob("project.open", { path }), path };
}
