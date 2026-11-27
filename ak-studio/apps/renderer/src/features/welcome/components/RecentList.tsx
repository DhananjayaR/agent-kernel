// Welcome's "Recent" list (brief 02; P2 design gate row (a), question 3): each project opened before, most recent
// first, as a RecentProjectRow: its name (pressing it opens the project, with no folder dialog), its OAK version as
// text from its last open (Welcome reads no project files; the constraint's text for one not installed, "OAK >=0.10 ·
// not installed"), when it was last opened in words, its path and its frameworks by name. A folder that is gone keeps
// its row with "Folder not found" and "Remove from list" (`project.removeRecent`). With none: what the list is for
// (first launch). While the list is read, nothing shows (a local read, under 300 ms); a failed read is said in place.
import type { RecentProject } from "@ak-studio/contract";
import {
	EmptyState,
	type KernelVersion,
	RecentProjectRow,
} from "@ak-studio/ui";
import { IconFolders } from "@tabler/icons-react";
import { frameworkName } from "../../../shared/kernel/frameworks";
import { copyToClipboard } from "../../../shared/patterns/clipboard";
import { useNow } from "../../../shared/patterns/clock";
import { ErrorView } from "../../../shared/patterns/ErrorView";
import { failureOf } from "../../../shared/patterns/presentError";
import { useProjectRecent } from "../../../shared/project/api/useProjectRecent";
import { useProjectRemoveRecent } from "../../../shared/project/api/useProjectRemoveRecent";
import { welcomeStrings } from "../strings";

const DAY = 86_400_000;

/** Whole calendar days (the person's own) from `at` to `now`. */
export function daysBefore(at: number, now: number): number {
	const start = (ms: number) => {
		const d = new Date(ms);
		return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	};
	return Math.round((start(now) - start(at)) / DAY);
}

/** The version as the row shows it: the constraint's text when not installed and kept, else the version. */
export function recentVersion(
	project: RecentProject,
): KernelVersion | undefined {
	const note = project.versionNote;
	if (note === "notInstalled" && project.constraint)
		return { constraint: project.constraint, note };
	if (project.version === undefined) return undefined;
	return { version: project.version, ...(note ? { note } : {}) };
}

export interface RecentListProps {
	/** Opens a recent project's folder (`project.open`). */
	onOpen: (root: string) => void;
}

export function RecentList({ onOpen }: RecentListProps) {
	const recent = useProjectRecent();
	const remove = useProjectRemoveRecent();
	const now = useNow(false);
	const headingId = "welcome-recent";

	if (recent.isError) return <ErrorView error={recent.error.error} />;
	if (!recent.data) return null;
	const projects = recent.data.projects;
	if (projects.length === 0)
		return (
			<div className="rounded-card border border-dashed border-border-control">
				<EmptyState
					title={welcomeStrings.noProjects}
					description={welcomeStrings.noProjectsDetail}
					icon={<IconFolders aria-hidden="true" />}
					headingLevel={3}
					className="p-6"
				/>
			</div>
		);
	return (
		<section
			aria-labelledby={headingId}
			className="flex min-w-0 flex-col gap-2"
		>
			<h3 id={headingId} className="text-ui-sm font-action text-text-muted">
				{welcomeStrings.recent}
			</h3>
			{remove.isError ? <ErrorView error={failureOf(remove.error)} /> : null}
			<ul
				aria-labelledby={headingId}
				className="flex flex-col divide-y divide-border-default rounded-card border border-border-default"
			>
				{projects.map((project) => {
					const version = recentVersion(project);
					return (
						<li key={project.root}>
							<RecentProjectRow
								name={project.name}
								path={project.displayRoot ?? project.root}
								fullPath={project.root}
								frameworks={project.frameworks.map(frameworkName)}
								{...(version ? { version } : {})}
								lastOpened={welcomeStrings.lastOpened(
									daysBefore(project.lastOpenedAt, now),
								)}
								missing={project.missing}
								onOpen={() => onOpen(project.root)}
								onRemove={() => remove.mutate({ root: project.root })}
								onCopyPath={(path) => {
									void copyToClipboard(
										path,
										welcomeStrings.copyPathFailed,
									).catch(() => {});
								}}
							/>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
