// ToolchainRow and ToolchainCard: the tools on this computer, as Welcome checks them (brief 01 `ToolchainRow`; P2
// design gate row (a), section 1 question 2, signed off 26 November 2026: three tiers, red only where the app
// cannot work).
//
// A row: the tool, what it is needed for, where it was found (the path as a PathChip and the version in monospace),
// its state as a StatusChip, and an install link (TextLink: link semantics, it opens a page) only when action is
// needed (missing or the wrong version):
//
// | State         | Needed for everything ("required") | Needed by some features, or optional |
// | ------------- | ---------------------------------- | ------------------------------------ |
// | found         | passed, "Found"                    | passed, "Found"                      |
// | missing       | failed, "Missing"                  | not set up, "Not installed"          |
// | wrong version | failed, "Wrong version"            | not set up, "Wrong version"          |
// | checking      | running, "Checking"                | running, "Checking"                  |
//
// The card groups rows under "Needed for everything", "Needed by some features" and "Optional" (a group with no
// rows is left out), with "Recheck" and "Show commands" in its header and a slot for the detection job's progress
// (JobProgress, placed by Welcome). The banner naming the missing required tools belongs to Welcome's left column,
// not the card.
//
// Presentational: Welcome fills it from `toolchain.status`. The tool's name and what it is needed for are the
// caller's words; the install link is a callback (the app opens the page; this package opens nothing).
import { IconRefresh, IconTerminal2 } from "@tabler/icons-react";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../lib/utils";
import {
	fillString,
	type ToolchainCardStrings,
	type ToolchainRowStrings,
	uiStrings,
} from "../strings";
import { Button } from "./button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./card";
import { PathChip } from "./path-chip";
import { type Status, StatusChip } from "./status-chip";
import { TextLink } from "./text-link";

/** Which features need the tool: everything (Python, uv), some features (Terraform, Docker, ...), or none. */
export type ToolTier = "required" | "feature" | "optional";

export type ToolState = "found" | "missing" | "wrongVersion" | "checking";

/** The StatusChip state and label for a tool: red only for a required tool. */
export function toolStatus(
	tier: ToolTier,
	state: ToolState,
	text: ToolchainRowStrings,
): { status: Status; label: string } {
	if (state === "found") return { status: "passed", label: text.found };
	if (state === "checking") return { status: "running", label: text.checking };
	const required = tier === "required";
	if (state === "missing")
		return required
			? { status: "failed", label: text.missing }
			: { status: "not-set-up", label: text.notInstalled };
	return {
		status: required ? "failed" : "not-set-up",
		label: text.wrongVersion,
	};
}

export type ToolchainRowProps = Omit<
	HTMLAttributes<HTMLDivElement>,
	"children"
> & {
	/** The tool as the person knows it ("Python 3.12 or 3.13", "uv", "Terraform"). */
	tool: string;
	/** What it is needed for ("Everything", "Deploy. Only deploying is affected."). */
	neededFor: string;
	tier: ToolTier;
	state: ToolState;
	/** Where it was found, as the person reads it ("~/.local/bin/uv"). */
	path?: string;
	/** The full path when `path` is shortened (PathChip's `fullPath`). */
	fullPath?: string;
	/** The version it reported ("3.12.4"). */
	version?: string;
	/** Opens the tool's install page; the link shows only when the tool is missing or the wrong version. */
	onInstall?: () => void;
	onRevealPath?: () => void;
	onCopyPath?: (path: string) => void;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<ToolchainRowStrings>;
};

