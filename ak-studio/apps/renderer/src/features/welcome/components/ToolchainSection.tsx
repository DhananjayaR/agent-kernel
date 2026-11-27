// Welcome's right column, "This computer" (brief 02; P2 design gate row (a), questions 1, 2 and 4): the toolchain
// card in three tiers, red only for a required tool. Before the first result every tool reads "Checking" while the
// check runs; a later "Recheck" keeps the last result in view with the button pending. The check's job shows in the
// card while it runs (its step, "Stop", "Show commands") and, when it was stopped or failed, how it ended; a check
// that succeeded leaves only the rows. "Show commands" in the card's header opens the Commands view filtered to the
// newest check (`shell.showCommands`, the Commands dialog on Welcome). Install links open through `app.openExternal`.
import type { ToolId, ToolState } from "@ak-studio/contract";
import { TOOL_IDS } from "@ak-studio/contract";
import { ToolchainCard, type ToolchainCardRow } from "@ak-studio/ui";
import { findCommand } from "../../../shared/commands/runCommand";
import { runReported } from "../../../shared/commands/runReported";
import { copyToClipboard } from "../../../shared/patterns/clipboard";
import { ErrorView } from "../../../shared/patterns/ErrorView";
import {
	JobProgress,
	SHOW_COMMANDS_COMMAND,
} from "../../../shared/patterns/JobProgress";
import type { ToolchainCheck } from "../model/useToolchainCheck";
import { welcomeStrings } from "../strings";

/** The required, feature and optional tiers, from the contract (the card groups by them). */
const CHECKING_ROWS = (openLink: (url: string) => void): ToolchainCardRow[] =>
	TOOL_IDS.map((id) =>
		row({ id, tier: tierOf(id), state: "missing" }, openLink, true),
	);

function tierOf(id: ToolId): ToolState["tier"] {
	if (id === "python" || id === "uv") return "required";
	if (id === "git") return "optional";
	return "feature";
}

function row(
	tool: ToolState,
	openLink: (url: string) => void,
	checking = false,
): ToolchainCardRow {
	const words = welcomeStrings.tools[tool.id];
	const { installUrl } = tool;
	return {
		id: tool.id,
		tool: words.name,
		neededFor: words.neededFor,
		tier: tool.tier,
		state: checking ? "checking" : tool.state,
		...(tool.path === undefined
			? {}
			: { path: tool.displayPath ?? tool.path, fullPath: tool.path }),
		...(tool.version === undefined ? {} : { version: tool.version }),
		...(installUrl === undefined
			? {}
			: { onInstall: () => openLink(installUrl) }),
		onCopyPath: (path: string) => {
			void copyToClipboard(path, welcomeStrings.copyPathFailed).catch(() => {});
		},
	};
}

export interface ToolchainSectionProps {
	check: ToolchainCheck;
	/** Opens an install page (`app.openExternal`). */
	openLink: (url: string) => void;
}

export function ToolchainSection({ check, openLink }: ToolchainSectionProps) {
	const { tools, job, jobId, checking } = check;
	const rows = tools
		? tools.map((tool) => row(tool, openLink))
		: checking
			? CHECKING_ROWS(openLink)
			: [];
	const showJob =
		jobId !== undefined && job !== undefined && job.state !== "succeeded";
	const showCommands =
		jobId !== undefined && findCommand(SHOW_COMMANDS_COMMAND)
			? () => runReported(SHOW_COMMANDS_COMMAND, { jobId })
			: undefined;
	return (
		<ToolchainCard
			rows={rows}
			onRecheck={check.recheck}
			isChecking={checking}
			onShowCommands={showCommands}
			job={
				showJob || check.error ? (
					<div className="flex flex-col gap-3">
						{check.error ? <ErrorView error={check.error} /> : null}
						{showJob ? <JobProgress jobId={jobId} /> : null}
					</div>
				) : undefined
			}
		/>
	);
}
