// useKernelVersion: reads `kernel.version` into the query cache under the Kernel domain's keys (keys.ts, one entry
// per project), through the shared query hook (a pending state after 300 ms; failures as StudioFailure).
import type { ProjectId } from "@ak-studio/contract";
import { type StudioQueryResult, useStudioQuery } from "../../query/hooks";
import { kernelKeys } from "./keys";

/** An open project's OAK version: show `version.version`, gate on `version.gateVersion`. */
export function useKernelVersion(
	projectId: ProjectId,
): StudioQueryResult<"kernel.version"> {
	return useStudioQuery(
		"kernel.version",
		{ projectId },
		{ key: kernelKeys.detail(projectId, "version") },
	);
}