export function ToolchainRow({
	tool,
	neededFor,
	tier,
	state,
	path,
	fullPath,
	version,
	onInstall,
	onRevealPath,
	onCopyPath,
	strings,
	className,
	...props
}: ToolchainRowProps) {
	const text = { ...uiStrings.toolchainRow, ...strings };
	const { status, label } = toolStatus(tier, state, text);
	const needsAction = state === "missing" || state === "wrongVersion";
	const hasPath = path !== undefined && path !== "";
	const hasVersion = version !== undefined && version !== "";
	return (
		<div
			data-slot="toolchain-row"
			data-tier={tier}
			data-state={state}
			className={cn(
				"flex min-h-row min-w-0 items-start gap-3 px-edge py-2",
				className,
			)}
			{...props}
		>
			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<span className="text-ui font-action text-text wrap-anywhere">
					{tool}
				</span>
				<span className="text-ui-sm text-text-muted break-words">
					{neededFor}
				</span>
				{state !== "checking" && (hasPath || hasVersion) ? (
					<span
						data-slot="tool-location"
						className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-ui-sm text-text"
					>
						<span className="sr-only">{text.foundAt}</span>
						{hasPath ? (
							<PathChip
								path={path}
								fullPath={fullPath}
								onReveal={onRevealPath}
								onCopy={onCopyPath}
								className="min-w-0"
							/>
						) : null}
						{hasVersion ? (
							<span className="flex min-w-0 items-center gap-1.5">
								{hasPath ? (
									<span aria-hidden="true" className="text-text-muted">
										·
									</span>
								) : null}
								<span className="mono-literal wrap-anywhere">{version}</span>
							</span>
						) : null}
					</span>
				) : null}
				{needsAction && onInstall ? (
					<div>
						<TextLink
							aria-label={fillString(text.installName, { tool })}
							onPress={onInstall}
							className="text-ui-sm"
						>
							{text.install}
						</TextLink>
					</div>
				) : null}
			</div>
			<StatusChip status={status} label={label} className="mt-1" />
		</div>
	);
}

/** One row of the card: a row's props and a key. */
export type ToolchainCardRow = ToolchainRowProps & { id: string };

const TIERS: ReadonlyArray<{
	tier: ToolTier;
	heading: keyof ToolchainCardStrings;
}> = [
	{ tier: "required", heading: "required" },
	{ tier: "feature", heading: "feature" },
	{ tier: "optional", heading: "optional" },
];

export type ToolchainCardProps = Omit<
	HTMLAttributes<HTMLDivElement>,
	"children"
> & {
	/** Every tool, in the order to show within its tier. */
	rows: readonly ToolchainCardRow[];
	/** Runs the check again; "Recheck" shows when given. */
	onRecheck?: () => void;
	/** The check is running: "Recheck" shows it is pending. */
	isChecking?: boolean;
	/** Opens the detection job's commands; "Show commands" shows when given. */
	onShowCommands?: () => void;
	/** The detection job's progress (JobProgress), above the tiers. */
	job?: ReactNode;
	/** The card title's heading level (default 2); the tiers' headings are one level below. */
	headingLevel?: 2 | 3;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<ToolchainCardStrings>;
	/** Overrides of each row's default copy. */
	rowStrings?: Partial<ToolchainRowStrings>;
};

export function ToolchainCard({
	rows,
	onRecheck,
	isChecking = false,
	onShowCommands,
	job,
	headingLevel = 2,
	strings,
	rowStrings,
	className,
	...props
}: ToolchainCardProps) {
	const text = { ...uiStrings.toolchainCard, ...strings };
	const TierHeading = headingLevel === 2 ? "h3" : "h4";
	return (
		<Card
			data-slot="toolchain-card"
			className={cn("min-w-0", className)}
			{...props}
		>
			<CardHeader>
				<CardTitle level={headingLevel}>{text.title}</CardTitle>
				{onRecheck || onShowCommands ? (
					<CardAction className="flex items-center gap-1">
						{onShowCommands ? (
							<Button
								variant="ghost"
								icon={<IconTerminal2 aria-hidden="true" />}
								onPress={onShowCommands}
							>
								{text.showCommands}
							</Button>
						) : null}
						{onRecheck ? (
							<Button
								variant="secondary"
								icon={<IconRefresh aria-hidden="true" />}
								isPending={isChecking}
								onPress={onRecheck}
							>
								{text.recheck}
							</Button>
						) : null}
					</CardAction>
				) : null}
			</CardHeader>
			<CardContent className="gap-4">
				{job}
				{TIERS.map(({ tier, heading }) => {
					const inTier = rows.filter((row) => row.tier === tier);
					if (inTier.length === 0) return null;
					return (
						<section
							key={tier}
							data-slot="toolchain-tier"
							data-tier={tier}
							className="flex flex-col"
						>
							<TierHeading className="px-edge pb-1 text-ui-sm font-action text-text-muted">
								{text[heading]}
							</TierHeading>
							<ul className="flex flex-col divide-y divide-border-default">
								{inTier.map(({ id, strings: own, ...row }) => (
									<li key={id}>
										<ToolchainRow
											{...row}
											strings={{ ...rowStrings, ...own }}
										/>
									</li>
								))}
							</ul>
						</section>
					);
				})}
			</CardContent>
		</Card>
	);
}
