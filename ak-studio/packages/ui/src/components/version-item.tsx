// VersionItem: the project's OAK version in the status bar (P2 design gate row (b), signed off 26 November 2026),
// pressable, with VersionPopover. The version is a fact, not a state, so the item is quiet text, not a StatusChip.
// An off state adds an icon and a word, never colour alone (the icons are the ones InlineBanner uses):
//
// | State           | Item                                        | Popover adds                                     |
// | --------------- | ------------------------------------------- | ------------------------------------------------ |
// | supported       | "OAK 0.10.2"                                | nothing                                          |
// | not installed   | "OAK >=0.10 · not installed", not-set-up    | why; the command only when one is given          |
// | below the floor | "OAK 0.9.3 · read-only", warning            | why; the upgrade command to copy, when given     |
// | newer           | "OAK 0.12.0 · Studio update available", info | "This Studio knows OAK up to {knownUpTo}. ..."   |
//
// The popover (Popover, solid, focus in and back to the item) lists where the version came from (installed in the
// environment, from `uv.lock`, or from `pyproject.toml`, not installed yet), the Python version, the frameworks
// installed and the extras on the project's dependency line; then, in an off state, the reason, the upgrade command
// in a CodeBlock with Copy (only when the caller gives one: a project with no safe dependency line has none; the
// Studio shows it and never runs it) and "Release notes" when the caller can open them.
//
// Presentational: the renderer's status feature fills it from `kernel.version` (Task 15). The version and its
// words are data (`version`, `constraint`, `note`), the same shape RecentProjectRow takes; `VersionText` draws both.
// The version is `mono-literal` (`>=0.10` never draws as a ligature).
//
// Two states without a version (P2 plan, Task 15): `resolving` ("Reading the OAK version" with a spinner, not
// pressable) while the version is read, and `unknown` ("OAK version unknown" with the warning icon) when it could not
// be; its popover gives the reason the caller passes and what to do, and no command. The item never vanishes while a
// project is open. The popover is Popover M (440 px, `popover-m`) so the upgrade command shows whole.
//
// The item sits in the 32 px status bar, which clips anything past its edge, so its focus ring is drawn inside.
import {
	IconAlertTriangle,
	IconCircleDashed,
	IconInfoCircle,
	IconLoader2,
} from "@tabler/icons-react";
import { Fragment, type ReactNode } from "react";
import { Button as AriaButton } from "react-aria-components";
import { motion } from "../lib/styles";
import { cn } from "../lib/utils";
import { fillString, uiStrings, type VersionItemStrings } from "../strings";
import { Button } from "./button";
import { CodeBlock } from "./code-block";
import { Popover } from "./popover";
import { Tag } from "./tag";

/** An off state of the project's version: below the floor, newer than the Studio knows, or not installed yet. */
export type KernelVersionNote = "readOnly" | "newer" | "notInstalled";

/** The project's OAK version as data: a resolved version, or the constraint when none is installed, and its note. */
export type KernelVersion = {
	/** The resolved version ("0.10.2"). */
	version?: string;
	/** The project's constraint (">=0.10"), shown when there is no resolved version. */
	constraint?: string;
	note?: KernelVersionNote;
};

/** The words VersionText uses: "OAK {version}" and one word per note. */
export type VersionWords = {
	version: string;
	readOnly: string;
	newer: string;
	notInstalled: string;
};

const NOTE_ICON: Record<KernelVersionNote, ReactNode> = {
	readOnly: (
		<IconAlertTriangle
			aria-hidden="true"
			className="size-4 shrink-0 text-text-status-warning"
		/>
	),
	newer: (
		<IconInfoCircle aria-hidden="true" className="size-4 shrink-0 text-text" />
	),
	notInstalled: (
		<IconCircleDashed
			aria-hidden="true"
			className="size-4 shrink-0 text-text-muted"
		/>
	),
};

/** What to show as the version: the resolved one, else the constraint; nothing for a missing or empty value. */
export function displayVersion(kernel: KernelVersion): string | undefined {
	if (kernel.version) return kernel.version;
	if (kernel.constraint) return kernel.constraint;
	return undefined;
}

/**
 * "OAK 0.10.2", or with a note its icon and word ("OAK 0.9.3 · read-only"). Draws nothing when there is no version
 * and no constraint. The status bar's item and Welcome's recent rows use it with their own words.
 */
