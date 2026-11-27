// useAppOpenExternal: runs `app.openExternal` through the shared mutation hook (a pending state after 300 ms;
// failures as StudioFailure, `app.linkNotAllowed` for an address off the host list). The window opens no link
// itself: a docs link (CatalogProvider's `openDocs`) or an install link goes through this.
import {
	type StudioMutationOptions,
	type StudioMutationResult,
	useStudioMutation,
} from "../../query/hooks";

/** Opens an https page on the allowed hosts in the person's browser. */
export function useAppOpenExternal(
	options: StudioMutationOptions<"app.openExternal"> = {},
): StudioMutationResult<"app.openExternal"> {
	return useStudioMutation("app.openExternal", options);
}
