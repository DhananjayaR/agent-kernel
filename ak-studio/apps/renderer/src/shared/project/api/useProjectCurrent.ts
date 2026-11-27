// useProjectCurrent: reads `project.current` into the query cache under the Project domain's keys (keys.ts),
// through the shared query hook (a pending state after 300 ms; failures as StudioFailure).
import { type StudioQueryResult, useStudioQuery } from "../../query/hooks";
import { projectKeys } from "./keys";

/** Project: current. */
export function useProjectCurrent(): StudioQueryResult<"project.current"> {
	return useStudioQuery(
		"project.current",
		{},
		{ key: projectKeys.app("current") },
	);
}