export function VersionText({
	kernel,
	words,
	className,
}: {
	kernel: KernelVersion;
	words: VersionWords;
	className?: string;
}) {
	const shown = displayVersion(kernel);
	if (shown === undefined) return null;
	const [before, after] = words.version.split("{version}");
	return (
		<span
			data-slot="version-text"
			data-note={kernel.note}
			className={cn(
				"inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap",
				className,
			)}
		>
			{kernel.note ? NOTE_ICON[kernel.note] : null}
			<span>
				{before}
				<span className="mono-literal">{shown}</span>
				{after}
				{kernel.note ? ` · ${words[kernel.note]}` : null}
			</span>
		</span>
	);
}

/** Fills `{path}` in a template with the path in monospace (a file or folder is literal text). */
function withPath(template: string, path: string): ReactNode {
	const parts = template.split("{path}");
	return parts.map((part, i) => (
		// The template's parts never reorder.
		// biome-ignore lint/suspicious/noArrayIndexKey: fixed split of a constant string
		<Fragment key={i}>
			{part}
			{i < parts.length - 1 ? (
				<code className="mono-literal">{path}</code>
			) : null}
		</Fragment>
	));
}

/** Where the version came from: installed in the environment, the lock file, or the constraint alone. */
export type KernelVersionSource = "installed" | "lock" | "constraint";

export type VersionPopoverDetails = {
	/** Where the version came from. Omitted: the row is left out. */
	source?: KernelVersionSource;
	/** The environment's folder, for `installed` (".venv"). */
	environment?: string;
	/** The lock file, for `lock` ("uv.lock"). */
	lockFile?: string;
	/** The file with the constraint, for `constraint` ("pyproject.toml"). */
	constraintFile?: string;
	/** The Python version and where ("3.12 (.venv)"); "" or omitted: no environment. */
	python?: string;
	/** The frameworks installed ("OpenAI Agents SDK"); omitted: the row is left out; empty: "None". */
	frameworks?: readonly string[];
	/** The extras on the project's dependency line ("openai"); omitted: the row is left out; empty: "None". */
	extras?: readonly string[];
	/** The oldest OAK version the Studio supports ("0.10"), for the read-only reason. */
	floor?: string;
	/** The newest OAK version this Studio knows ("0.10.2", the full version), for the newer reason. */
	knownUpTo?: string;
	/** The upgrade command, built from the project's own dependency line; none: no command is shown. */
	upgradeCommand?: string;
	/** Copies the command (a callback: this package makes no clipboard call). */
	onCopyCommand?: (command: string) => Promise<unknown> | undefined;
	/** Opens the release notes; "Release notes" shows only when given. */
	onOpenReleaseNotes?: () => void;
};

/** A label and value row of the popover's list. */
function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex gap-3">
			<dt className="w-20 shrink-0 text-text-muted">{label}</dt>
			<dd className="min-w-0 flex-1 wrap-anywhere">{children}</dd>
		</div>
	);
}

function TagList({
	items,
	none,
	mono = false,
}: {
	items: readonly string[];
	none: string;
	mono?: boolean;
}) {
	if (items.length === 0) return <span>{none}</span>;
	return (
		<span className="flex flex-wrap gap-1">
			{items.map((item) => (
				<Tag key={item} className={mono ? "mono-literal" : undefined}>
					{item}
				</Tag>
			))}
		</span>
	);
}

export type VersionPopoverProps = KernelVersion &
	VersionPopoverDetails & {
		/** Overrides of the default copy (strings.ts). */
		strings?: Partial<VersionItemStrings>;
	};

/**
 * The version popover's body (VersionItem opens it): the reason in an off state, the details, the command and the
 * release notes.
 */
