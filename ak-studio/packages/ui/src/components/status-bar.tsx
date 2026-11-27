// StatusBar: the 32 px bar at the bottom of the window (the `contentinfo` landmark). At the start: the working
// directory (PathChip) and the git branch. At the end: the Python environment, the file sync state and the coding
// agent's state (StatusChips: icon and label), the project's OAK version (the slot P2 fills with VersionItem) and
// the Studio's own version. Every item is optional: an item with nothing to say is not drawn. It never wraps and
// never scrolls sideways.
//
// The drop order (P2 design gate row (b), section 2 question 2, signed off 26 November 2026), as the bar narrows:
// 1. the path shrinks (cut in the middle, the folder name kept), then the branch; the start keeps at least 128 px;
// 2. then the Studio's version hides (About has it);
// 3. then the file sync and coding agent chips show their icon only (`StatusChip iconOnly`), the label kept as the
//    accessible name and shown in a tooltip (they take focus for it);
// 4. the OAK version item never hides.
// The bar measures itself: whenever its width (or an item's words) changes it starts from the full form and drops
// one step at a time until its end fits, so it settles in one pass and never flips between forms. `data-drop` says
// how far it went (1: the Studio's version hidden; 2: the chips icon-only). Stories: `At1440`, `At1100`, `At1000`.
// The window's minimum is 1000 px today (an open owner decision); the order is designed to hold there.
//
// The coding agent's item carries the AI colour on its sparkle (the AI colour marks the coding agent only).
import { IconGitBranch, IconSparkles } from "@tabler/icons-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Focusable } from "react-aria-components";
import { cn } from "../lib/utils";
import { type StatusBarStrings, uiStrings } from "../strings";
import { PathChip } from "./path-chip";
import { type Status, StatusChip } from "./status-chip";
import { Tooltip } from "./tooltip";

/** One state in the status bar: the StatusChip's status and the label to show. */
export type StatusBarState = { status: Status; label: string };

export type StatusBarProps = {
	/** The project's folder, as the person reads it ("~/code/support-triage"). */
	workingDirectory?: string;
	/**
	 * The folder's full path when `workingDirectory` is a shortened form of it (the home folder as `~`): what
	 * assistive technology reads, the tooltip, and what Copy copies (PathChip's `fullPath`). Default: the shown form.
	 */
	workingDirectoryFullPath?: string;
	onRevealWorkingDirectory?: () => void;
	onCopyWorkingDirectory?: (path: string) => void;
	/** The git branch, when the folder is a repository. */
	gitBranch?: string;
	python?: StatusBarState;
	fileSync?: StatusBarState;
	codingAgent?: StatusBarState;
	/** The project's OAK version: a VersionItem. It never hides. */
	kernelVersion?: ReactNode;
	/** The Studio's own version ("0.1.0"). */
	appVersion?: string;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<StatusBarStrings>;
	className?: string;
};

/** How far the bar has dropped: 0 the full form, 1 the Studio's version hidden, 2 the chips icon-only too. */
type Drop = 0 | 1 | 2;

/** A state chip that may go icon-only: then focusable, with its label in a tooltip and as its accessible name. */
function StateItem({
	state,
	iconOnly,
}: {
	state: StatusBarState;
	iconOnly: boolean;
}) {
	if (!iconOnly)
		return <StatusChip status={state.status} label={state.label} />;
	return (
		<Tooltip content={state.label}>
			<Focusable>
				<StatusChip
					status={state.status}
					label={state.label}
					iconOnly
					role="img"
					aria-label={state.label}
					className="rounded-sm outline-none focus-visible:focus-outline"
				/>
			</Focusable>
		</Tooltip>
	);
}

