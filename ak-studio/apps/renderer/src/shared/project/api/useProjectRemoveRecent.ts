// useProjectRemoveRecent: runs `project.removeRecent` through the shared mutation hook (a pending state after 300
// ms; failures as StudioFailure). What it changes comes back through a domain event or its onSuccess, never an
// optimistic write.
import {
	type StudioMutationOptions,
	type StudioMutationResult,
	useStudioMutation,
} from "../../query/hooks";

/** Project: remove recent. */
export function useProjectRemoveRecent(
	options: StudioMutationOptions<"project.removeRecent"> = {},
): StudioMutationResult<"project.removeRecent"> {
	return useStudioMutation("project.removeRecent", options);
}
