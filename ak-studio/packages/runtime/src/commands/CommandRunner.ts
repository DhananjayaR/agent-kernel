// CommandRunner: the one place a process the Studio starts is run, recorded and streamed (P2 rulings 5, 8, 17 to
// 19). It runs over the ProcessLauncher port, so the desktop (NodeProcessLauncher) and the browser's mock
// (FakeProcessLauncher) record, assemble lines and mask alike. Each run is a CommandRecord, announced as
// `command.recorded` when it starts and when it ends; its output goes through a LineAssembler to its own stream,
// which keeps COMMAND_BACKLOG_LINES lines. Each running command has its own abort signal, linked to the caller's
// (a job's), so `stop` and a job's cancel stop it alike. Records live in memory: COMMAND_RECORDS_KEPT at most (the
// oldest ended one leaves first), a project's until `dropProject`. The PATH a command is given comes from
// `toolPath()`, asked on every run.
import {
	type CommandRecord,
	ERROR_CODES,
	type JobId,
	type ProjectId,
	StudioFailure,
} from "@ak-studio/contract";
import type { EventBus } from "../events";
import { defaultLog, type Log, maskedLog } from "../host";
import { describe } from "../plain";
import type { Clock } from "../ports/clock";
import type {
	LaunchOutputChannel,
	LaunchResult,
	ProcessLauncher,
} from "../ports/processLauncher";
import {
	looksLikeSecretName,
	maskCommandRecord,
	type SecretMasker,
} from "../secrets";
import type { StreamHub } from "../streams";
import { LineAssembler } from "./lineAssembler";
import { commandsStrings } from "./strings";

/** How many records are kept; past it the oldest ended record leaves, and its stream is released. */
export const COMMAND_RECORDS_KEPT = 500;

/** The lines each command's output stream keeps (the gate's 10,000, not the hub's default; ruling 18). */
export const COMMAND_BACKLOG_LINES = 10_000;

/** The most of a command's stdout `run` answers, for a caller that reads an answer (a version): 64 KB. */
export const STDOUT_CAPTURE_LIMIT = 64 * 1024;

export interface CommandRequest {
	executable: string;
	/** Passed to the process as a list, untouched: never through a shell. */
	args: readonly string[];
	/** The project folder, a folder in it, or the home folder (`FeatureDeps.home`) with no project open. */
	cwd: string;
	/** Extra variables for this run. Recorded by name; a value only when it cannot be a secret. */
	env?: Readonly<Record<string, string>>;
	/** Aborting it stops the command (a job passes its own signal). */
	signal?: AbortSignal;
	projectId?: ProjectId;
	/** The job that runs it: `commands.stop` cancels this job. */
	jobId?: JobId;
	/** Stops the command after this many milliseconds (on the injected clock), with an info line saying so. */
	timeoutMs?: number;
}

export interface CommandResult {
	commandId: string;
	/** Null when the process ended by a signal, was stopped, was not found or could not start. */
	exitCode: number | null;
	durationMs: number;
	/** Stopped by `stop`, by the caller's signal or by the time limit. */
	stopped: boolean;
	/** The executable was not found: nothing ran. */
	notFound: boolean;
	/** The file the launcher resolved for the program (not part of the record, which names the program asked for). */
	executablePath?: string;
	/** The first STDOUT_CAPTURE_LIMIT characters of stdout, as written (not masked: it never crosses the bridge). */
	stdout: string;
}

/** Thrown inside `run` (and caught there) when the command is stopped before its process starts. */
const ALREADY_STOPPED: unique symbol = Symbol("already stopped");

/** What a caller can learn while the command runs. */
export interface CommandRunHooks {
	/** Called with the command's id once it is recorded, before the process starts (a job notes it). */
	onStart?: (commandId: string) => void;
}

export interface CommandRunnerOptions {
	launcher: ProcessLauncher;
	streams: StreamHub;
	events: EventBus;
	/** Masks the records announced and listed (pass `registry.masker`; StreamHub masks the output). */
	masker: SecretMasker;
	/** A record's start and end times, and the time limit's wait. */
	clock: Clock;
	/** The PATH a command is given (ruling 14). Asked on every run, never while building. */
	toolPath: () => string;
	log?: Log;
}

interface Entry {
	record: CommandRecord;
	controller: AbortController;
	/** False once the record has left (the bound or dropProject): its stream is released, nothing is announced. */
	held: boolean;
}

