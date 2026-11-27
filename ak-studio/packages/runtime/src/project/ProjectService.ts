// ProjectService, part 1 (P2 spec 2.3, P2-plan Task 8): which project is open in the window, the recent-projects
// list, and the job that opens a folder. Browser-safe, like the rest of packages/runtime, so the desktop app and
// the browser's mock transport serve it alike (P1b-plan ruling 9); ../features.ts lists its factory.
//
// `project.open` has two steps. "Reading the folder" builds the folder's ProjectFs with the host's factory and asks
// detectProject what it is (reads only; never a process, never a write). A folder that is not an OAK project
// answers `notAProject` and changes nothing. "Finding the OAK version" opens the new project's scope with that same
// ProjectFs and calls the version seam (`resolveVersion`: KernelService.resolve, wired in ../features.ts), whose
// answer (the version, a note and the frameworks) the recent entry keeps.
// Only once both steps are done does the job commit (its point of no return: `job.cancel` is refused from there).
// Then the project that was open is closed (its scope disposed, its recorded commands dropped), the new one made
// current, its recent entry written (best effort: a failed write is logged, never a failed open) and
// `domain.changed` announced for `project`. So a cancel or a failure in either step opens nothing and leaves the
// open project as it was (a scope opened for step 2 is closed again). Opening the project that is already open keeps its scope (its jobs and sessions run on), runs
// step 2 again and moves it to the top of the recent list.
//
// The recent list lives in the RecentStore port (the app's data folder; never the project): most recently opened
// first, one entry per folder, 20 at most. Its writes are taken one at a time. `project.recent` checks one thing on
// disk per entry, whether its folder is still there (`missing`); Welcome reads no project's files. Which project is
// open is held here, in the main process, so a reloaded window comes back to it (ruling 20).
import {
	type HandlerInputOf,
	type HandlerResultOf,
	type JobResultOf,
	type Operations,
	type Project,
	type ProjectId,
	RECENT_PROJECTS_LIMIT,
	type RecentVersionNote,
} from "@ak-studio/contract";
import type { FeatureDeps, FeatureService } from "../features";
import type { JobContext } from "../jobs";
import type { RecentEntry } from "../ports/recentStore";
import type { RequestRegistrar } from "../registry";
import { detectProject } from "./detect";
import {
	folderName,
	normaliseRoot,
	parseRecentEntries,
	projectIdOf,
	withOpened,
	withoutRoot,
} from "./recent";
import { projectStrings } from "./strings";

/**
 * The seam `project.open`'s second step calls: finds the OAK version of the project whose scope was just opened
 * (P2 Task 9 passes KernelService.resolve). It gets the job's context, so it reports into the job and stops on its
 * signal. A rejection fails the open, and the new scope is closed again. FEATURE_SERVICES builds this service with
 * `(deps) => new ProjectService(deps)` only (the generator's shape), so Task 9 hands the seam over with
 * `setVersionResolver` in `registerFeatureServices` (../features.ts), once KernelService is built; tests may pass
 * it to the constructor instead.
 */
export type ResolveVersion = (
	projectId: ProjectId,
	ctx: JobContext,
) => Promise<VersionFound | undefined>;

/** What the version step found, as the recent entry keeps it (KernelService's `recentVersionOf`). */
export interface VersionFound {
	version?: string;
	versionNote?: RecentVersionNote;
	frameworks: readonly string[];
}

/** A version seam that finds nothing (tests; the app's is KernelService.resolve, wired in ../features.ts). */
export const NO_VERSION_RESOLVER: ResolveVersion = async () => undefined;

export interface ProjectServiceOptions {
	/** `project.open`'s second step (default: NO_VERSION_RESOLVER). */
	resolveVersion?: ResolveVersion;
}

/** `project.open`'s two steps. */
const OPEN_STEPS = 2;

export class ProjectService implements FeatureService {
	readonly #deps: FeatureDeps;
	#resolveVersion: ResolveVersion;
	/** The project open in this window. */
	#current: Project | undefined;
	/** The last recent-list write; the next one waits for it. */
	#recentWrites: Promise<unknown> = Promise.resolve();

	constructor(deps: FeatureDeps, options: ProjectServiceOptions = {}) {
		this.#deps = deps;
		this.#resolveVersion = options.resolveVersion ?? NO_VERSION_RESOLVER;
	}

	/** Gives `project.open`'s second step its version lookup (P2 Task 9: KernelService.resolve). */
	setVersionResolver(resolve: ResolveVersion): void {
		this.#resolveVersion = resolve;
	}

	/** Answers `project.current`: the project open in this window, if any. */
	current(): HandlerResultOf<Operations["project.current"]> {
		return this.#current === undefined ? {} : { project: { ...this.#current } };
	}

