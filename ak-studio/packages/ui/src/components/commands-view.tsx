// CommandsView: every command the app ran, as master and detail (P2 design gate row (b), section 3, signed off 26
// November 2026). The bottom panel's Commands tab shows it, and Welcome shows the same view in a Modal of size
// "xl", filtered to the detection job.
//
// - **The list** (360 px, on the left): one CommandRow per command, in run order, oldest first. A filter row above
//   it holds the job filter ("Show commands" on a job) as a removable chip.
// - **The detail** (the rest): one header row, then the output (one StreamingListView, whose header it is): the
//   selected command's state as a StatusChip, the command as it was run, its folder as a PathChip, how long it took
//   or has run, "Stop" while it runs (with the owning job's caution under it when stopping is unsafe), the note of
//   earlier lines not kept, and the output's Copy and Clear as icon buttons. One header, so at the bottom panel's
//   120 px minimum an output line still shows (story `PanelMinimum`); a narrow detail (the dialog at 1000 px) wraps
//   the header onto a second line.
// - **Selection** is the person's: a new command never takes it, and nothing is selected until they choose (or the
//   caller passes `selectedId`). A selection the list no longer shows (filtered out) leaves the detail asking for a
//   choice.
// - **Stop** asks the job that owns the command to stop (the caller's `onStop`); a stopped command reads "Stopped"
//   with the not-set-up icon, since a stop by the person is not a failure. "Exit 1" is failed.
// - **Empty:** what the place is for (the EmptyState frame); filtered to a job with no commands yet, how to see all.
// - A secret in a command's environment reads `NAME=[hidden]` (CommandRow), never its value.
//
// Keyboard model (React Aria ListBox, single selection; asserted by the Keyboard story):
// - The list is one Tab stop; Tab enters it on the selected row (the first the first time); the next Tab moves on
//   to the detail (its PathChip, "Stop", the output's controls and rows).
// - ArrowDown and ArrowUp move to the next and previous command and select it (selection follows focus), so the
//   detail shows what the focus is on; Home and End go to the first and last; Page Up and Page Down by a page.
// - Typing a letter moves to the next command that starts with it.
// - Escape is left to what holds the view (it closes the Modal on Welcome); it never clears the selection.
// - The filter chip is its own Tab stop: Delete or Backspace on it, or its remove button, removes the filter.
//
// Presentational: the renderer's commands feature fills it from `commands.list` and the selected command's stream.
import { IconPlayerStop, IconTerminal2, IconX } from "@tabler/icons-react";
import { type HTMLAttributes, useState } from "react";
import {
	Button as AriaButton,
	ListBox,
	ListBoxItem,
	Tag,
	TagGroup,
	TagList,
} from "react-aria-components";
import { rowColours, rowEdgeColour } from "../lib/state";
import { motion } from "../lib/styles";
import { cn } from "../lib/utils";
import {
	type CommandRowStrings,
	type CommandsViewStrings,
	fillString,
	type StreamingListStrings,
	uiStrings,
} from "../strings";
import { Button } from "./button";
import {
	type CommandEnv,
	CommandRow,
	type CommandRowState,
	commandStatus,
	formatCommand,
	formatDuration,
} from "./command-row";
import { EmptyState } from "./empty-state";
import { PathChip } from "./path-chip";
import { StatusChip } from "./status-chip";
import { StreamingListView, type StreamLine } from "./streaming-list";

/** One recorded command, as the list and the header show it. */
export type CommandItem = {
	id: string;
	executable: string;
	/** Its arguments, already masked by the main process. */
	args: readonly string[];
	/** Variables the app added to its environment; a secret has no value. */
	env?: readonly CommandEnv[];
	state: CommandRowState;
	exitCode?: number | null;
	durationMs?: number;
	/** The folder it ran in, as the person reads it. */
	cwd?: string;
};

/** The job filter ("Show commands" on a job): its title and how to remove it. */
export type CommandsJobFilter = { job: string; onRemove: () => void };

export type CommandsViewProps = Omit<
	HTMLAttributes<HTMLDivElement>,
	"children" | "onCopy"
