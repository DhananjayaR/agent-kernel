// Reattaching the job, session and recorded-command stores (architecture.md, Jobs: Reload). JobService,
// SessionService and CommandRunner live in the main process, so a reloaded window, or one whose `events`
// subscription has just reconnected, asks for `jobs.list`, `sessions.list` and `commands.list` (the app's records
// and the open project's, from `project.current`) to learn what is running. The lists fill the stores first; the
// events that arrive while they are fetched are held and applied after them. Every write goes through the stores'
// newest-wins rule (by `seq` for jobs and sessions; by state, then `startedAt`, for a recorded command), so neither a
// late list nor an early event can roll one back, whatever the order. connectEvents calls `reattach` each time its subscription opens (storeEventHandlers wires this). Neither
// transport times a request out, so a list that never answers holds events for at most REATTACH_HOLD_MS; its late
// answer still goes through the same rule.
import type {
	CommandRecord,
	Job,
	Session,
	Transport,
} from "@ak-studio/contract";
import { isStudioFailure } from "../bridge/client";
import { applyCommands, listCommands } from "../commands-log/commandStore";
import { applyJobs } from "../jobs/jobStore";
import { applySessions } from "../sessions/sessionStore";
import type { EventHandlers } from "./connectEvents";

type Log = (message: string) => void;

const consoleLog: Log = (message) => console.error(`[studio] ${message}`);

/** How long a reattach holds events while its lists have not answered (ms); after that it applies them. */
export const REATTACH_HOLD_MS = 5000;

/** How many reattaches are holding events; while any is, events are held. */
let fetching = 0;
let heldJobs: Job[] = [];
let heldSessions: Session[] = [];
let heldCommands: CommandRecord[] = [];

/** A `job.updated` event: applied now, or held while the lists are fetched. */
export function receiveJob(job: Job): void {
	if (fetching > 0) heldJobs.push(job);
	else applyJobs([job]);
}

/** A `session.updated` event: applied now, or held while the lists are fetched. */
export function receiveSession(session: Session): void {
	if (fetching > 0) heldSessions.push(session);
	else applySessions([session]);
}

/** A `command.recorded` event: applied now, or held while the lists are fetched. */
export function receiveCommand(record: CommandRecord): void {
	if (fetching > 0) heldCommands.push(record);
	else applyCommands([record]);
}

/** The recorded commands of the app and of the project open now. */
async function listAllCommands(transport: Transport): Promise<void> {
	const { project } = await transport.request("project.current", {});
	await listCommands(transport, project?.id);
}

function reasonOf(err: unknown): string {
	if (isStudioFailure(err)) return err.error.code;
	return err instanceof Error ? err.message : String(err);
}

/**
 * Fills the stores from `jobs.list` and `sessions.list`, then applies the events held meanwhile. Never rejects: a
 * list that fails is logged, and the held events are applied all the same (the next reconnect lists again). A
 * list that has not answered after REATTACH_HOLD_MS stops holding events (logged); its late answer is applied.
 */
export async function reattach(
	transport: Transport,
	log: Log = consoleLog,
): Promise<void> {
	fetching += 1;
	let holding = true;
	/** Ends this reattach's hold, once: the last hold to end applies the held events. */
	const release = (): void => {
		if (!holding) return;
		holding = false;
		fetching -= 1;
		if (fetching === 0) flushHeld();
	};
	const bound = setTimeout(() => {
		if (!holding) return;
		log(
			`reattaching did not answer in ${REATTACH_HOLD_MS} ms; applying the events held meanwhile`,
		);
		release();
	}, REATTACH_HOLD_MS);
	try {
		// Async wrappers, so a transport that throws instead of rejecting is still a settled failure.
		const [jobs, sessions, commands] = await Promise.allSettled([
			(async () => transport.request("jobs.list", {}))(),
			(async () => transport.request("sessions.list", {}))(),
			listAllCommands(transport),
		]);
		if (jobs.status === "fulfilled") applyJobs(jobs.value.jobs);
		else log(`reattaching jobs failed: ${reasonOf(jobs.reason)}`);
		if (sessions.status === "fulfilled") applySessions(sessions.value.sessions);
		else log(`reattaching sessions failed: ${reasonOf(sessions.reason)}`);
		if (commands.status === "rejected")
			log(`reattaching commands failed: ${reasonOf(commands.reason)}`);
	} finally {
		clearTimeout(bound);
		release();
	}
}

function flushHeld(): void {
	const jobs = heldJobs;
	const sessions = heldSessions;
	const commands = heldCommands;
	heldJobs = [];
	heldSessions = [];
	heldCommands = [];
	applyJobs(jobs);
	applySessions(sessions);
	applyCommands(commands);
}

/** The stores' side of connectEvents: events go to the stores (`onCommand` too), and each (re)connect reattaches. */
export function storeEventHandlers(
	transport: Transport,
	log: Log = consoleLog,
): EventHandlers {
	return {
		onJob: receiveJob,
		onSession: receiveSession,
		onCommand: receiveCommand,
		onConnect: () => {
			void reattach(transport, log);
		},
	};
}
