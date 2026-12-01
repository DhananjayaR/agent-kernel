// The Project operations (P2 spec 2.3; P2-plan Tasks 8 and 10), collected into `operations` in operations.ts: the project
// open in the window (`project.current`, one per window, held by the main process so a reload comes back to it,
// ruling 20), the recent-projects list kept in the app's data folder (`project.recent`, `project.removeRecent`),
// the job that opens a folder (`project.open`: is it an OAK project, and which signal said so) and the native
// folder dialog (`project.chooseFolder`, desktop-only), the open project's status for the status bar (`project.status`)
// and closing it (`project.close`). The operations are named by domain, not by screen (ruling
// 4): Welcome, the shell and the status bar all read them. Builders come from ./shapes, never ./operations (that
// would be an import cycle). Inputs are strict objects; outputs are plain objects, so undeclared fields are
// stripped before they cross the bridge.
import "./zodConfig";
import { z } from "zod";
import { ProjectId } from "./domain";
import { ERROR_CODES } from "./errors";
import { command, job, query } from "./shapes";

/** The longest folder path an input may name (Windows' long-path limit; Linux's PATH_MAX is 4096). */
export const MAX_PROJECT_PATH = 32_767;

/** An absolute folder path: `/...` (Linux, macOS), `C:\...` or `C:/...`, or a `\\server\share` path (Windows). */
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:[\\/]|\\\\)/;

/** A folder path as an input: absolute, bounded, and with no NUL character (no file system accepts one). */
export const projectPathSchema = z
	.string()
	.min(1)
	.max(MAX_PROJECT_PATH)
	.regex(ABSOLUTE_PATH, "an absolute path")
	.refine((path) => !path.includes("\u0000"), "no NUL character");

/**
 * Which of the spec's three signals said a folder is an OAK project, in the order they are tried: `pyproject.toml`
 * depends on `agentkernel`; `config.yaml` and `app.py` exist; `config.yaml` and a top-level Python file that
 * imports `agentkernel`.
 */
export const ProjectSignal = z.enum([
	"dependency",
	"configAndApp",
	"configAndModule",
]);
export type ProjectSignal = z.infer<typeof ProjectSignal>;

/**
 * The open project. `id` is the first 16 hex characters of the SHA-256 of `root`; `name` is the folder's name;
 * `signal` is what made it an OAK project.
 */
export const projectSchema = z.object({
	id: ProjectId,
	root: z.string(),
	name: z.string(),
	signal: ProjectSignal,
});
export type Project = z.infer<typeof projectSchema>;

/** What the version check found last time, as the recent list shows it (written from P2 Task 9). */
export const RecentVersionNote = z.enum(["readOnly", "newer", "notInstalled"]);
export type RecentVersionNote = z.infer<typeof RecentVersionNote>;

/**
 * One entry of the recent-projects list. `lastOpenedAt` is milliseconds since the epoch. `version`, `versionNote` and
 * `frameworks` are what the last open found (unset, and `[]`, until P2 Task 9 writes them); `constraint` is the
 * dependency's specifier (`>=0.10`) when the version came from it alone (nothing installed or locked), which Welcome
 * shows instead of the lower bound. `missing` is true when the folder is no longer there: the only thing checked on
 * disk, since Welcome reads no project's files. `displayRoot` is computed on each read, never stored.
 */
export const recentProjectSchema = z.object({
	root: z.string(),
	name: z.string(),
	lastOpenedAt: z.number().int().nonnegative(),
	version: z.string().optional(),
	versionNote: RecentVersionNote.optional(),
	constraint: z.string().optional(),
	frameworks: z.array(z.string()),
	missing: z.boolean(),
	/** The folder with the home folder as `~` ("~/code/support-triage"), present only when it is under it. */
	displayRoot: z.string().optional(),
});
export type RecentProject = z.infer<typeof recentProjectSchema>;

