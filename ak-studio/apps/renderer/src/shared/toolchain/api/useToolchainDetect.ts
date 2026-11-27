// useToolchainDetect: starts `toolchain.detect` jobs. `start` answers the job's id at once; its states arrive as
// events, read with `useJob(jobId)` (shared/jobs/jobStore.ts).
import { type StartJob, useStartJob } from "../../jobs/jobStore";

/** Toolchain: detect. */
export function useToolchainDetect(): StartJob<"toolchain.detect"> {
	return useStartJob("toolchain.detect");
}
