// The open project's version as the status bar and the below-floor banner show it (model/version.ts's rules), read
// from `kernel.version` and, for a failed resolve, the job store: a `kernel.resolve` that failed publishes no reading,
// so the newest one of the project, when it failed, makes the item unknown with its error's message until another
// starts (the quiet-toast ruling of P2 Task 12 relies on it: the bar is where a failed background resolve shows).
// Also the two actions both offer: copying the upgrade command and opening the release notes.
import type { KernelReading, ProjectId } from "@ak-studio/contract";
import { useCallback } from "react";
import { useAppOpenExternal } from "../../../shared/app/api/useAppOpenExternal";
import { useJobStore } from "../../../shared/jobs/jobStore";
import { useKernelVersion } from "../../../shared/kernel/api/useKernelVersion";
import { RELEASE_NOTES_URL } from "../../../shared/kernel/upgrade";
import { copyToClipboard } from "../../../shared/patterns/clipboard";
import { noticeFailure } from "../../../shared/patterns/failureNotice";
import { statusStrings } from "../strings";
import { type VersionView, versionViewOf } from "./version";

/** The message of the project's newest `kernel.resolve` when it failed; undefined otherwise. */
export function useFailedResolve(projectId: ProjectId): string | undefined {
	return useJobStore((state) => {
		const resolves = Object.values(state.jobs).filter(
			(job) => job.kind === "kernel.resolve" && job.projectId === projectId,
		);
		const newest = resolves[resolves.length - 1];
		if (newest?.state !== "failed") return undefined;
		return newest.error?.message || statusStrings.resolveFailed;
	});
}

export interface ProjectVersion {
	reading: KernelReading | undefined;
	view: VersionView;
	copyCommand: (command: string) => Promise<void>;
	openReleaseNotes: () => void;
}

/** The project's version view, and the actions on it. */
export function useVersionView(projectId: ProjectId): ProjectVersion {
	const query = useKernelVersion(projectId);
	const failedResolve = useFailedResolve(projectId);
	const failure = failedResolve ?? query.error?.error.message;
	const { mutate } = useAppOpenExternal({
		onError: (error) =>
			noticeFailure(
				statusStrings.releaseNotesFailed,
				`opening the release notes failed: ${error.error.message}`,
			),
	});
	const openReleaseNotes = useCallback(
		() => mutate({ url: RELEASE_NOTES_URL }),
		[mutate],
	);
	return {
		reading: query.data,
		view: versionViewOf(query.data, failure),
		copyCommand,
		openReleaseNotes,
	};
}

const copyCommand = (command: string) =>
	copyToClipboard(command, statusStrings.copyCommandFailed);