export function VersionPopover({
	version,
	constraint,
	note,
	strings,
	...details
}: VersionPopoverProps) {
	const text = { ...uiStrings.versionItem, ...strings };
	const kernel: KernelVersion = { version, constraint, note };
	const shown = displayVersion(kernel) ?? "";
	const {
		source,
		environment = ".venv",
		lockFile = "uv.lock",
		constraintFile = "pyproject.toml",
		python,
		frameworks,
		extras,
		floor,
		knownUpTo,
		upgradeCommand,
		onCopyCommand,
		onOpenReleaseNotes,
	} = details;
	const reason =
		kernel.note === "readOnly" && floor
			? fillString(
					// Known only by its constraint: the project asks for it, it does not use it.
					kernel.version ? text.readOnlyReason : text.readOnlyConstraintReason,
					{ version: shown, floor },
				)
			: kernel.note === "newer" && knownUpTo
				? fillString(text.newerReason, { knownUpTo })
				: kernel.note === "notInstalled"
					? fillString(text.notInstalledReason, { version: shown })
					: undefined;
	// The command only where upgrading OAK helps (below the floor, not installed), and only when the caller has one.
	// A newer project needs a newer Studio, not a different OAK.
	const command =
		kernel.note === "readOnly" || kernel.note === "notInstalled"
			? upgradeCommand
			: undefined;
	return (
		<div data-slot="version-popover" className="flex flex-col gap-3">
			{reason ? <p className="break-words">{reason}</p> : null}
			<dl className="flex flex-col gap-1.5 text-ui-sm">
				{source ? (
					<Detail label={text.source}>
						{source === "installed"
							? withPath(text.sourceInstalled, environment)
							: source === "lock"
								? withPath(text.sourceLock, lockFile)
								: withPath(text.sourceConstraint, constraintFile)}
					</Detail>
				) : null}
				<Detail label={text.python}>
					{python === undefined || python === "" ? (
						text.noPython
					) : (
						<span className="mono-literal">{python}</span>
					)}
				</Detail>
				{frameworks ? (
					<Detail label={text.frameworks}>
						<TagList items={frameworks} none={text.none} />
					</Detail>
				) : null}
				{extras ? (
					<Detail label={text.extras}>
						<TagList items={extras} none={text.none} mono />
					</Detail>
				) : null}
			</dl>
			{command ? (
				<div className="flex flex-col gap-2">
					{kernel.note === "readOnly" ? <p>{text.readOnlyUpgrade}</p> : null}
					<CodeBlock
						code={command}
						label={text.command}
						onCopy={onCopyCommand}
						className="w-full"
					/>
					<p className="text-ui-sm text-text-muted">{text.commandHint}</p>
				</div>
			) : null}
			{onOpenReleaseNotes ? (
				<div>
					<Button variant="ghost" onPress={onOpenReleaseNotes}>
						{text.releaseNotes}
					</Button>
				</div>
			) : null}
		</div>
	);
}

export type VersionItemProps = VersionPopoverProps & {
	/**
	 * Whether the version is known. `resolving`: it is being read (a spinner and "Reading the OAK version", not
	 * pressable); `unknown`: it could not be read (the warning icon and "OAK version unknown"; the popover gives
	 * `unknownReason` and what to do, and no command). `known` (the default) shows the version and its note.
	 */
	status?: "known" | "resolving" | "unknown";
	/** Why the version could not be read ("pyproject.toml cannot be read."), for `unknown`. */
	unknownReason?: string;
	className?: string;
};

const itemClass = [
	"inline-flex h-control-s min-w-0 items-center gap-1.5 rounded-control px-2 text-ui-sm whitespace-nowrap text-text",
].join(" ");

/** The pressable item's own classes: a quiet button with its focus ring inside (the bar clips an outside one). */
const pressableClass = [
	"press focus-ring-inset cursor-default outline-none",
	"data-hovered:bg-fill data-pressed:bg-fill-hover",
	motion,
].join(" ");

/**
 * The status bar's version item: "OAK 0.10.2" (with its note's icon and word in an off state), a quiet button that
 * opens VersionPopover. Draws nothing when there is no version and no constraint.
 */
export function VersionItem({
	version,
	constraint,
	note,
	status = "known",
	unknownReason,
	strings,
	className,
	...details
}: VersionItemProps) {
	const text = { ...uiStrings.versionItem, ...strings };
	if (status === "resolving")
		return (
			<span
				data-slot="version-item"
				data-status="resolving"
				className={cn(itemClass, className)}
			>
				<IconLoader2
					aria-hidden="true"
					className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
				/>
				{text.resolving}
			</span>
		);
	if (status === "unknown")
		return (
			<Popover
				title={text.unknown}
				placement="top"
				className="max-w-popover-m"
				trigger={
					<AriaButton
						data-slot="version-item"
						data-status="unknown"
						className={cn(itemClass, pressableClass, className)}
					>
						<IconAlertTriangle
							aria-hidden="true"
							className="size-4 shrink-0 text-text-status-warning"
						/>
						{text.unknown}
					</AriaButton>
				}
			>
				<div data-slot="version-popover" className="flex flex-col gap-2">
					{unknownReason ? (
						<p className="break-words">{unknownReason}</p>
					) : null}
					<p className="break-words">{text.unknownNext}</p>
				</div>
			</Popover>
		);
	const kernel: KernelVersion = { version, constraint, note };
	const shown = displayVersion(kernel);
	if (shown === undefined) return null;
	return (
		<Popover
			title={fillString(text.version, { version: shown })}
			placement="top"
			className="w-popover-m max-w-popover-m"
			trigger={
				<AriaButton
					data-slot="version-item"
					data-note={note}
					className={cn(itemClass, pressableClass, className)}
				>
					<VersionText kernel={kernel} words={text} />
				</AriaButton>
			}
		>
			<VersionPopover {...kernel} {...details} strings={strings} />
		</Popover>
	);
}
