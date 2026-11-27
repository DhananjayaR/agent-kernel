// The current project, for the renderer (P2-plan Task 8; ruling 20): the project open in this window, as the main
// process holds it (`project.current`), so a reloaded window comes back to it. A thin accessor over the
// `project.current` query: a `domain.changed` event for `project` (announced when a project opens or closes)
// refreshes it, and nothing here keeps a second copy. The callers of `--project` hooks take the project's id from
// `useCurrentProjectId()`; Root (Task 12) chooses between Welcome and the shell from `useCurrentProject()`.
import type { Project, ProjectId, StudioFailure } from "@ak-studio/contract";
import { useProjectCurrent } from "./api/useProjectCurrent";

/** The project open in this window, and whether that is known yet. */
export interface CurrentProject {
	/** The open project; undefined while unknown (`isPending`), on a failure, or when none is open. */
	project: Project | undefined;
	/** True until the first answer (neither "a project" nor "none" is known yet). */
	isPending: boolean;
	/** True once `project.current` has answered: `project` undefined then means no project is open. */
	isSuccess: boolean;
	/** The failure of the last read, if it failed. */
	error: StudioFailure | null;
}

/** The project open in this window (`project.current`). */
export function useCurrentProject(): CurrentProject {
	const query = useProjectCurrent();
	return {
		project: query.data?.project,
		isPending: query.isPending,
		isSuccess: query.isSuccess,
		error: query.error,
	};
}

/** The id of the project open in this window, or undefined when none is (or it is not known yet). */
export function useCurrentProjectId(): ProjectId | undefined {
	return useCurrentProject().project?.id;
}
