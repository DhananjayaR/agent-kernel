// RecentProjectRow: a project Welcome lists under "Recent" (brief 02; P2 design gate row (a), section 1 question 3,
// signed off 26 November 2026). Two lines, so nothing is cut at 1000 px: the name (pressing it opens the project),
// the OAK version and when it was last opened; then the path as a PathChip and the frameworks it uses as Tags,
// which wrap first when the row is narrow.
//
// The version is text, not a StatusChip (the same VersionText as the status bar's item), recorded when the project
// was last opened (Welcome reads no project files): "OAK 0.10.2"; "OAK 0.9.3 · read-only" with the warning icon;
// "OAK 0.12.0 · newer" with the info icon; "OAK >=0.10 · not installed" with the not-set-up icon. No version on
// record (never opened far enough to read one): nothing is shown.
//
// "Folder not found": the row keeps its place, the name is no longer pressable, and the error family's banner form
// (StateMessage) says so inside the row with "Remove from list". The banner is static (no live role): it is there
// when Welcome shows, so a list of stale rows is not read out on load (P2 Task 13).
//
// The row itself is not a button: the PathChip's own actions sit inside it, and a button may not hold buttons.
import type { HTMLAttributes } from "react";
import { cn } from "../lib/utils";
import {
	fillString,
	type RecentProjectRowStrings,
	uiStrings,
} from "../strings";
import { Button } from "./button";
import { PathChip } from "./path-chip";
import { StateMessage } from "./state-message";
import { Tag } from "./tag";
import { type KernelVersion, VersionText } from "./version-item";

export type RecentProjectRowProps = Omit<
	HTMLAttributes<HTMLDivElement>,
	"children"
> & {
	/** The project's folder name ("support-triage"). */
	name: string;
	/** Its path, as the person reads it ("~/code/support-triage"). */
	path: string;
	/** The full path when `path` is shortened (PathChip's `fullPath`): read out, the tooltip, and what Copy copies. */
	fullPath?: string;
	/** The frameworks it uses ("OpenAI Agents SDK"). */
	frameworks?: readonly string[];
	/** Its OAK version when it was last opened: a version, or the constraint, and the note. */
	version?: KernelVersion;
	/** When it was last opened, as words ("today", "3 days ago"). */
	lastOpened?: string;
	/** The folder is gone or cannot be read: the "Folder not found" form. */
	missing?: boolean;
	/** Opens the project (pressing the name). */
	onOpen?: () => void;
	/** Removes it from the list ("Remove from list", in the missing form). */
	onRemove?: () => void;
	onRevealPath?: () => void;
	onCopyPath?: (path: string) => void;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<RecentProjectRowStrings>;
};

export function RecentProjectRow({
	name,
	path,
	fullPath,
	frameworks = [],
	version,
	lastOpened,
	missing = false,
	onOpen,
	onRemove,
	onRevealPath,
	onCopyPath,
	strings,
	className,
	...props
}: RecentProjectRowProps) {
	const text = { ...uiStrings.recentProjectRow, ...strings };
	return (
		<div
			data-slot="recent-project-row"
			data-missing={missing || undefined}
			className={cn("flex min-w-0 flex-col gap-1 px-edge py-2", className)}
			{...props}
		>
			<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
				{missing || !onOpen ? (
					<span className="min-w-0 text-ui font-action text-text wrap-anywhere">
						{name}
					</span>
				) : (
					<Button
						variant="ghost"
						aria-label={fillString(text.open, { name })}
						className="-ms-3 h-auto min-h-control-m max-w-full justify-start text-start whitespace-normal wrap-anywhere"
						onPress={onOpen}
					>
						{name}
					</Button>
				)}
				<span className="flex-1" />
				{version && !missing ? (
					<VersionText
						kernel={version}
						words={text}
						className="text-ui-sm text-text"
					/>
				) : null}
				{lastOpened && !missing ? (
					<span className="text-ui-sm whitespace-nowrap text-text-muted">
						<span className="sr-only">{text.lastOpened} </span>
						{lastOpened}
					</span>
				) : null}
			</div>
			<div className="flex min-w-0 flex-wrap items-center gap-2">
				<PathChip
					path={path}
					fullPath={fullPath}
					onReveal={missing ? undefined : onRevealPath}
					onCopy={onCopyPath}
					className="min-w-0"
				/>
				{frameworks.length > 0 && !missing ? (
					<ul
						aria-label={text.frameworks}
						className="flex min-w-0 flex-wrap gap-1"
					>
						{frameworks.map((framework) => (
							<li key={framework} className="flex min-w-0">
								<Tag>{framework}</Tag>
							</li>
						))}
					</ul>
				) : null}
			</div>
			{missing ? (
				<StateMessage
					kind="error"
					frame="banner"
					bannerRole="none"
					title={text.folderMissing}
					description={text.folderMissingDetail}
					action={
						onRemove ? { label: text.remove, onAction: onRemove } : undefined
					}
					className="mt-1"
				/>
			) : null}
		</div>
	);
}
