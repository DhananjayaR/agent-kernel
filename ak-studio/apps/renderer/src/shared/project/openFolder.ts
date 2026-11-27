// Opening a project's folder (P2 Task 12): the folder dialog (`project.chooseFolder`), then the `project.open` job on
// the folder chosen; nothing when the dialog is cancelled. Welcome's "Open folder" and the shell's `shell.openFolder`
// (the project switcher's "Open folder…") both run it. The job's states arrive as events (the job store); once it
// opens a project, `project.current` changes and the app shows the shell. Answers the job's id, if one started.
import type { JobId } from "@ak-studio/contract";
import { startJob } from "../jobs/jobStore";
import { requestStudio } from "../query/hooks";

/** Asks for a folder and starts `project.open` on it; rejects with the dialog's or the start's failure. */
export async function chooseAndOpenFolder(): Promise<JobId | undefined> {
	const { path } = await requestStudio("project.chooseFolder", {});
	if (path === undefined) return undefined;
	return startJob("project.open", { path });
}