> & {
	/** The commands to list (already filtered by the caller), oldest first. */
	commands: readonly CommandItem[];
	/** The selected command (controlled); `null` for none. */
	selectedId?: string | null;
	/** The first selection when uncontrolled. */
	defaultSelectedId?: string;
	onSelectionChange?: (id: string) => void;
	/** The selected command's output lines, oldest first. */
	lines?: readonly StreamLine[];
	/** How many earlier lines of the selected command's output were not kept. */
	dropped?: number;
	/** Stops the job that owns the command; "Stop" shows while the selected command runs, when given. */
	onStop?: (id: string) => void;
	/** "Stop" is pending (the job is stopping). */
	isStopping?: boolean;
	/** The owning job's caution, beside "Stop", when stopping it now is unsafe. */
	stopCaution?: string;
	/** Copies the output (a callback: this package makes no clipboard call). */
	onCopyOutput?: (text: string) => Promise<unknown> | undefined;
	/** Empties the output view; the record stays. */
	onClearOutput?: () => void;
	onRevealFolder?: (id: string) => void;
	onCopyFolder?: (path: string) => void;
	/** The job filter, shown as a removable chip above the list. */
	jobFilter?: CommandsJobFilter;
	/** Overrides of the default copy (strings.ts). */
	strings?: Partial<CommandsViewStrings>;
	commandRowStrings?: Partial<CommandRowStrings>;
	streamingListStrings?: Partial<StreamingListStrings>;
};

/** The filter row: the job filter as a removable chip (React Aria TagGroup: Delete or Backspace removes it). */
function FilterRow({
	filter,
	text,
}: {
	filter: CommandsJobFilter;
	text: CommandsViewStrings;
}) {
	const label = fillString(text.jobFilter, { job: filter.job });
	return (
		<TagGroup
			data-slot="commands-filters"
			aria-label={text.filters}
			onRemove={() => filter.onRemove()}
			className="flex shrink-0 items-center border-b border-border-default px-edge py-2"
		>
			<TagList className="flex min-w-0 flex-wrap gap-1">
				<Tag
					id="job"
					textValue={label}
					className={cn(
						"focus-ring inline-flex h-control-s max-w-full min-w-0 cursor-default items-center gap-1 rounded-control bg-fill ps-2 pe-0.5 text-ui-sm text-text outline-none",
						motion,
					)}
				>
					<span className="truncate">{label}</span>
					<AriaButton
						slot="remove"
						aria-label={text.removeFilter}
						className={cn(
							"inline-flex size-5 shrink-0 cursor-default items-center justify-center rounded-sm outline-none",
							"data-hovered:bg-fill-hover data-pressed:bg-fill-pressed data-focus-visible:focus-outline",
							motion,
						)}
					>
						<IconX aria-hidden="true" className="size-4" />
					</AriaButton>
				</Tag>
			</TagList>
		</TagGroup>
	);
}

/**
 * The selected command's part of the one detail header: state, command, folder, duration, and "Stop" while it runs
 * (with the job's caution under them). The output's Copy and Clear follow it in the same header row.
 */
function DetailHeader({
	command,
	text,
	rowText,
	onStop,
	isStopping,
	stopCaution,
	onRevealFolder,
	onCopyFolder,
}: {
	command: CommandItem;
	text: CommandsViewStrings;
	rowText: CommandRowStrings;
} & Pick<
	CommandsViewProps,
	"onStop" | "isStopping" | "stopCaution" | "onRevealFolder" | "onCopyFolder"
>) {
	const { status, label } = commandStatus(
		command.state,
		command.exitCode,
		rowText,
	);
	const running = command.state === "running";
	return (
		<>
			<StatusChip
				data-slot="commands-detail-status"
				status={status}
				label={label}
			/>
			<code className="min-w-0 flex-1 basis-48 mono-literal text-ui-sm wrap-anywhere text-text">
				{formatCommand(
					command.executable,
					command.args,
					command.env,
					rowText.hidden,
				)}
			</code>
			{command.cwd ? (
				<span className="flex min-w-0 items-center text-ui-sm">
					<span className="sr-only">{text.folder}</span>
					<PathChip
						path={command.cwd}
						onReveal={
							onRevealFolder ? () => onRevealFolder(command.id) : undefined
						}
						onCopy={onCopyFolder}
						className="min-w-0"
					/>
				</span>
			) : null}
			{command.durationMs !== undefined ? (
				<span className="shrink-0 mono-figures text-ui-sm text-text">
					<span className="sr-only">
						{running ? rowText.runningFor : rowText.duration}{" "}
					</span>
					{formatDuration(command.durationMs)}
				</span>
			) : null}
			{running && onStop ? (
				<Button
					variant="secondary"
					icon={<IconPlayerStop aria-hidden="true" />}
					isPending={isStopping}
					onPress={() => onStop(command.id)}
				>
					{text.stop}
				</Button>
			) : null}
			{running && stopCaution ? (
				<p className="min-w-0 basis-full text-ui-sm text-text break-words">
					{stopCaution}
				</p>
			) : null}
		</>
	);
}

