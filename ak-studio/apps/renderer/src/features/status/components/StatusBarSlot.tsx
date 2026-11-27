// The status bar with a project open (P2 Task 15; P2 design gate row (b), signed off 26 November 2026): the Status
// feature's `statusBar` slot, which replaces the shell's own bar. The design system's StatusBar, filled from the
// bridge:
//
// - the working directory (`project.status`'s `displayRoot`, the home folder as `~`) as a PathChip with Copy, which
//   copies the full path. No Reveal: no main-process operation opens a folder in the file manager yet, and the window
//   cannot do it itself;
// - the git branch, only for a repository (`project.status` leaves it out otherwise; it arrives after the first status
//   through the project's `domain.changed`, so a slow git never delays the bar);
// - the Python environment ("Python environment ready", "No Python environment", "Python environment cannot be read";
//   nothing before the environment was first asked);
// - the file sync state ("Files in sync", "Reading changes", "{file} cannot be read": ruling 22's words);
// - the coding agent, not set up until P6 (as the shell's own bar said);
// - the project's OAK version: VersionItem in each state (model/version.ts), with its popover (where the version came
//   from, Python, frameworks, extras; below the floor the upgrade command at the floor and the release notes);
// - the Studio's own version (`app.info`).
//
// StatusBar applies the drop order as the window narrows (the Studio's version, then the chips' labels); the version
// item never hides.
import type { ProjectId } from "@ak-studio/contract";
import { StatusBar, VersionItem } from "@ak-studio/ui";
import { frameworkName } from "../../../shared/kernel/frameworks";
import { copyToClipboard } from "../../../shared/patterns/clipboard";
import { useProjectStatus } from "../../../shared/project/api/useProjectStatus";
import { useCurrentProjectId } from "../../../shared/project/currentProject";
import { useAppVersion } from "../../../shared/queries";
import { useVersionView } from "../model/useVersionView";
import { fileSyncItemOf, pythonDetail, pythonItemOf } from "../model/version";
import { statusStrings } from "../strings";

const CODING_AGENT = {
	status: "not-set-up",
	label: statusStrings.codingAgentNotSetUp,
} as const;

/** The `statusBar` slot: the open project's bar (the shell's bar, with only the Studio, while none is known). */
export function StatusBarSlot() {
	const projectId = useCurrentProjectId();
	const appVersion = useAppVersion();
	if (projectId === undefined)
		return <StatusBar codingAgent={CODING_AGENT} appVersion={appVersion} />;
	return <ProjectStatusBar projectId={projectId} appVersion={appVersion} />;
}

function ProjectStatusBar({
	projectId,
	appVersion,
}: {
	projectId: ProjectId;
	appVersion: string | undefined;
}) {
	const status = useProjectStatus(projectId).data;
	const { reading, view, copyCommand, openReleaseNotes } =
		useVersionView(projectId);
	const root = status?.root;
	const kernelVersion =
		view.status === "known" ? (
			<VersionItem
				{...(view.version === undefined ? {} : { version: view.version })}
				{...(view.constraint === undefined
					? {}
					: { constraint: view.constraint })}
				{...(view.note === undefined ? {} : { note: view.note })}
				source={view.source}
				python={pythonDetail(reading)}
				frameworks={(reading?.frameworks ?? []).map(frameworkName)}
				extras={reading?.extras ?? []}
				floor={view.floor}
				knownUpTo={view.knownUpTo}
				{...(view.upgradeCommand === undefined
					? {}
					: {
							upgradeCommand: view.upgradeCommand,
							onCopyCommand: copyCommand,
						})}
				onOpenReleaseNotes={openReleaseNotes}
				{...(reading?.pythonEnvironment === "unreadable"
					? { strings: { noPython: statusStrings.python.unreadable } }
					: {})}
			/>
		) : view.status === "unknown" ? (
			<VersionItem
				status="unknown"
				unknownReason={view.reason}
				strings={{ unknownNext: view.next }}
			/>
		) : (
			<VersionItem status="resolving" />
		);
	return (
		<StatusBar
			{...(status === undefined
				? {}
				: {
						workingDirectory: status.displayRoot,
						workingDirectoryFullPath: status.root,
						onCopyWorkingDirectory: () => {
							if (root === undefined) return;
							void copyToClipboard(root, statusStrings.copyPathFailed).catch(
								() => {},
							);
						},
						...(status.gitBranch === undefined
							? {}
							: { gitBranch: status.gitBranch }),
						fileSync: fileSyncItemOf(status),
					})}
			{...(pythonItemOf(reading) === undefined
				? {}
				: { python: pythonItemOf(reading) })}
			codingAgent={CODING_AGENT}
			kernelVersion={kernelVersion}
			appVersion={appVersion}
		/>
	);
}
