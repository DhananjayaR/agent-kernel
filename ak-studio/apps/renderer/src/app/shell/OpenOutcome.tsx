// How an open started from the shell ends (P2 Task 13 fix round 1; controller ruling): `shell.openFolder` (the project
// switcher's "Open folder…") runs `project.open` while a project is open, and a folder that is no OAK project leaves
// that project open, so Welcome is not there to say what happened. The shell mounts this host, which follows the
// newest open started while it is mounted (the shared record, shared/project/openFolder.ts) and shows its end as
// Welcome does:
//
// - notAProject (empty, python, other) or a `project.unreadable` failure: Welcome's NotAProjectModal, once per open,
//   with the same actions: "Choose another folder" runs the shared chooseAndOpenFolder, "Try again" opens the same
//   folder again, Cancel closes it.
// - `project.notFound` or any other failure: a danger toast with the error's title and message (the person's own
//   action, so a toast even though no view shows it).
// - opened (the shell follows the new project), stayed or cancelled: nothing.
//
// Welcome shows its own outcomes; the shell and Welcome are never mounted together, so an open is never shown twice.
import type { JobId } from "@ak-studio/contract";
import { notifyBackgroundResult, type ToastQueue } from "@ak-studio/ui";
import { useEffect, useRef, useState } from "react";
import {
	folderNameOf,
	modalKindOf,
	NotAProjectModal,
} from "../../features/welcome/opening";
import { useJob } from "../../shared/jobs/jobStore";
import { noticeFailure } from "../../shared/patterns/failureNotice";
import { failureOf, presentError } from "../../shared/patterns/presentError";
import {
	chooseAndOpenFolder,
	openFolderAt,
	useFolderOpens,
} from "../../shared/project/openFolder";

export function OpenOutcome({ toasts }: { toasts: ToastQueue }) {
	// Only opens started after the shell mounted (an open from Welcome ends there).
	const [since] = useState(() => useFolderOpens.getState().started);
	const latest = useFolderOpens((state) =>
		state.started > since ? state.opens[state.opens.length - 1] : undefined,
	);
	const job = useJob(latest?.jobId);
	const [dismissed, setDismissed] = useState<JobId>();
	const toasted = useRef<JobId | undefined>(undefined);
	const kind = modalKindOf(job);

	useEffect(() => {
		if (job?.state !== "failed" || kind !== undefined) return;
		if (toasted.current === job.id || !job.error) return;
		toasted.current = job.id;
		const { title, description } = presentError(job.error);
		notifyBackgroundResult(toasts, {
			tone: "danger",
			title,
			...(typeof description === "string" ? { description } : {}),
		});
	}, [job, kind, toasts]);

	const report = (reason: unknown) => {
		const error = failureOf(reason);
		const { title, description } = presentError(error);
		noticeFailure(
			{ title, ...(typeof description === "string" ? { description } : {}) },
			`opening a folder failed: ${error.message}`,
		);
	};
	const dismiss = () => setDismissed(latest?.jobId);
	return (
		<NotAProjectModal
			kind={
				kind !== undefined && dismissed !== latest?.jobId ? kind : undefined
			}
			folder={folderNameOf(latest?.path ?? "")}
			onCancel={dismiss}
			onChooseAnother={() => {
				dismiss();
				chooseAndOpenFolder().catch(report);
			}}
			onTryAgain={() => {
				dismiss();
				if (latest) openFolderAt(latest.path).catch(report);
			}}
		/>
	);
}
