// The domain types the services and the renderer share: the platform, ids, file revisions, jobs and their user requests,
// sessions, stream chunks, recorded commands, the event union the `events` stream carries and the project's OAK
// version state. One zod schema each, so the main process, the mock and the renderer's types all come from the same declaration. The Job,
// UserRequest and Session fields are those in architecture.md (Jobs, Sessions), with `projectId`, `seq` and the job's `startedAt` added
// (`seq` counts the service's changes to one job or session, so the renderer keeps the newest after a reload).
// All are output schemas: plain objects, so undeclared fields are stripped before they cross the bridge.
import "./zodConfig";
import { z } from "zod";
import { studioErrorSchema } from "./errors";

// ---- The app ----

/** The platform the app runs on: "browser" under the mock transport. */
export const platformSchema = z.enum(["linux", "darwin", "win32", "browser"]);
export type Platform = z.infer<typeof platformSchema>;

// ---- Ids and revisions (each a schema and a type of the same name) ----

/** The id of an open project (one per window). */
export const ProjectId = z.string().min(1);
export type ProjectId = z.infer<typeof ProjectId>;

export const JobId = z.string().min(1);
export type JobId = z.infer<typeof JobId>;

export const SessionId = z.string().min(1);
export type SessionId = z.infer<typeof SessionId>;

/** The id of a stream of output (a job's, a session's or a recorded command's), read with `stream.read`. */
export const StreamId = z.string().min(1);
export type StreamId = z.infer<typeof StreamId>;

/** A file's revision: the SHA-256 of its content, as 64 lowercase hex characters. */
export const Revision = z.string().regex(/^[0-9a-f]{64}$/);
export type Revision = z.infer<typeof Revision>;

// ---- Jobs ----

export const jobStateSchema = z.enum([
	"queued",
	"running",
	"waiting-for-user",
	"succeeded",
	"failed",
	"cancelled",
]);
export type JobState = z.infer<typeof jobStateSchema>;

export const userRequestKindSchema = z.enum([
	"confirm",
	"confirm-by-name",
	"permission",
	"choice",
]);
export type UserRequestKind = z.infer<typeof userRequestKindSchema>;

/** A question a job asks the user; answered only with `job.respond`. */
export const userRequestSchema = z.object({
	id: z.string().min(1),
	kind: userRequestKindSchema,
	/** Sentence case, shown in the UI. */
	title: z.string(),
	/** What will happen. */
	summary: z.string(),
	/** What it touches: a cloud account, files, resources. */
	affects: z.array(z.string()),
	/** The name the user types, for `confirm-by-name`. */
	expectedName: z.string().optional(),
	options: z
		.array(
			z.object({
				id: z.string().min(1),
				label: z.string(),
				destructive: z.boolean().optional(),
			}),
		)
		.optional(),
});
export type UserRequest = z.infer<typeof userRequestSchema>;

/**
 * The option ids of an approve-or-deny request (JobContext's `confirm`), shared so the approval pattern answers
 * every job's question the same way.
 */
export const CONFIRM_OPTION_IDS = Object.freeze({
	approve: "approve",
	deny: "deny",
} as const);

export const jobProgressSchema = z.object({
	step: z.int().nonnegative(),
	steps: z.int().positive(),
	label: z.string(),
});
export type JobProgress = z.infer<typeof jobProgressSchema>;

/** Every slow, finite thing the app does: one model, one UI pattern. */
export const jobSchema = z.object({
	id: JobId,
	/** The job operation's name, e.g. "project.create". */
	kind: z.string().min(1),
	/** Sentence case, shown in the UI. */
	title: z.string(),
	state: jobStateSchema,
	progress: jobProgressSchema.optional(),
	/** Present while `waiting-for-user`. */
	request: userRequestSchema.optional(),
	/** The CommandRunner records behind it. */
	commandIds: z.array(z.string()),
	streamId: StreamId.optional(),
	/** Typed per kind by the job operation's `result` schema. */
	result: z.unknown().optional(),
	error: studioErrorSchema.optional(),
	cancellable: z.boolean(),
	/** See the quit rule: a job that survives quit blocks it until it ends. */
	survivesQuit: z.boolean(),
	projectId: ProjectId.optional(),
	/**
	 * When the job started running, in milliseconds since the epoch (absent while queued). The job progress pattern
	 * shows the elapsed time from it, so a reloaded window counts from the real start, not from zero.
	 */
	startedAt: z.number().optional(),
	/**
	 * Counts this job's announced changes: JobService adds one before each `job.updated`, so a higher `seq` is a
	 * newer state of the same job (the renderer's store keeps the newest, whichever arrives first).
	 */
	seq: z.int().nonnegative(),
});
export type Job = z.infer<typeof jobSchema>;

/** A job whose start record has no end record: the app quit or crashed while it ran. */
export const interruptedJobSchema = z.object({
	jobId: JobId,
	kind: z.string().min(1),
	title: z.string(),
	projectId: ProjectId.optional(),
	/** When it started, in milliseconds since the epoch. */
	startedAt: z.number(),
	/** The commands it had run, so the notice can say what to check. */
	commandIds: z.array(z.string()),
});
export type InterruptedJob = z.infer<typeof interruptedJobSchema>;

// ---- Sessions ----

export const sessionStateSchema = z.enum([
	"starting",
	"running",
	"stopping",
	"stopped",
	"failed",
]);
export type SessionState = z.infer<typeof sessionStateSchema>;

