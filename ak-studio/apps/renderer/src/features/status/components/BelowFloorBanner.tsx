// The below-floor banner (P2 Task 15; P2 design gate row (b), section 2 question 1, recommendation A, signed off
// 26 November 2026): the Status feature's `shellBanner` slot, which the shell shows full width under the top bar on
// every tab. While the open project's OAK version is below the floor, an InlineBanner in the warning tone (icon and
// words, never colour alone): "This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens
// read-only." (worded for a constraint when only that is known), then "To change it here, upgrade OAK in this
// project:" and the upgrade command in a CodeBlock with Copy (kernel-catalog's, from the project's own dependency line
// raised to the floor; the Studio shows it and never runs it), and "Release notes". It cannot be dismissed: the state
// lasts until the project changes, and it goes when `pyproject.toml` or `uv.lock` changes and the version re-resolves
// at or above the floor. Nothing is drawn otherwise, newer than the Studio knows included (no banner and no toast for
// that: the version item says it).
import type { ProjectId } from "@ak-studio/contract";
import { Button, CodeBlock, InlineBanner } from "@ak-studio/ui";
import { useCurrentProjectId } from "../../../shared/project/currentProject";
import { useVersionView } from "../model/useVersionView";
import { belowFloorTitle } from "../model/version";
import { statusStrings } from "../strings";

const text = statusStrings.belowFloor;

/** The `shellBanner` slot: the below-floor warning, or nothing. */
export function BelowFloorBanner() {
	const projectId = useCurrentProjectId();
	if (projectId === undefined) return null;
	return <ProjectBelowFloorBanner projectId={projectId} />;
}

function ProjectBelowFloorBanner({ projectId }: { projectId: ProjectId }) {
	const { view, copyCommand, openReleaseNotes } = useVersionView(projectId);
	if (view.status !== "known" || view.note !== "readOnly") return null;
	return (
		<div data-slot="below-floor-banner" className="px-4 pt-3">
			<InlineBanner
				tone="warning"
				title={belowFloorTitle(view)}
				actions={
					<Button variant="outline" onPress={openReleaseNotes}>
						{text.releaseNotes}
					</Button>
				}
			>
				{view.upgradeCommand === undefined ? (
					<p className="break-words">{text.upgradeNoCommand(view.floor)}</p>
				) : (
					<div className="flex flex-col gap-2">
						<p className="break-words">{text.upgrade}</p>
						<CodeBlock
							code={view.upgradeCommand}
							label={text.command}
							onCopy={copyCommand}
							className="w-full max-w-160"
						/>
						<p className="text-ui-sm text-text-muted">{text.commandHint}</p>
					</div>
				)}
			</InlineBanner>
		</div>
	);
}
