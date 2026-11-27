// The recorded-command store (P2 Task 12; rulings 17 to 19): every command the main process has recorded, by id,
// for the Commands view. It is filled by `command.recorded` events and, on each (re)connect, by `commands.list`
// (events/reattach.ts holds the events that race the list, as for jobs). For each record it keeps the newest by
// `state` (running, then ended or stopped: an ended record never turns back into a running one) and then by
// `startedAt`, so a late event or list never rolls a record back. It keeps the newest COMMAND_RECORDS_LIMIT, as the
// main process does. A record the main process dropped past that bound may still be here: its output stream is gone,
// and `outputKept` reads that `stream.notFound` as "output no longer kept", not as an error.
//
// Records of a project live until it closes. The main process sends no final event for a closed project's records,
// so the store drops them itself when `project.current` moves away from that project (useCommandStoreProject, which
// the app mounts once) and lists the new project's. Beside the records: the selected command and the job filter (UI
// state of the Commands view, which `shell.showCommands { jobId }` sets).
import type {
	CommandRecord,
	JobId,
	ProjectId,
	Transport,
} from "@ak-studio/contract";
import { ERROR_CODES } from "@ak-studio/contract";
import { useEffect, useMemo, useRef } from "react";
import { create } from "zustand";
import { getTransport } from "../bridge/client";
import type { StreamView } from "../streams/streamStore";

/** How many records the store keeps (the main process's COMMAND_RECORDS_KEPT; a test keeps them equal). */
export const COMMAND_RECORDS_LIMIT = 500;

/** How many lines of a command's output the view keeps (the main process's COMMAND_BACKLOG_LINES; P2 ruling 18). */
export const COMMAND_OUTPUT_LINES = 10_000;

export interface CommandStoreState {
	readonly records: Readonly<Record<string, CommandRecord>>;
	/** The command the Commands view shows; a new command never takes the selection. */
	readonly selectedId: string | undefined;
	/** The job whose commands the Commands view lists (its filter chip); none lists every command. */
	readonly jobFilter: JobId | undefined;
}

const EMPTY: CommandStoreState = Object.freeze({
	records: Object.freeze({}),
	selectedId: undefined,
	jobFilter: undefined,
});

export const useCommandStore = create<CommandStoreState>()(() => EMPTY);

/** Empties the store (a test's or story's fresh mock). */
export function resetCommandStore(): void {
	useCommandStore.setState(EMPTY, true);
}

/** Running before ended or stopped: a record only moves forward. */
const STATE_RANK: Readonly<Record<CommandRecord["state"], number>> = {
	running: 0,
	ended: 1,
	stopped: 1,
};

/** Whether `incoming` is newer than `known`: a later state, or the same state of a later start. */
function newer(incoming: CommandRecord, known: CommandRecord): boolean {
	const rank = STATE_RANK[incoming.state] - STATE_RANK[known.state];
	if (rank !== 0) return rank > 0;
	return incoming.startedAt > known.startedAt;
}

/** The newest `limit` records of `all`, by `startedAt`. */
function bounded(
	all: Record<string, CommandRecord>,
): Record<string, CommandRecord> {
	const list = Object.values(all);
	if (list.length <= COMMAND_RECORDS_LIMIT) return all;
	const kept = list
		.sort((a, b) => a.startedAt - b.startedAt)
		.slice(list.length - COMMAND_RECORDS_LIMIT);
	return Object.fromEntries(kept.map((r) => [r.id, r]));
}

/**
 * Puts each record in the store unless it already has the same or a newer one. One store update for the lot; none
 * when nothing is newer.
 */
export function applyCommands(records: readonly CommandRecord[]): void {
	if (records.length === 0) return;
	useCommandStore.setState((state) => {
		let next: Record<string, CommandRecord> | undefined;
		for (const record of records) {
			const known = (next ?? state.records)[record.id];
			if (known !== undefined && !newer(record, known)) continue;
			next ??= { ...state.records };
			next[record.id] = record;
		}
		return next ? { records: bounded(next) } : state;
	});
}