/** The most entries the recent-projects list keeps. */
export const RECENT_PROJECTS_LIMIT = 20;

/** The project open in this window, if any. */
export const projectCurrent = query({
	name: "project.current",
	input: z.strictObject({}),
	output: z.object({ project: projectSchema.optional() }),
});

/** The recent-projects list, the most recently opened first. */
export const projectRecent = query({
	name: "project.recent",
	input: z.strictObject({}),
	output: z.object({
		projects: z.array(recentProjectSchema).max(RECENT_PROJECTS_LIMIT),
	}),
});

/** Removes a folder from the recent-projects list (a folder not in it is not an error). */
export const projectRemoveRecent = command({
	name: "project.removeRecent",
	input: z.strictObject({ root: projectPathSchema }),
	output: z.object({}),
});

/**
 * Opens a folder. It answers `opened` with the project once the project open before it is closed, `notAProject`
 * with what the folder is (a Python project without OAK, an empty folder, or something else), or `stayed` when the
 * open project has jobs running and the person chose to keep it (as `project.close` answers); the last two leave the
 * project that was open as it was. A folder that is not there fails with `project.notFound`; one that cannot be listed
 * with `project.unreadable`.
 */
export const projectOpen = job({
	name: "project.open",
	input: z.strictObject({ path: projectPathSchema }),
	result: z.discriminatedUnion("outcome", [
		z.object({ outcome: z.literal("opened"), project: projectSchema }),
		z.object({
			outcome: z.literal("notAProject"),
			kind: z.enum(["python", "empty", "other"]),
		}),
		// Asked whether to close the open project while its jobs ran, the person chose to keep it: nothing opened.
		z.object({ outcome: z.literal("stayed") }),
	]),
	title: "Open a project",
	cancellable: true,
	survivesQuit: false,
	errors: [ERROR_CODES.projectNotFound, ERROR_CODES.projectUnreadable],
});

/**
 * Asks for a folder with the system's folder dialog (desktop-only: the browser's mock answers its fixture folder).
 * A command, not a query: it opens a window. `path` is absent when the dialog was cancelled.
 */
export const projectChooseFolder = command({
	name: "project.chooseFolder",
	input: z.strictObject({}),
	output: z.object({ path: z.string().optional() }),
});

/**
 * Whether the Studio is in step with the project's files: `reading` while it reads what changed on disk, `inSync`
 * once it has, `unreadable` when a file it needs (`pyproject.toml`) cannot be read, named in `unreadableFile`.
 */
export const FileSync = z.enum(["inSync", "reading", "unreadable"]);
export type FileSync = z.infer<typeof FileSync>;

/**
 * The open project as the status bar shows it: its folder (`displayRoot` with the home folder shortened to `~`),
 * its git branch (absent when git was not found, the folder is not a repository, or the branch cannot be read;
 * `HEAD` on a detached head) and whether the Studio is in step with its files.
 */
export const projectStatus = query({
	name: "project.status",
	input: z.strictObject({ projectId: ProjectId }),
	output: z.object({
		root: z.string(),
		displayRoot: z.string(),
		gitBranch: z.string().optional(),
		fileSync: FileSync,
		unreadableFile: z.string().optional(),
	}),
	errors: [ERROR_CODES.projectNotOpen],
});

/**
 * Closes the open project: its jobs are cancelled (after asking, when any are running), its sessions stopped, its
 * watch ended and its recorded commands dropped. `closed` when it closed; `stayed` when the person chose to keep it
 * open (a job that must finish, or one they did not want cancelled). Neither is an error. Only the window's project
 * closes: any other id (a folder still being opened, say) fails with `project.notOpen`.
 */
export const projectClose = command({
	name: "project.close",
	input: z.strictObject({ projectId: ProjectId }),
	output: z.object({ outcome: z.enum(["closed", "stayed"]) }),
	errors: [ERROR_CODES.projectNotOpen],
});
