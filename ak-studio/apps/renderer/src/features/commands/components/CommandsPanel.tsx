// CommandsPanel: the Commands view, connected (P2 design gate row (b); P2-plan Task 14). It fills CommandsView from the
// recorded-command store (shared/commands-log): the app's commands and the open project's, in run order, narrowed to
// the job filter when one is set (`shell.showCommands { jobId }`, a removable chip named after the job's title). The
// selection is the store's, so it survives the panel closing and reopening, and a new command never takes it.
//
// - **Output:** the selected command's stream (useStream), the last COMMAND_OUTPUT_LINES (10,000, as the main
//   process keeps; ruling 18). The first line says how many earlier lines were not kept. A record whose stream the
//   main process dropped (past its 500 records) reads "Output no longer kept", not an error (`outputKept`).
// - **Copy** writes the output to the clipboard (a refusal is reported); **Clear** empties this view only, remembered
//   by `seq` as the streaming list pattern does.
// - **Stop** asks `commands.stop`, which cancels the command's job (or aborts it when it has none). A refusal (a job
//   that is finishing, `job.notCancellable`, in its own words; any other failure as the error catalogue's title)
//   reads in the header beside "Stop", not in a toast: it is where the person pressed. It goes when the command
//   ends, when another command is selected, or on the next press.
//   The job's stop caution has no source on the job today (JobProgress's callers pass their own), so none shows.
//
// Shown by the `commandsPanel` slot: in the shell's bottom panel on Commands, and in the Commands dialog on Welcome.
import { ERROR_CODES, type StreamId } from "@ak-studio/contract";
import { type CommandItem, CommandsView } from "@ak-studio/ui";
import { useEffect, useMemo, useState } from "react";
import {
	COMMAND_OUTPUT_LINES,
	outputKept,
	selectCommand,
	setJobFilter,
	useCommandStore,
	useCommands,
} from "../../../shared/commands-log/commandStore";
import { useJob } from "../../../shared/jobs/jobStore";
import { useNow } from "../../../shared/patterns/clock";
import { failureOf, presentError } from "../../../shared/patterns/presentError";
import { copyOutput } from "../../../shared/patterns/StreamingList";
import { useCurrentProjectId } from "../../../shared/project/currentProject";
import { requestStudio } from "../../../shared/query/hooks";
import { usePendingAfter } from "../../../shared/query/pending";
import { useStream } from "../../../shared/streams/streamStore";
import { commandsStrings } from "../strings";

export function CommandsPanel() {
	const projectId = useCurrentProjectId();
	const records = useCommands(projectId);
	const selectedId = useCommandStore((state) => state.selectedId);
	const jobFilter = useCommandStore((state) => state.jobFilter);
	const filterJob = useJob(jobFilter);
	const shown = useMemo(
		() =>
			jobFilter === undefined
				? records
				: records.filter((record) => record.jobId === jobFilter),
		[records, jobFilter],
	);
	const running = shown.some((record) => record.state === "running");
	// A running command's duration moves on once a second.
	const now = useNow(running);
	const commands = useMemo<CommandItem[]>(
		() =>
			shown.map((record) => ({
				id: record.id,
				executable: record.executable,
				args: record.args,
				env: record.env,
				state: record.state,
				...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
				...(record.notFound === true ? { notFound: true } : {}),
				durationMs: (record.endedAt ?? now) - record.startedAt,
				cwd: record.cwd,
			})),
		[shown, now],
	);
	const selected = shown.find((record) => record.id === selectedId);
	const view = useStream(selected?.streamId, COMMAND_OUTPUT_LINES);
	const kept = outputKept(view);
	// The last seq cleared away, for this stream; another stream starts uncleared.
	const [cleared, setCleared] = useState<{ streamId: StreamId; seq: number }>();
	const clearedSeq =
		cleared !== undefined && cleared.streamId === selected?.streamId
			? cleared.seq
			: undefined;
	const lines = useMemo(() => {
		if (!kept) return [];
		if (clearedSeq === undefined) return view.lines;
		const from = view.lines.findIndex((line) => line.seq > clearedSeq);
		return from < 0 ? [] : view.lines.slice(from);
	}, [kept, view.lines, clearedSeq]);
	// After a clear, only the lines newer than it that the buffer evicted are missing.
	const first = lines[0];
	const dropped =
		clearedSeq === undefined
			? view.dropped
			: first === undefined
				? 0
				: Math.max(0, first.seq - clearedSeq - 1);

	// "Stop" pending, and a refusal, are per command: another command's header shows neither.
	const [stopping, setStopping] = useState<string>();
	const stopLate = usePendingAfter(stopping !== undefined, stopping);
	const [refusal, setRefusal] = useState<{ commandId: string; text: string }>();
	// Choosing another command leaves a refusal behind.
	// biome-ignore lint/correctness/useExhaustiveDependencies: it runs on a change of selection, which it does not read
	useEffect(() => setRefusal(undefined), [selectedId]);
	const stop = (commandId: string) => {
		if (stopping === commandId) return;
		setStopping(commandId);
		setRefusal(undefined);
		requestStudio("commands.stop", { commandId })
			.catch((reason: unknown) => {
				const error = failureOf(reason);
				// Ended meanwhile: the row already says how.
				if (error.code === ERROR_CODES.commandNotFound) return;
				console.error(
					`[studio] stopping command ${commandId} failed: ${error.message}`,
				);
				// The declared refusal says what to do in its own words; anything else (a bug, the bridge) reads as the
				// error catalogue's title, never its raw message.
				setRefusal({
					commandId,
					text:
						error.code === ERROR_CODES.jobNotCancellable
							? error.message
							: presentError(error).title,
				});
			})
			.finally(() =>
				setStopping((now) => (now === commandId ? undefined : now)),
			);
	};

	const last = view.lines[view.lines.length - 1];
	return (
		<CommandsView
			className="h-full"
			commands={commands}
			selectedId={selected?.id ?? null}
			onSelectionChange={selectCommand}
			lines={lines}
			dropped={dropped}
			outputKept={kept}
			onStop={stop}
			isStopping={stopLate && stopping === selected?.id}
			stopRefusal={
				selected?.state === "running" && refusal?.commandId === selected.id
					? refusal.text
					: undefined
			}
			onCopyOutput={copyOutput}
			onClearOutput={
				selected?.streamId === undefined || !kept
					? undefined
					: () => {
							const streamId = selected.streamId;
							if (last && streamId !== undefined)
								setCleared({ streamId, seq: last.seq });
						}
			}
			jobFilter={
				jobFilter === undefined
					? undefined
					: {
							job: filterJob?.title ?? commandsStrings.unknownJob,
							onRemove: () => setJobFilter(undefined),
						}
			}
		/>
	);
}
