// useProjectOpen: starts `project.open` jobs. `start` answers the job's id at once; its states arrive as events,
// read with `useJob(jobId)` (shared/jobs/jobStore.ts).
import { type StartJob, useStartJob } from "../../jobs/jobStore";

/** Project: open. */
export function useProjectOpen(): StartJob<"project.open"> {
	return useStartJob("project.open");
}