export function CommandsView({
	commands,
	selectedId,
	defaultSelectedId,
	onSelectionChange,
	lines = [],
	dropped = 0,
	onStop,
	isStopping,
	stopCaution,
	onCopyOutput,
	onClearOutput,
	onRevealFolder,
	onCopyFolder,
	jobFilter,
	strings,
	commandRowStrings,
	streamingListStrings,
	className,
	...props
}: CommandsViewProps) {
	const text = { ...uiStrings.commandsView, ...strings };
	const rowText = { ...uiStrings.commandRow, ...commandRowStrings };
	const [ownSelection, setOwnSelection] = useState<string | null>(
		defaultSelectedId ?? null,
	);
	const selected = selectedId === undefined ? ownSelection : selectedId;
	const current = commands.find((command) => command.id === selected);
	const select = (id: string) => {
		if (selectedId === undefined) setOwnSelection(id);
		onSelectionChange?.(id);
	};

	if (commands.length === 0) {
		return (
			<div
				data-slot="commands-view"
				data-empty=""
				className={cn("flex min-h-0 min-w-0 flex-col", className)}
				{...props}
			>
				{jobFilter ? <FilterRow filter={jobFilter} text={text} /> : null}
				<div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
					<EmptyState
						title={jobFilter ? text.emptyFiltered : text.empty}
						description={
							jobFilter ? text.emptyFilteredDetail : text.emptyDetail
						}
						icon={<IconTerminal2 aria-hidden="true" />}
						headingLevel={3}
					/>
				</div>
			</div>
		);
	}

	return (
		<div
			data-slot="commands-view"
			className={cn("flex min-h-0 min-w-0", className)}
			{...props}
		>
			<div
				data-slot="commands-master"
				className="flex w-90 shrink-0 flex-col border-e border-border-default"
			>
				{jobFilter ? <FilterRow filter={jobFilter} text={text} /> : null}
				<ListBox
					data-slot="commands-list"
					aria-label={text.list}
					items={commands}
					selectionMode="single"
					selectionBehavior="replace"
					disallowEmptySelection
					escapeKeyBehavior="none"
					selectedKeys={current ? [current.id] : []}
					onSelectionChange={(keys) => {
						if (keys === "all") return;
						const [key] = keys;
						if (key !== undefined) select(String(key));
					}}
					className="relative min-h-0 flex-1 overflow-auto py-1 outline-none"
				>
					{(command) => (
						<ListBoxItem
							id={command.id}
							textValue={formatCommand(
								command.executable,
								command.args,
								command.env,
								rowText.hidden,
							)}
							className={({ isHovered, isPressed, isSelected }) =>
								cn(
									"focus-ring-inset relative mx-1 cursor-default rounded-sm outline-none select-none",
									motion,
									rowColours({
										hovered: isHovered,
										pressed: isPressed,
										selected: isSelected,
									}),
								)
							}
						>
							{({ isSelected }) => {
								const edge = rowEdgeColour({ selected: isSelected });
								return (
									<>
										{edge ? (
											<span
												data-slot="selection-edge"
												aria-hidden="true"
												className={cn(
													"absolute inset-y-0 start-0 w-0.5 rounded-pill",
													edge,
												)}
											/>
										) : null}
										<CommandRow
											executable={command.executable}
											args={command.args}
											env={command.env}
											state={command.state}
											exitCode={command.exitCode}
											durationMs={command.durationMs}
											strings={commandRowStrings}
											onFill
										/>
									</>
								);
							}}
						</ListBoxItem>
					)}
				</ListBox>
			</div>
			<div
				data-slot="commands-detail"
				className="flex min-h-0 min-w-0 flex-1 flex-col"
			>
				{current ? (
					<StreamingListView
						data-slot="commands-detail"
						label={text.output}
						headerStart={
							<DetailHeader
								command={current}
								text={text}
								rowText={rowText}
								onStop={onStop}
								isStopping={isStopping}
								stopCaution={stopCaution}
								onRevealFolder={onRevealFolder}
								onCopyFolder={onCopyFolder}
							/>
						}
						compactActions
						lines={lines}
						dropped={dropped}
						onCopy={onCopyOutput}
						onClear={onClearOutput}
						strings={{
							copy: text.copyOutput,
							clear: text.clearOutput,
							...streamingListStrings,
						}}
						className="min-h-0 flex-1 rounded-none border-0"
					/>
				) : (
					<div className="flex flex-1 items-center justify-center p-4">
						<p className="text-ui text-text-muted">{text.noSelection}</p>
					</div>
				)}
			</div>
		</div>
	);
}
