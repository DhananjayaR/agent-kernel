// useProjectStatus: reads `project.status` into the query cache under the Project domain's keys (keys.ts, one entry
// per project), through the shared query hook (a pending state after 300 ms; failures as StudioFailure).
import type { ProjectId } from "@ak-studio/contract";
import { type StudioQueryResult, useStudioQuery } from "../../query/hooks";
import { projectKeys } from "./keys";

/** Project: status. */
export function useProjectStatus(
	projectId: ProjectId,
): StudioQueryResult<"project.status"> {
	return useStudioQuery(
		"project.status",
		{ projectId },
		{ key: projectKeys.detail(projectId, "status") },
	);
}
