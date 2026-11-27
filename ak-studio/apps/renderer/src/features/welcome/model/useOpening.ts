// Opening a folder from Welcome (P2 design gate row (a); P2-plan Task 13): "Open folder" asks for a folder
// (`project.chooseFolder`) and starts `project.open` on it; a recent row starts `project.open` on its folder directly.
// Each open this Welcome started is kept with its folder (a Job carries no input), so the outcome can name the folder
// and "Try again" can open it again. Only the newest open is followed:
//
// - opened: the app shows the shell (Root follows `project.current`); nothing to do here.
// - notAProject (python, empty, other) or a `project.unreadable` failure: its modal, once. A modal closed (Cancel, or
//   any of its actions) is never shown again for that open; a modal never comes from an open this Welcome did not
//   start (an old job in the store).
// - a `project.notFound` failure (a recent folder moved since the list was read): the job shows its error inline, and
//   the recent list is read again, so the row turns to "Folder not found".
// - stayed, cancelled, any other failure: the job shows it inline (WelcomeScreen).
//
// A failure to ask for the folder or to start the job is kept as `error`, for ErrorView.
import {
	ERROR_CODES,
	type Job,
	type JobId,
	type JobResultOf,
	type StudioError,
} from "@ak-studio/contract";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { startJob, useJob } from "../../../shared/jobs/jobStore";
import { failureOf } from "../../../shared/patterns/presentError";
import { projectKeys } from "../../../shared/project/api/keys";
import { chooseAndOpenFolder } from "../../../shared/project/openFolder";

/** Which not-an-OAK-project modal: the job's `notAProject` kinds, and an unreadable folder. */
export type NotAProjectKind = "python" | "empty" | "other" | "unreadable";

/** One open this Welcome started. */
interface Attempt {
	jobId: JobId;
	/** The folder it opens (absolute). */
	path: string;
}

/** The folder's name: the last part of its path. */
export function folderNameOf(path: string): string {
	const parts = path.split(/[\\/]+/).filter((part) => part !== "");
	return parts[parts.length - 1] ?? path;
}

/** The modal an ended open calls for, if any. */
export function modalKindOf(job: Job | undefined): NotAProjectKind | undefined {
	if (!job) return undefined;
	if (job.state === "failed")
		return job.error?.code === ERROR_CODES.projectUnreadable
			? "unreadable"
			: undefined;
	if (job.state !== "succeeded") return undefined;
	const result = job.result as JobResultOf<"project.open"> | undefined;
	return result?.outcome === "notAProject" ? result.kind : undefined;
}

export interface Opening {
	/** The newest open this Welcome started, and its job (undefined until the store has it). */
	jobId: JobId | undefined;
	job: Job | undefined;
	/** The folder of the newest open. */
	path: string | undefined;
	/** The modal to show now, if any. */
	modal: NotAProjectKind | undefined;
	/** Asking for the folder or starting the job failed. */
	error: StudioError | undefined;
	/** "Open folder" (and "Choose another folder"): the folder dialog, then `project.open`. */
	openFolder(): Promise<void>;
	/** A recent row, and "Try again": `project.open` on `path`. */
	open(path: string): Promise<void>;
	/** Closes the modal for good (for this open). */
	dismiss(): void;
}

export function useOpening(): Opening {
	const [attempt, setAttempt] = useState<Attempt>();
	const [dismissed, setDismissed] = useState<JobId>();
	const [error, setError] = useState<StudioError>();
	const job = useJob(attempt?.jobId);
	const queryClient = useQueryClient();
	const gone =
		job?.state === "failed" && job.error?.code === ERROR_CODES.projectNotFound;
	// The folder went after the list was read: read the list again, so its row says "Folder not found".
	useEffect(() => {
		if (gone)
			void queryClient.invalidateQueries({
				queryKey: projectKeys.app("recent"),
			});
	}, [gone, queryClient]);

	const open = useCallback(async (path: string) => {
		setError(undefined);
		try {
			const jobId = await startJob("project.open", { path });
			setAttempt({ jobId, path });
		} catch (reason) {
			setError(failureOf(reason));
		}
	}, []);

	// The same path as the shell's Open folder (shell.openFolder): one helper for both.
	const openFolder = useCallback(async () => {
		setError(undefined);
		try {
			const started = await chooseAndOpenFolder();
			if (started) setAttempt(started);
		} catch (reason) {
			setError(failureOf(reason));
		}
	}, []);

	const kind = modalKindOf(job);
	return {
		jobId: attempt?.jobId,
		job,
		path: attempt?.path,
		modal:
			kind !== undefined && dismissed !== attempt?.jobId ? kind : undefined,
		error,
		openFolder,
		open,
		dismiss: () => setDismissed(attempt?.jobId),
	};
}
