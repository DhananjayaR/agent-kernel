// useProjectChooseFolder: runs `project.chooseFolder` through the shared mutation hook (a pending state after 300
// ms; failures as StudioFailure). What it changes comes back through a domain event or its onSuccess, never an
// optimistic write.
import {
	type StudioMutationOptions,
	type StudioMutationResult,
	useStudioMutation,
} from "../../query/hooks";

/** Project: choose folder. */
export function useProjectChooseFolder(
	options: StudioMutationOptions<"project.chooseFolder"> = {},
): StudioMutationResult<"project.chooseFolder"> {
	return useStudioMutation("project.chooseFolder", options);
}
