// useKernelResolve: starts `kernel.resolve` jobs. `start` answers the job's id at once; its states arrive as
// events, read with `useJob(jobId)` (shared/jobs/jobStore.ts). Its input names the project, which must be open.
import { type StartJob, useStartJob } from "../../jobs/jobStore";

/** Reads an open project's OAK version again (after pyproject.toml or uv.lock changed). */
export function useKernelResolve(): StartJob<"kernel.resolve"> {
	return useStartJob("kernel.resolve");
}
