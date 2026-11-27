// The toolchain check as Welcome runs it (P2 design gate row (a); P2-plan Task 13). The last result is
// `toolchain.status` (refreshed by `domain.changed` for `toolchain` when a check ends). The check (`toolchain.detect`,
// a job) starts once when Welcome first shows and no result is known yet and none is running, and again on "Recheck".
// The job shown is the newest check of the job store, whoever started it.
import type { Job, JobId, StudioError, ToolState } from "@ak-studio/contract";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	startJob,
	useJob,
	useJobIdsToShow,
} from "../../../shared/jobs/jobStore";
import { failureOf } from "../../../shared/patterns/presentError";
import { useToolchainStatus } from "../../../shared/toolchain/api/useToolchainStatus";

const DETECT_KINDS = ["toolchain.detect"] as const;

const LIVE: ReadonlySet<Job["state"]> = new Set([
	"queued",
	"running",
	"waiting-for-user",
]);

export interface ToolchainCheck {
	/** The last result's tools; undefined while none is known. */
	tools: readonly ToolState[] | undefined;
	/** The newest check and its job. */
	jobId: JobId | undefined;
	job: Job | undefined;
	/** A check is running. */
	checking: boolean;
	/** Reading the result, or starting a check, failed. */
	error: StudioError | undefined;
	/** "Recheck": starts a check. */
	recheck(): void;
}

export function useToolchainCheck(): ToolchainCheck {
	const status = useToolchainStatus();
	const ids = useJobIdsToShow(DETECT_KINDS);
	const jobId = ids[ids.length - 1];
	const job = useJob(jobId);
	const checking = job !== undefined && LIVE.has(job.state);
	const [startError, setStartError] = useState<StudioError>();
	const started = useRef(false);

	const start = useCallback(() => {
		setStartError(undefined);
		startJob("toolchain.detect", {}).catch((reason: unknown) =>
			setStartError(failureOf(reason)),
		);
	}, []);

	const known = status.data?.checkedAt !== undefined;
	// Once per Welcome: when the first answer says nothing is known and no check runs.
	useEffect(() => {
		if (started.current || !status.isSuccess || known || checking) return;
		started.current = true;
		start();
	}, [status.isSuccess, known, checking, start]);

	return {
		tools: known ? status.data?.tools : undefined,
		jobId,
		job,
		checking,
		error: startError ?? (status.error ? status.error.error : undefined),
		recheck: start,
	};
}
