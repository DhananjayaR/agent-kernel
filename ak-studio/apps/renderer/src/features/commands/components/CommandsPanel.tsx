// CommandsPanel: the Commands view, connected (P2 design gate row (b); P2-plan Task 14's view, made in Task 13 for
// Welcome's dialog). It fills CommandsView from the recorded-command store (shared/commands-log): the app's commands
// and the open project's, in run order, narrowed to the job filter when one is set (`shell.showCommands { jobId }`,
// shown as a removable chip named after the job). The selection is the store's, so it survives the panel closing and
// reopening; the selected command's output is its stream (useStream), with Copy (the clipboard, a refusal reported)
// and Clear (this view only, remembered by `seq`, as the streaming list pattern does). "Stop" asks `commands.stop`,
// which cancels the command's job (or aborts it when it has none); a refusal is reported (failureNotice) and logged.
//
// Shown by the `commandsPanel` slot: in the shell's bottom panel on Commands, and in the Commands dialog on Welcome.
import { ERROR_CODES, type StreamId } from "@ak-studio/contract";
import { type CommandItem, CommandsView } from "@ak-studio/ui";
import { useMemo, useState } from "react";
import {
	outputKept,
	selectCommand,
	setJobFilter,
	useCommandStore,
	useCommands,
} from "../../../shared/commands-log/commandStore";
import { useJob } from "../../../shared/jobs/jobStore";
import { useNow } from "../../../shared/patterns/clock";
import { noticeFailure } from "../../../shared/patterns/failureNotice";
import { failureOf, presentError } from "../../../shared/patterns/presentError";
import { copyOutput } from "../../../shared/patterns/StreamingList";
import { useCurrentProjectId } from "../../../shared/project/currentProject";
import { requestStudio } from "../../../shared/query/hooks";
import { usePendingAfter } from "../../../shared/query/pending";
import { useStream } from "../../../shared/streams/streamStore";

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
				durationMs: (record.endedAt ?? now) - record.startedAt,
				cwd: record.cwd,
			})),
		[shown, now],
	);
	const selected = shown.find((record) => record.id === selectedId);
	const view = useStream(selected?.streamId);
	// The last seq cleared away, for this stream; another stream starts uncleared.
	const [cleared, setCleared] = useState<{ streamId: StreamId; seq: number }>();
	const clearedSeq =
		cleared !== undefined && cleared.streamId === selected?.streamId
			? cleared.seq
			: undefined;
	const lines = useMemo(() => {
		if (!outputKept(view)) return [];
		if (clearedSeq === undefined) return view.lines;
		const from = view.lines.findIndex((line) => line.seq > clearedSeq);
		return from < 0 ? [] : view.lines.slice(from);
	}, [view, clearedSeq]);

	const [stopping, setStopping] = useState<string>();
	const stopLate = usePendingAfter(stopping !== undefined, stopping);
	const stop = (commandId: string) => {
		if (stopping !== undefined) return;
		setStopping(commandId);
		requestStudio("commands.stop", { commandId })
			.catch((reason: unknown) => {
				const error = failureOf(reason);
				// Ended meanwhile: the row already says how.
				if (error.code === ERROR_CODES.commandNotFound) return;
				const { title, description } = presentError(error);
				noticeFailure(
					{
						title,
						...(typeof description === "string" ? { description } : {}),
					},
					`stopping command ${commandId} failed: ${error.message}`,
				);
			})
			.finally(() => setStopping(undefined));
	};

	const last = view.lines[view.lines.length - 1];
	return (
		<CommandsView
			className="h-full"
			commands={commands}
			selectedId={selected?.id ?? null}
			onSelectionChange={selectCommand}
			lines={lines}
			dropped={clearedSeq === undefined ? view.dropped : 0}
			onStop={stop}
			isStopping={stopLate}
			onCopyOutput={copyOutput}
			onClearOutput={
				selected?.streamId === undefined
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
							job: filterJob?.title ?? jobFilter,
							onRemove: () => setJobFilter(undefined),
						}
			}
		/>
	);
}
