// useProjectRecent: reads `project.recent` into the query cache under the Project domain's keys (keys.ts), through
// the shared query hook (a pending state after 300 ms; failures as StudioFailure).
import { type StudioQueryResult, useStudioQuery } from "../../query/hooks";
import { projectKeys } from "./keys";

/** Project: recent. */
export function useProjectRecent(): StudioQueryResult<"project.recent"> {
	return useStudioQuery(
		"project.recent",
		{},
		{ key: projectKeys.app("recent") },
	);
}
