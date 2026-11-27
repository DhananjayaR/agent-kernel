// PathChip: a file or folder path. The one component for it: never plain text or a link. Written by hand
// (shadcn has no equivalent). 24 px in monospace, the 8 px control radius, a decorative hairline. A long path is cut in the
// middle: the folders shrink with an ellipsis and the last segment (the file name) stays whole; only when the name
// alone is wider than the chip is it cut too, at its start ("…triage-with-escalations"), so its end is kept and the
// cut is always marked, and the actions after it stay in view (never clipped while still focusable). The full path is
// the chip's text for assistive technology and the description of each action; a shortened `path` (the home folder
// as `~`) comes with its `fullPath`, which is what they read and what Copy copies. Reveal and copy are optional
// actions with tooltips; this package makes no Electron or clipboard call, the feature passes callbacks. After a
// copy the button shows a check for a moment and a status message announces it. Copy defaults: strings.ts. A line
// (the cannot-read pattern: "Cannot read app.py at line 42") follows the name as ":42", read as "line 42"; Copy
// copies the path alone.
import { IconCheck, IconCopy, IconFolderOpen } from "@tabler/icons-react";
import {
	type HTMLAttributes,
	type ReactNode,
	useEffect,
	useId,
	useState,
} from "react";
import { Button } from "react-aria-components";
import { motion } from "../lib/styles";
import { cn } from "../lib/utils";
import { fillString, type PathChipStrings, uiStrings } from "../strings";
import { Tooltip } from "./tooltip";

/** How long the copied check stays, in milliseconds. */
const COPIED_MS = 1500;

export type PathChipProps = Omit<
	HTMLAttributes<HTMLSpanElement>,
	"children" | "onCopy"
> & {
	/** The path as the user should read it: relative to the project where it can be, or with the home folder as `~`. */
	path: string;
	/**
	 * The full path, when `path` is a shortened form of it (`~/code/x` for `/home/me/code/x`): what assistive
	 * technology reads, the tooltip, and what Copy copies. Default: `path`.
	 */
	fullPath?: string;
	/** A line in the file (1-based): shown after the name, not part of the copied path. */
	line?: number;
	/** Shows a "Reveal in file manager" button that calls this. */
	onReveal?: () => void;
	/** Shows a "Copy path" button that calls this with the path. */
	onCopy?: (path: string) => void;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<PathChipStrings>;
};

/** Splits a path into its folders (with the trailing separator) and its last segment. */
export function splitPath(path: string): { folders: string; name: string } {
	const trimmed = path.replace(/[\\/]+$/, "");
	const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
	if (cut < 0) return { folders: "", name: path };
	return { folders: path.slice(0, cut + 1), name: path.slice(cut + 1) };
}

function ChipAction({
	label,
	describedBy,
	onPress,
	children,
}: {
	label: string;
	describedBy: string;
	onPress: () => void;
	children: ReactNode;
}) {
	return (
		<Tooltip content={label}>
			<Button
				aria-label={label}
				aria-describedby={describedBy}
				onPress={onPress}
				className={cn(
					"press focus-ring flex size-control-s shrink-0 cursor-default items-center justify-center rounded-control text-text outline-none",
					motion,
					"data-hovered:bg-fill data-pressed:bg-fill-hover",
					"[&_svg]:size-4",
				)}
			>
				{children}
			</Button>
		</Tooltip>
	);
}

export function PathChip({
	path,
	fullPath,
	line,
	onReveal,
	onCopy,
	strings,
	className,
	...props
}: PathChipProps) {
	const text = { ...uiStrings.pathChip, ...strings };
	const pathId = useId();
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const hasActions = Boolean(onReveal || onCopy);
	const { folders, name } = splitPath(path);
	const full = fullPath === undefined || fullPath === "" ? path : fullPath;

	return (
		<span
			data-slot="path-chip"
			title={line === undefined ? full : `${full}:${line}`}
			className={cn(
				"inline-flex h-control-s max-w-full min-w-0 items-center rounded-control pl-2.5 mono-literal text-ui-sm text-text",
				"ring-1 ring-border-default ring-inset",
				hasActions ? "pr-0" : "pr-2.5",
				className,
			)}
			{...props}
		>
			<span id={pathId} className="sr-only">
				{line === undefined
					? full
					: fillString(text.atLine, { path: full, line })}
			</span>
			<span aria-hidden="true" className="flex min-w-0 whitespace-pre">
				<span className="min-w-0 truncate">{folders}</span>
				{/* Right-to-left only for which side is cut: the ellipsis goes at the start; the text itself reads left to right. */}
				<span
					data-slot="path-name"
					dir="rtl"
					className="max-w-full shrink-0 truncate"
				>
					<span dir="ltr">{name}</span>
				</span>
				{line === undefined ? null : <span className="shrink-0">:{line}</span>}
			</span>
			{hasActions ? <span className="w-1 shrink-0" /> : null}
			{onReveal ? (
				<ChipAction label={text.reveal} describedBy={pathId} onPress={onReveal}>
					<IconFolderOpen aria-hidden="true" />
				</ChipAction>
			) : null}
			{onCopy ? (
				<ChipAction
					label={text.copy}
					describedBy={pathId}
					onPress={() => {
						onCopy(full);
						setCopied(true);
					}}
				>
					{copied ? (
						<IconCheck aria-hidden="true" />
					) : (
						<IconCopy aria-hidden="true" />
					)}
				</ChipAction>
			) : null}
			{onCopy ? (
				<span role="status" className="sr-only">
					{copied ? text.copied : ""}
				</span>
			) : null}
		</span>
	);
}
