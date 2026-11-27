// useProjectClose: runs `project.close` through the shared mutation hook (a pending state after 300 ms; failures as
// StudioFailure). What it changes comes back through a domain event or its onSuccess, never an optimistic write.
// Its input names the project, which must be open.
import {
	type StudioMutationOptions,
	type StudioMutationResult,
	useStudioMutation,
} from "../../query/hooks";

/** Project: close. */
export function useProjectClose(
	options: StudioMutationOptions<"project.close"> = {},
): StudioMutationResult<"project.close"> {
	return useStudioMutation("project.close", options);
}