/**
 * Drops a project's records, and the selection and job filter when they were its (a closed project), or keeps those
 * (`keepSelection`: a project about to be listed afresh).
 */
export function dropProjectCommands(
	projectId: ProjectId,
	options: { keepSelection?: boolean } = {},
): void {
	useCommandStore.setState((state) => {
		const mine = Object.values(state.records).filter(
			(r) => r.projectId === projectId,
		);
		if (mine.length === 0) return state;
		const records = Object.fromEntries(
			Object.entries(state.records).filter(
				([, r]) => r.projectId !== projectId,
			),
		);
		const keep = options.keepSelection === true;
		const selectedGone = !keep && mine.some((r) => r.id === state.selectedId);
		const filterGone =
			!keep &&
			mine.some((r) => r.jobId !== undefined && r.jobId === state.jobFilter);
		return {
			records,
			selectedId: selectedGone ? undefined : state.selectedId,
			jobFilter: filterGone ? undefined : state.jobFilter,
		};
	});
}

/** Selects the command the Commands view shows (none: no selection). */
export function selectCommand(id: string | undefined): void {
	useCommandStore.setState({ selectedId: id });
}

/** Sets or removes the Commands view's job filter. */
export function setJobFilter(jobId: JobId | undefined): void {
	useCommandStore.setState({ jobFilter: jobId });
}

/** The records of the app (no project) and of `projectId`, in run order. */
export function commandsFor(
	records: Readonly<Record<string, CommandRecord>>,
	projectId: ProjectId | undefined,
): CommandRecord[] {
	return Object.values(records)
		.filter((r) => r.projectId === undefined || r.projectId === projectId)
		.sort((a, b) => a.startedAt - b.startedAt);
}

/** The commands the Commands view lists: the app's, and the open project's (`projectId`), in run order. */
export function useCommands(projectId?: ProjectId): CommandRecord[] {
	const records = useCommandStore((state) => state.records);
	return useMemo(() => commandsFor(records, projectId), [records, projectId]);
}

/**
 * Whether a command's output is still kept: false once the main process has dropped its stream (`stream.notFound`,
 * a record past the bound), which the view shows as "output no longer kept" rather than an error.
 */
export function outputKept(view: StreamView): boolean {
	return view.error?.code !== ERROR_CODES.streamNotFound;
}

/** Lists the app's records and `projectId`'s (`commands.list`) into the store. */
export async function listCommands(
	transport: Transport,
	projectId: ProjectId | undefined,
): Promise<void> {
	const { records } = await transport.request(
		"commands.list",
		projectId === undefined ? {} : { projectId },
	);
	applyCommands(records);
}

const consoleLog = (message: string) => console.error(`[studio] ${message}`);

/**
 * Follows the open project (the app mounts it once, with `useCurrentProjectId()`): when it moves away from a
 * project, that project's records go; when it moves to one, that project's records are listed afresh. Records the
 * store already had of it go first: an earlier open of that folder that was cancelled, declined or kept the other
 * project ("stayed") recorded its probe here, and the main process dropped those with no event.
 */
export function useCommandStoreProject(
	projectId: ProjectId | undefined,
	log: (message: string) => void = consoleLog,
): void {
	const previous = useRef<ProjectId | undefined>(undefined);
	useEffect(() => {
		const was = previous.current;
		previous.current = projectId;
		if (was === projectId) return;
		if (was !== undefined) dropProjectCommands(was);
		if (projectId === undefined) return;
		dropProjectCommands(projectId, { keepSelection: true });
		listCommands(getTransport(), projectId).catch((err: unknown) => {
			log(
				`listing the project's commands failed: ${err instanceof Error ? err.message : String(err)}`,
			);
		});
	}, [projectId, log]);
}
