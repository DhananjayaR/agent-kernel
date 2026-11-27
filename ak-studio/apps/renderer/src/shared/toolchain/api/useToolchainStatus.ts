// useToolchainStatus: reads `toolchain.status` into the query cache under the Toolchain domain's keys (keys.ts),
// through the shared query hook (a pending state after 300 ms; failures as StudioFailure).
import { type StudioQueryResult, useStudioQuery } from "../../query/hooks";
import { toolchainKeys } from "./keys";

/** Toolchain: status. */
export function useToolchainStatus(): StudioQueryResult<"toolchain.status"> {
	return useStudioQuery(
		"toolchain.status",
		{},
		{ key: toolchainKeys.app("status") },
	);
}
