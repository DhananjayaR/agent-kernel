// The current project, for the renderer (P2-plan Task 8; ruling 20): the project open in this window, as the main
// process holds it (`project.current`), so a reloaded window comes back to it. A thin accessor over the
// `project.current` query: a `domain.changed` event for `project` (announced when a project opens or closes)
// refreshes it, and nothing here keeps a second copy. The callers of `--project` hooks take the project's id from
// `useCurrentProjectId()`; Root (Task 12) chooses between Welcome and the shell from `useCurrentProject()`.
//
// App commands run outside React (the palette, a shortcut), so Root also binds the open project's id here while it
// is mounted (useBindCurrentProject), as the Shell binds navigation: `shell.closeProject` reads it for its `when` and
// closes that project with `project.close`. It is the same answer, never a second source.

import type {
	OutputOf,
	Project,
	ProjectId,
	StudioFailure,
} from "@ak-studio/contract";
import { useEffect } from "react";
import { requestStudio } from "../query/hooks";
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

/** The open project's id as Root last bound it (for app commands). */
let boundProjectId: ProjectId | undefined;

/** Binds the open project's id for app commands while the caller (Root) is mounted. */
export function useBindCurrentProject(projectId: ProjectId | undefined): void {
	useEffect(() => {
		boundProjectId = projectId;
		return () => {
			if (boundProjectId === projectId) boundProjectId = undefined;
		};
	}, [projectId]);
}

/** Whether a project is open (`shell.closeProject`'s `when`). */
export function hasCurrentProject(): boolean {
	return boundProjectId !== undefined;
}

/**
 * Closes the open project (`project.close`): "closed", and the app shows Welcome once `project.current` changes; or
 * "stayed", when the person kept it open while its jobs run, and nothing changes. With none open, nothing is asked.
 */
export async function closeCurrentProject(): Promise<
	OutputOf<"project.close"> | undefined
> {
	const projectId = boundProjectId;
	if (projectId === undefined) return undefined;
	return requestStudio("project.close", { projectId });
}
