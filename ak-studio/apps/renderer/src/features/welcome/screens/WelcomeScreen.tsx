// The Welcome screen, mounted at /welcome (manifest.ts) outside the shell: what the app shows with no project open
// (P2 ruling 20). Brief 02 and P2 design gate row (a), signed off 26 November 2026: two columns, opening a project on
// the left and this computer's toolchain on the right.
//
// Left, "Open a project", in reading order:
// - the folder line, in every view ("A project is a folder on this computer. ...");
// - when a required tool is missing or the wrong version, a danger banner naming only those tools, with an install
//   link each (first launch and missing tools in one view, question 1);
// - "Open folder", the primary action in P2 (also on first launch, until P4), always enabled; "New project" and
//   "Describe a project" in place but not runnable, with the caption saying they arrive in a later build, and New
//   project's reason when a required tool is missing ("New project needs uv.");
// - the opening job (`project.open`), inline under the actions once it has run for one second (P1b row a, question
//   4), with "Stop" and "Show commands"; and how it ended, when it stopped or failed;
// - "Recent" (RecentList), or on first launch what that list is for.
// Right: "This computer" (ToolchainSection): the check starts once when Welcome first shows with no result.
//
// An open that finds no OAK project, or a folder the app may not read, shows its modal (NotAProjectModal). "Toolchain
// settings" is left out until P4; the top bar's settings control opens the settings dialog (Root's bare layout).
import type { Job, JobResultOf, StudioError } from "@ak-studio/contract";
import { Button, InlineBanner, TextLink } from "@ak-studio/ui";
import { useState } from "react";
import { useNow } from "../../../shared/patterns/clock";
import { ErrorView } from "../../../shared/patterns/ErrorView";
import { JobProgress } from "../../../shared/patterns/JobProgress";
import { failureOf } from "../../../shared/patterns/presentError";
import { requestStudio } from "../../../shared/query/hooks";
import { NotAProjectModal } from "../components/NotAProjectModal";
import { RecentList } from "../components/RecentList";
import { ToolchainSection } from "../components/ToolchainSection";
import { folderNameOf, modalKindOf, useOpening } from "../model/useOpening";
import { useToolchainCheck } from "../model/useToolchainCheck";
import { welcomeStrings } from "../strings";

/** The opening job shows from this long (feedback timing: a labelled job for anything over one second). */
export const OPENING_SHOWN_FROM_MS = 1000;

const LIVE: ReadonlySet<Job["state"]> = new Set([
	"queued",
	"running",
	"waiting-for-user",
]);

/** Whether the opening job shows inline: running for a second, or ended in a way no modal or shell shows. */
export function showOpening(job: Job | undefined, now: number): boolean {
	if (!job) return false;
	if (LIVE.has(job.state))
		return (
			job.startedAt !== undefined &&
			now - job.startedAt >= OPENING_SHOWN_FROM_MS
		);
	if (modalKindOf(job) !== undefined) return false;
	if (job.state === "succeeded")
		return (
			(job.result as JobResultOf<"project.open"> | undefined)?.outcome ===
			"stayed"
		);
	return true;
}

export function WelcomeScreen() {
	const opening = useOpening();
	const check = useToolchainCheck();
	const [linkError, setLinkError] = useState<StudioError>();
	const live = opening.job !== undefined && LIVE.has(opening.job.state);
	const now = useNow(live);

	const openLink = (url: string) => {
		setLinkError(undefined);
		requestStudio("app.openExternal", { url }).catch((reason: unknown) =>
			setLinkError(failureOf(reason)),
		);
	};
	const missing = (check.tools ?? []).filter(
		(tool) => tool.tier === "required" && tool.state !== "found",
	);
	const missingNames = missing.map(
		(tool) => welcomeStrings.tools[tool.id].name,
	);
	const error = opening.error ?? linkError;

	return (
		<div className="mx-auto grid w-full max-w-6xl grid-cols-2 items-start gap-8 p-8">
			<div className="flex min-w-0 flex-col gap-4">
				<div className="flex flex-col gap-1">
					<h2 className="font-heading text-ui-xl font-bold text-text">
						{welcomeStrings.heading}
					</h2>
					<p className="text-ui text-text-muted break-words">
						{welcomeStrings.folderLine}
					</p>
				</div>
				{missing.length > 0 ? (
					<InlineBanner
						tone="danger"
						title={welcomeStrings.installRequired(missingNames)}
					>
						<div className="flex flex-col gap-2">
							<p className="break-words">
								{welcomeStrings.installRequiredDetail(missing.length)}
							</p>
							<ul className="flex flex-wrap gap-x-4 gap-y-1">
								{missing.map((tool) => {
									const url = tool.installUrl;
									return url === undefined ? null : (
										<li key={tool.id}>
											<TextLink onPress={() => openLink(url)}>
												{welcomeStrings.howToInstall(
													welcomeStrings.tools[tool.id].name,
												)}
											</TextLink>
										</li>
									);
								})}
							</ul>
						</div>
					</InlineBanner>
				) : null}
				<div className="flex flex-col gap-2">
					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="primary"
							onPress={() => {
								void opening.openFolder();
							}}
						>
							{welcomeStrings.openFolder}
						</Button>
						<Button
							variant="secondary"
							isDisabled
							aria-describedby="welcome-not-yet"
						>
							{welcomeStrings.newProject}
						</Button>
						<Button variant="ai" isDisabled aria-describedby="welcome-not-yet">
							{welcomeStrings.describeProject}
						</Button>
					</div>
					<div
						id="welcome-not-yet"
						className="flex flex-col text-ui-sm text-text-muted"
					>
						{missing.length > 0 ? (
							<span>{welcomeStrings.newProjectNeeds(missingNames)}</span>
						) : null}
						<span>{welcomeStrings.laterBuild}</span>
					</div>
				</div>
				{error ? <ErrorView error={error} /> : null}
				{opening.jobId !== undefined && showOpening(opening.job, now) ? (
					<JobProgress
						jobId={opening.jobId}
						title={welcomeStrings.opening(folderNameOf(opening.path ?? ""))}
						renderResult={() => welcomeStrings.stayed}
					/>
				) : null}
				<RecentList
					onOpen={(root) => {
						void opening.open(root);
					}}
				/>
			</div>
			<ToolchainSection check={check} openLink={openLink} />
			<NotAProjectModal
				kind={opening.modal}
				folder={folderNameOf(opening.path ?? "")}
				onCancel={opening.dismiss}
				onChooseAnother={() => {
					opening.dismiss();
					void opening.openFolder();
				}}
				onTryAgain={() => {
					opening.dismiss();
					if (opening.path !== undefined) void opening.open(opening.path);
				}}
			/>
		</div>
	);
}
