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
//   the header onto a second line. A view shorter than SHORT_VIEW_PX (the panel at its minimum) keeps the header to
//   one row instead: the folder goes first, the command truncates (its full text in a tooltip), and the job's
//   caution moves from its own line to "Stop"'s tooltip and description, so it is still read, and still there to
//   a screen reader, but takes no row from the output.
// - **A refused Stop** ("this job is finishing") reads in the header, beside "Stop", where the person pressed it:
//   inline, never a toast (`stopRefusal`; the caller clears it).
// - **The output's first line** says how many earlier lines were not kept (muted, not copied), as the gate asks.
//   A record whose output has outlived its stream reads "Output no longer kept" in the output's place.
// - **A live region** says "{command}: Exit 1" when the selected command changes state (running to ended or
//   stopped), never when the selection moves.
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
import {
	IconAlertTriangle,
	IconPlayerStop,
	IconTerminal2,
	IconX,
} from "@tabler/icons-react";
import { type HTMLAttributes, useEffect, useId, useRef, useState } from "react";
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
import { Tooltip } from "./tooltip";

/** Below this height (px) the detail is a short view: the bottom panel at its minimum (header on one row). */
export const SHORT_VIEW_PX = 112;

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
	/** Its program was not found: it reads "Not found". */
	notFound?: boolean;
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
	/** Why the last "Stop" was refused ("This job is finishing ..."), in the header; the caller clears it. */
	stopRefusal?: string;
	/** The output was dropped with the record's stream: "Output no longer kept" in its place (default true). */
	outputKept?: boolean;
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
 * (with the job's caution, or a refused stop's reason, under them). The output's Copy and Clear follow it in the same
 * header row. `short`: one row, no folder, the caution in "Stop"'s tooltip.
 */
function DetailHeader({
	command,
	text,
	rowText,
	short,
	onStop,
	isStopping,
	stopCaution,
	stopRefusal,
	onRevealFolder,
	onCopyFolder,
}: {
	command: CommandItem;
	text: CommandsViewStrings;
	rowText: CommandRowStrings;
	short: boolean;
} & Pick<
	CommandsViewProps,
	| "onStop"
	| "isStopping"
	| "stopCaution"
	| "stopRefusal"
	| "onRevealFolder"
	| "onCopyFolder"
>) {
	const { status, label } = commandStatus(
		command.state,
		command.exitCode,
		rowText,
		command.notFound,
	);
	const running = command.state === "running";
	const noteId = useId();
	const line = formatCommand(
		command.executable,
		command.args,
		command.env,
		rowText.hidden,
	);
	const note = running ? (stopRefusal ?? stopCaution) : undefined;
	const refused = running && stopRefusal !== undefined;
	const stop =
		running && onStop ? (
			<Button
				variant="secondary"
				icon={<IconPlayerStop aria-hidden="true" />}
				isPending={isStopping}
				aria-describedby={note ? noteId : undefined}
				onPress={() => onStop(command.id)}
			>
				{text.stop}
			</Button>
		) : null;
	const content = (
		<>
			<StatusChip
				data-slot="commands-detail-status"
				status={status}
				label={label}
				className="shrink-0"
			/>
			<code
				title={short ? line : undefined}
				className={cn(
					"min-w-0 flex-1 mono-literal text-ui-sm text-text",
					short ? "truncate" : "basis-48 wrap-anywhere",
				)}
			>
				{line}
			</code>
			{command.cwd && !short ? (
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
			{stop && note && short && !refused ? (
				<Tooltip content={note} placement="bottom">
					{stop}
				</Tooltip>
			) : (
				stop
			)}
			{note ? (
				<p
					id={noteId}
					role={refused ? "alert" : undefined}
					className={cn(
						"min-w-0 text-ui-sm break-words",
						short
							? refused
								? "truncate"
								: "sr-only"
							: "flex basis-full items-start gap-1",
						refused ? "text-text-status-danger" : "text-text",
					)}
					title={short && refused ? note : undefined}
				>
					{refused && !short ? (
						<IconAlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" />
					) : null}
					<span className={short ? undefined : "min-w-0"}>{note}</span>
				</p>
			) : null}
		</>
	);
	return short ? (
		<div className="flex min-w-0 flex-1 items-center gap-3">{content}</div>
	) : (
		content
	);
}

/** The live region's text: says so when the selected command (the same one) changes how it stands. */
function useStateAnnouncement(
	id: string | undefined,
	line: string,
	label: string,
	template: string,
): string {
	const [announcement, setAnnouncement] = useState("");
	const previous = useRef<{ id: string; label: string } | undefined>(undefined);
	useEffect(() => {
		const before = previous.current;
		previous.current = id === undefined ? undefined : { id, label };
		if (id !== undefined && before?.id === id && before.label !== label)
			setAnnouncement(fillString(template, { command: line, state: label }));
		else setAnnouncement("");
	}, [id, line, label, template]);
	return announcement;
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
	stopRefusal,
	outputKept = true,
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
	const currentLine = current
		? formatCommand(
				current.executable,
				current.args,
				current.env,
				rowText.hidden,
			)
		: "";
	const announcement = useStateAnnouncement(
		current?.id,
		currentLine,
		current
			? commandStatus(
					current.state,
					current.exitCode,
					rowText,
					current.notFound,
				).label
			: "",
		text.stateChanged,
	);
	// The detail's height, for the short view (the panel at its minimum).
	const [short, setShort] = useState(false);
	const detailRef = useRef<HTMLDivElement>(null);
	const empty = commands.length === 0;
	// The detail mounts when the first command arrives (`empty` changes), so it observes again then.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `empty` is read through the ref's element, not here
	useEffect(() => {
		const el = detailRef.current;
		if (!el) return;
		const observer = new ResizeObserver(() =>
			setShort(el.getBoundingClientRect().height < SHORT_VIEW_PX),
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, [empty]);
	const select = (id: string) => {
		if (selectedId === undefined) setOwnSelection(id);
		onSelectionChange?.(id);
	};

	if (empty) {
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
			className={cn("relative flex min-h-0 min-w-0", className)}
			{...props}
		>
			<span role="status" className="sr-only">
				{announcement}
			</span>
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
											notFound={command.notFound}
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
				ref={detailRef}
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
								stopRefusal={stopRefusal}
								short={short}
								onRevealFolder={onRevealFolder}
								onCopyFolder={onCopyFolder}
							/>
						}
						compactActions
						lines={lines}
						dropped={outputKept ? dropped : 0}
						droppedAsFirstLine
						onCopy={onCopyOutput}
						onClear={onClearOutput}
						strings={{
							copy: text.copyOutput,
							clear: text.clearOutput,
							...(outputKept ? {} : { empty: text.outputNotKept }),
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