export class CommandRunner {
	readonly #launcher: ProcessLauncher;
	readonly #streams: StreamHub;
	readonly #events: EventBus;
	readonly #masker: SecretMasker;
	readonly #clock: Clock;
	readonly #toolPath: () => string;
	readonly #log: Log;
	/** Every record kept, oldest first. */
	readonly #records = new Map<string, Entry>();
	readonly #idPrefix = `command-${Math.random().toString(36).slice(2, 10)}-`;
	#count = 0;

	constructor(options: CommandRunnerOptions) {
		this.#launcher = options.launcher;
		this.#streams = options.streams;
		this.#events = options.events;
		this.#masker = options.masker;
		this.#clock = options.clock;
		this.#toolPath = options.toolPath;
		this.#log = maskedLog(options.log ?? defaultLog, options.masker);
	}

	/**
	 * Runs one command and answers how it ended. A tool that is not found answers `notFound` (and is recorded); a
	 * launcher that fails ends the record and the stream, then rejects with its error. With a signal that is
	 * already aborted nothing starts: the command is recorded and ends `stopped`, and onStart is not called.
	 */
	async run(
		request: CommandRequest,
		hooks: CommandRunHooks = {},
	): Promise<CommandResult> {
		const startedAt = this.#clock.now();
		this.#count += 1;
		const id = `${this.#idPrefix}${this.#count}`;
		const streamId = this.#streams.create({
			backlogLines: COMMAND_BACKLOG_LINES,
		});
		const entry: Entry = {
			record: {
				id,
				...(request.projectId === undefined
					? {}
					: { projectId: request.projectId }),
				...(request.jobId === undefined ? {} : { jobId: request.jobId }),
				source: "app",
				executable: request.executable,
				args: [...request.args],
				cwd: request.cwd,
				env: this.#recordedEnv(request.env),
				state: "running",
				startedAt,
				streamId,
			},
			controller: new AbortController(),
			held: true,
		};
		this.#records.set(id, entry);
		this.#trim();
		this.#announce(entry);

		const { controller } = entry;
		const callerSignal = request.signal;
		const onCallerAbort = (): void => controller.abort(callerSignal?.reason);
		if (callerSignal?.aborted) onCallerAbort();
		else callerSignal?.addEventListener("abort", onCallerAbort, { once: true });
		const limit = new AbortController();
		let timedOut = false;
		if (request.timeoutMs !== undefined) {
			this.#clock.sleep(request.timeoutMs, limit.signal).then(
				() => {
					if (entry.record.state !== "running" || controller.signal.aborted)
						return;
					timedOut = true;
					controller.abort();
				},
				() => {}, // The command ended first and the wait was cancelled.
			);
		}

		let stdout = "";
		const assembler = new LineAssembler((channel, text) =>
			this.#write(entry, channel, text),
		);
		let launched: LaunchResult | undefined;
		let failure: { err: unknown } | undefined;
		try {
			// Stopped before it starts (a job cancelled just before its runner asked): the record ends `stopped` and
			// no process starts, whatever the launcher would do with an aborted signal. onStart is not called, since
			// nothing starts. The check is here, in the only place a process starts (ruling 5).
			if (controller.signal.aborted) throw ALREADY_STOPPED;
			// Inside the try: a hook that throws still ends the record and the stream.
			hooks.onStart?.(id);
			launched = await this.#launcher.launch({
				executable: request.executable,
				args: [...request.args],
				cwd: request.cwd,
				// The request's variables may set their own PATH.
				env: { PATH: this.#toolPath(), ...request.env },
				signal: controller.signal,
				onOutput: (channel, text) => {
					if (entry.record.state !== "running") return;
					if (channel === "stdout" && stdout.length < STDOUT_CAPTURE_LIMIT)
						stdout += text.slice(0, STDOUT_CAPTURE_LIMIT - stdout.length);
					assembler.push(channel, text);
				},
			});
		} catch (err) {
			if (err !== ALREADY_STOPPED) failure = { err };
		} finally {
			limit.abort();
			callerSignal?.removeEventListener("abort", onCallerAbort);
		}

		assembler.flush();
		const stopped = controller.signal.aborted;
		const notFound = launched?.notFound === true;
		if (failure) {
			this.#write(
				entry,
				"info",
				commandsStrings.launchFailed(describe(failure.err)),
			);
		} else if (notFound) {
			this.#write(entry, "info", commandsStrings.notFound(request.executable));
		}
		if (timedOut) {
			this.#write(
				entry,
				"info",
				commandsStrings.timedOut(request.timeoutMs ?? 0),
			);
		} else if (stopped) {
			this.#write(entry, "info", commandsStrings.stopped);
		}
		const endedAt = this.#clock.now();
		const exitCode = launched?.exitCode ?? null;
		if (notFound && !stopped) entry.record.notFound = true;
		this.#end(entry, stopped ? "stopped" : "ended", endedAt, exitCode);
		if (failure) throw failure.err;
		return {
			commandId: id,
			exitCode,
			durationMs: endedAt - startedAt,
			stopped,
			notFound,
			stdout,
			...(launched?.executablePath === undefined
				? {}
				: { executablePath: launched.executablePath }),
		};
	}

	/**
	 * The records the Commands panel shows, oldest first, masked: those with no project, and with `projectId`
	 * that project's too.
	 */
	list(projectId?: ProjectId): CommandRecord[] {
		const out: CommandRecord[] = [];
		for (const { record } of this.#records.values()) {
			if (record.projectId === undefined || record.projectId === projectId)
				out.push(maskCommandRecord(record, this.#masker));
		}
		return out;
	}

	/** One record, masked, or undefined when it is not kept. */
	get(commandId: string): CommandRecord | undefined {
		const entry = this.#records.get(commandId);
		return entry && maskCommandRecord(entry.record, this.#masker);
	}

	/**
	 * Stops a running command by its own signal; one that has ended is left as it is. This does not cancel its
	 * job: `commands.stop` (CommandsService) does that first, so a job's command stops through its job (ruling 19).
	 * Throws `command.notFound` for a record that is not kept.
	 */
	stop(commandId: string): void {
		const entry = this.#records.get(commandId);
		if (!entry) {
			throw new StudioFailure({
				code: ERROR_CODES.commandNotFound,
				message: commandsStrings.commandNotFound,
				detail: commandId,
			});
		}
		if (entry.record.state === "running") entry.controller.abort();
	}

	/**
	 * Removes a project's records and releases their streams (the project closed); a command of it still running
	 * is stopped, and is not announced again. The app's records stay.
	 */
	dropProject(projectId: ProjectId): void {
		for (const entry of [...this.#records.values()]) {
			if (entry.record.projectId !== projectId) continue;
			this.#remove(entry);
			if (entry.record.state === "running") entry.controller.abort();
		}
	}

	/** The request's variables as a record lists them: a value only when it cannot be a secret (ruling 17). */
	#recordedEnv(
		env: Readonly<Record<string, string>> | undefined,
	): CommandRecord["env"] {
		return Object.entries(env ?? {}).map(([name, value]) =>
			looksLikeSecretName(name) || this.#masker.mask(value) !== value
				? { name }
				: { name, value },
		);
	}

	#write(
		entry: Entry,
		channel: LaunchOutputChannel | "info",
		text: string,
	): void {
		const { streamId } = entry.record;
		if (!entry.held || streamId === undefined) return;
		try {
			this.#streams.write(streamId, channel, text);
		} catch (err) {
			this.#log(
				`writing the output of ${entry.record.id} failed: ${describe(err)}`,
			);
		}
	}

	#end(
		entry: Entry,
		state: "ended" | "stopped",
		endedAt: number,
		exitCode: number | null,
	): void {
		const { record } = entry;
		record.state = state;
		record.endedAt = endedAt;
		record.exitCode = exitCode;
		if (!entry.held) return;
		if (record.streamId !== undefined) {
			try {
				this.#streams.end(record.streamId);
			} catch (err) {
				this.#log(`ending the output of ${record.id} failed: ${describe(err)}`);
			}
		}
		this.#announce(entry);
		this.#trim();
	}

	/** Announces the record as it is now, masked. */
	#announce(entry: Entry): void {
		if (!entry.held) return;
		this.#events.emit({
			type: "command.recorded",
			record: maskCommandRecord(entry.record, this.#masker),
		});
	}

	/** Keeps COMMAND_RECORDS_KEPT records: the oldest ended ones leave first; running ones are never dropped. */
	#trim(): void {
		while (this.#records.size > COMMAND_RECORDS_KEPT) {
			let oldestEnded: Entry | undefined;
			for (const entry of this.#records.values()) {
				if (entry.record.state !== "running") {
					oldestEnded = entry;
					break;
				}
			}
			if (!oldestEnded) return;
			this.#remove(oldestEnded);
		}
	}

	#remove(entry: Entry): void {
		entry.held = false;
		this.#records.delete(entry.record.id);
		if (entry.record.streamId !== undefined)
			this.#streams.release(entry.record.streamId);
	}
}