	/** Answers `project.recent`: the stored list, each entry with whether its folder is gone. */
	async recent(): Promise<HandlerResultOf<Operations["project.recent"]>> {
		await this.#recentWrites.catch(() => {});
		const entries = parseRecentEntries(await this.#deps.recent.read()).slice(
			0,
			RECENT_PROJECTS_LIMIT,
		);
		const projects = await Promise.all(
			entries.map(async (entry) => ({
				...entry,
				frameworks: [...entry.frameworks],
				missing: await this.#isMissing(entry.root),
			})),
		);
		return { projects };
	}

	/** Answers `project.removeRecent`: drops the folder's entry (none is not an error) and announces the change. */
	async removeRecent({
		root,
	}: HandlerInputOf<Operations["project.removeRecent"]>): Promise<
		HandlerResultOf<Operations["project.removeRecent"]>
	> {
		const folder = normaliseRoot(root);
		await this.#updateRecent((entries) => withoutRoot(entries, folder));
		this.#deps.events.emit({ type: "domain.changed", domain: "project" });
		return {};
	}

	/**
	 * Runs one `project.open` job: reads the folder, then (an OAK project) opens its scope and finds its OAK version,
	 * then closes the project that was open, makes this one current, writes its recent entry and announces it. A
	 * folder that is not an OAK project answers `notAProject`; a cancel or failure opens nothing.
	 */
	async open(
		{ path }: HandlerInputOf<Operations["project.open"]>,
		ctx: JobContext,
	): Promise<JobResultOf<"project.open">> {
		const { scopes, events } = this.#deps;
		const root = normaliseRoot(path);

		ctx.step(1, OPEN_STEPS, projectStrings.steps.reading);
		const fs = this.#deps.projectFs(root);
		const detection = await detectProject(fs, ctx.signal);
		if (ctx.signal.aborted) ctx.cancel();
		if (detection.kind !== "oak") {
			return { outcome: "notAProject", kind: detection.kind };
		}
		const project: Project = {
			id: await projectIdOf(root),
			root,
			name: folderName(root),
			signal: detection.signal,
		};

		ctx.step(2, OPEN_STEPS, projectStrings.steps.version);
		const previous = this.#current;
		const reopening = previous?.id === project.id;
		if (!reopening) scopes.open(project.id, { root, fs });
		let found: VersionFound | undefined;
		try {
			found = await this.#resolveVersion(project.id, ctx);
			// P2 Task 10's "close this project while jobs run?" prompt goes here, before the point of no return: a
			// "no" ends the job cancelled with the new scope closed again, as a cancel does.
			// The point of no return: a job cancelled before it throws here, and from here `job.cancel` is refused,
			// so the switch below is never left half done.
			ctx.commit();
		} catch (err) {
			if (!reopening) await scopes.close(project.id);
			throw err;
		}

		if (previous && !reopening) await this.#close(previous.id);
		this.#current = project;
		// Best effort: the project is open whatever happens to its entry in the list.
		try {
			await this.#updateRecent((entries) =>
				withOpened(entries, {
					root,
					name: project.name,
					lastOpenedAt: this.#deps.clock.now(),
					...(found?.version === undefined ? {} : { version: found.version }),
					...(found?.versionNote === undefined
						? {}
						: { versionNote: found.versionNote }),
					frameworks: [...(found?.frameworks ?? [])],
				}),
			);
		} catch (err) {
			this.#deps.log(
				`could not write the recent-projects list after opening ${project.name}: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
		events.emit({ type: "domain.changed", domain: "project" });
		return { outcome: "opened", project: { ...project } };
	}

	/** Closes a project: its scope is disposed (its jobs, sessions and watchers stop) and its commands dropped. */
	async #close(projectId: ProjectId): Promise<void> {
		await this.#deps.scopes.close(projectId);
		this.#deps.commandRunner.dropProject(projectId);
	}

	/** Reads, changes and writes the recent list, one change at a time. */
	#updateRecent(
		change: (entries: RecentEntry[]) => RecentEntry[],
	): Promise<void> {
		const next = this.#recentWrites
			.catch(() => {})
			.then(async () => {
				const entries = parseRecentEntries(await this.#deps.recent.read());
				await this.#deps.recent.write(change(entries));
			});
		this.#recentWrites = next;
		return next;
	}

	/** Whether a recent folder is gone: the one check on disk. A folder that cannot be checked is not called gone. */
	async #isMissing(root: string): Promise<boolean> {
		try {
			return !(await this.#deps.projectFs(root).exists(""));
		} catch {
			return false;
		}
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("project.current", () => this.current());
		registry.handle("project.recent", () => this.recent());
		registry.handle("project.removeRecent", (input) =>
			this.removeRecent(input),
		);
		this.#deps.jobs.define("project.open", (input, ctx) =>
			this.open(input, ctx),
		);
		registry.handle("project.open", this.#deps.jobs.handler("project.open"));
	}
}