export function StatusBar({
	workingDirectory,
	workingDirectoryFullPath,
	onRevealWorkingDirectory,
	onCopyWorkingDirectory,
	gitBranch,
	python,
	fileSync,
	codingAgent,
	kernelVersion,
	appVersion,
	strings,
	className,
}: StatusBarProps) {
	const text = { ...uiStrings.statusBar, ...strings };
	const barRef = useRef<HTMLElement>(null);
	const endRef = useRef<HTMLDivElement>(null);
	// The version item's slot, held as state: a version passed after mount (the shell mounts before the version is
	// read) is observed from the moment it appears.
	const [versionSlot, setVersionSlot] = useState<HTMLSpanElement | null>(null);
	const [fit, setFit] = useState<{ drop: Drop; pass: number }>({
		drop: 0,
		pass: 0,
	});
	// The words that change the end's width: a change starts the measure again from the full form.
	const words = [
		python?.label,
		fileSync?.label,
		codingAgent?.label,
		appVersion,
		kernelVersion ? "version" : "",
	].join("\n");
	const restart = useCallback(
		() => setFit((f) => ({ drop: 0, pass: f.pass + 1 })),
		[],
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `words` is the trigger, not read inside
	useLayoutEffect(restart, [words, restart]);
	useEffect(() => {
		const bar = barRef.current;
		if (!bar) return;
		// The bar's width and the version item's size (its words come from the caller): never the chips, which change
		// as it drops, so a drop never starts a new measure. A size that differs from the last one seen measures again.
		const version = versionSlot;
		const sizes = () =>
			`${bar.getBoundingClientRect().width} ${version?.getBoundingClientRect().width ?? 0}`;
		let last = sizes();
		const observer = new ResizeObserver(() => {
			const next = sizes();
			if (next === last) return;
			last = next;
			restart();
		});
		observer.observe(bar);
		if (version) observer.observe(version);
		// A web font arriving changes every label's width.
		document.fonts?.addEventListener("loadingdone", restart);
		return () => {
			observer.disconnect();
			document.fonts?.removeEventListener("loadingdone", restart);
		};
	}, [restart, versionSlot]);
	// One step at a time, until the end fits (or nothing more can go).
	useLayoutEffect(() => {
		const end = endRef.current;
		if (!end || fit.drop >= 2) return;
		if (end.scrollWidth > end.clientWidth + 0.5)
			setFit((f) => ({ ...f, drop: (f.drop + 1) as Drop }));
	}, [fit]);
	const iconOnly = fit.drop >= 2;
	return (
		<footer
			ref={barRef}
			data-slot="status-bar"
			data-drop={fit.drop || undefined}
			className={cn(
				"flex h-control-m w-full min-w-0 shrink-0 items-center gap-4 overflow-hidden border-t border-border-default bg-surface-raised px-3 text-ui-sm text-text",
				className,
			)}
		>
			<div
				data-slot="status-bar-start"
				className="flex min-w-32 flex-1 items-center gap-4 overflow-hidden"
			>
				{workingDirectory ? (
					<PathChip
						path={workingDirectory}
						{...(workingDirectoryFullPath === undefined
							? {}
							: { fullPath: workingDirectoryFullPath })}
						onReveal={onRevealWorkingDirectory}
						onCopy={onCopyWorkingDirectory}
						// The chip shrinks to its actions and a few characters of the name, cut at its start with an ellipsis.
						className={cn(
							"shrink",
							onRevealWorkingDirectory || onCopyWorkingDirectory
								? "min-w-24"
								: "min-w-0",
						)}
					/>
				) : null}
				{gitBranch ? (
					<span
						data-slot="git-branch"
						className="flex min-w-0 shrink items-center gap-1.5"
					>
						<IconGitBranch aria-hidden="true" className="size-4 shrink-0" />
						<span className="sr-only">{text.gitBranch}</span>
						<span className="truncate mono-literal">{gitBranch}</span>
					</span>
				) : null}
			</div>
			<div
				ref={endRef}
				data-slot="status-bar-end"
				className="flex min-w-0 shrink items-center gap-3 overflow-hidden *:shrink-0"
			>
				{python ? (
					<StatusChip status={python.status} label={python.label} />
				) : null}
				{fileSync ? (
					<span data-slot="file-sync" className="flex items-center">
						<StateItem state={fileSync} iconOnly={iconOnly} />
					</span>
				) : null}
				{codingAgent ? (
					<span data-slot="coding-agent" className="flex items-center gap-1.5">
						<IconSparkles
							aria-hidden="true"
							className="size-4 shrink-0 text-text-accent-ai"
						/>
						<StateItem state={codingAgent} iconOnly={iconOnly} />
					</span>
				) : null}
				{kernelVersion ? (
					<span
						ref={setVersionSlot}
						data-slot="kernel-version"
						className="flex items-center"
					>
						{kernelVersion}
					</span>
				) : null}
				{appVersion && fit.drop < 1 ? (
					<span data-slot="app-version" className="whitespace-nowrap">
						{text.appName}{" "}
						<span data-slot="app-version-number" className="mono-figures">
							{appVersion}
						</span>
					</span>
				) : null}
			</div>
		</footer>
	);
}