/** Something long-lived that runs until stopped; one per kind per project. */
export const sessionSchema = z.object({
	id: SessionId,
	/** The session kind, e.g. "run.server". */
	kind: z.string().min(1),
	state: sessionStateSchema,
	/** Typed per kind by the session kind's `info` schema: port, URL, model. */
	info: z.unknown().optional(),
	streamId: StreamId.optional(),
	commandIds: z.array(z.string()),
	error: studioErrorSchema.optional(),
	projectId: ProjectId.optional(),
	/** Counts this session's announced changes, as Job's `seq` does (SessionService adds one before each event). */
	seq: z.int().nonnegative(),
});
export type Session = z.infer<typeof sessionSchema>;

// ---- Streams and recorded commands ----

export const streamChannelSchema = z.enum(["stdout", "stderr", "info"]);
export type StreamChannel = z.infer<typeof streamChannelSchema>;

/** One line of a stream. `seq` counts from 0 per stream; `at` is milliseconds since the epoch. */
export const streamChunkSchema = z.object({
	seq: z.int().nonnegative(),
	at: z.number(),
	channel: streamChannelSchema,
	text: z.string(),
});
export type StreamChunk = z.infer<typeof streamChunkSchema>;

/** Who started a recorded command: the app itself, or (from P6) a coding agent. */
export const commandSourceSchema = z.enum(["app", "codingAgent"]);
export type CommandSource = z.infer<typeof commandSourceSchema>;

/** A recorded command's state: running, ended by itself, or stopped (by the person, its job or its time limit). */
export const commandStateSchema = z.enum(["running", "ended", "stopped"]);
export type CommandState = z.infer<typeof commandStateSchema>;

/**
 * A command the app ran through CommandRunner (P2 ruling 17), announced as `command.recorded` when it starts and
 * when it ends. `args` and `cwd` are masked. `env` names each extra variable the command was given; its `value` is
 * present only when the name does not look like a secret and the value is not a known secret, so the Commands
 * panel shows a secret as `NAME=[hidden]`.
 */
export const commandRecordSchema = z.object({
	id: z.string().min(1),
	projectId: ProjectId.optional(),
	/** The job that ran it, if any: stopping the command cancels that job (ruling 19). */
	jobId: JobId.optional(),
	source: commandSourceSchema,
	executable: z.string(),
	args: z.array(z.string()),
	/** The working directory: the project folder, a folder in it, or the home folder with no project open. */
	cwd: z.string(),
	env: z.array(
		z.object({ name: z.string().min(1), value: z.string().optional() }),
	),
	state: commandStateSchema,
	/** Milliseconds since the epoch. */
	startedAt: z.number(),
	endedAt: z.number().optional(),
	/** Absent while running; null when the process ended by a signal or never started. */
	exitCode: z.int().nullable().optional(),
	/** True when its program was not found, so it never started (the Commands view reads "Not found"). */
	notFound: z.boolean().optional(),
	streamId: StreamId.optional(),
});
export type CommandRecord = z.infer<typeof commandRecordSchema>;

// ---- The project's OAK version ----

/**
 * Why a project's OAK version is unknown, for the renderer to choose its copy (the `reason` is the runtime's words):
 * `pyproject.toml` does not list agentkernel and nothing else answered (`noDependency`); it lists agentkernel with no
 * lower bound and nothing is installed or locked (`noLowerBound`: add a lower bound, or install); or it cannot be
 * read or parsed (`unreadable`).
 */
export const kernelUnknownCauseSchema = z.enum([
	"noDependency",
	"noLowerBound",
	"unreadable",
]);
export type KernelUnknownCause = z.infer<typeof kernelUnknownCauseSchema>;

/**
 * What the Studio knows of an open project's OAK version (P2 rulings 10 and 15): still being read, unknown (with
 * why, in words and as a `cause`), or resolved from the installed package (`environment`), `uv.lock` (`lock`) or the
 * dependency's constraint (`constraint`, not installed yet; `version` is its lower bound). `version` is what the
 * project uses, for display; `gateVersion` is what capability gates compare with: the version itself, or
 * KNOWN_UP_TO for a newer one. Never collapse the two. `support` places the version against the catalog's floor and
 * KNOWN_UP_TO. A constraint with no lower bound is `unknown` (`noLowerBound`), so KernelService always writes a
 * `gateVersion` on a resolved state; absent, gates would treat the version as unknown.
 */
export const kernelVersionStateSchema = z.discriminatedUnion("state", [
	z.object({ state: z.literal("resolving") }),
	z.object({
		state: z.literal("unknown"),
		reason: z.string(),
		cause: kernelUnknownCauseSchema.optional(),
	}),
	z.object({
		state: z.literal("resolved"),
		version: z.string(),
		source: z.enum(["environment", "lock", "constraint"]),
		installed: z.boolean(),
		constraint: z.string().optional(),
		support: z.enum(["supported", "belowFloor", "newer"]),
		gateVersion: z.string().optional(),
	}),
]);
export type KernelVersionState = z.infer<typeof kernelVersionStateSchema>;

// ---- Events ----

/**
 * Everything the services announce, as one union on `type`, carried by the `events` stream. A domain change is
 * one event type with a `domain` field (pre-flight ruling 14): the renderer invalidates that domain's queries.
 */
export const studioEventSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("job.updated"), job: jobSchema }),
	z.object({ type: z.literal("session.updated"), session: sessionSchema }),
	z.object({
		type: z.literal("command.recorded"),
		record: commandRecordSchema,
	}),
	z.object({
		type: z.literal("domain.changed"),
		domain: z.string().min(1),
		projectId: ProjectId.optional(),
	}),
]);
export type StudioEvent = z.infer<typeof studioEventSchema>;
export type StudioEventType = StudioEvent["type"];
