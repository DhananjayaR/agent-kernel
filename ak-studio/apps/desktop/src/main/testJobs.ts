// Test-only job kinds for the Electron e2e (tests/e2e/electron.spec.ts): a job marked `survivesQuit`, so the quit
// rule's "Wait" dialog can be proved before P10 brings the first real one (`terraform apply`); and a job on the open
// project that asks before it is stopped (Task 16 fix round 1), so closing a project with a job running can be proved
// now that P2's own project jobs (re-reading the OAK version) are stopped without asking. Registered only when
// index.ts turns the test hooks on (a development or e2e build, unpackaged, started with AK_STUDIO_TEST_HOOKS=1):
// never in a production or packaged build (tools/packaged-smoke.mjs checks its name is not in the bundle), and never
// in the mock transport. It is not in the contract, so the renderer cannot start it: the test starts and finishes it
// through main's test hooks (`app.evaluate`).
import {
	jobKinds as contractJobKinds,
	ERROR_CODES,
	type JobId,
	job,
	ProjectId,
} from "@ak-studio/contract";
import type { JobService } from "@ak-studio/runtime";
import { z } from "zod";

/** The test kind's name. */
const TEST_SURVIVING_JOB = "test.survivesQuit";

/**
 * A started job of this kind blocks the quit until it finishes, or the person chooses "Quit anyway". Built when
 * asked, not at module load, so a production build (which never asks) drops it with the rest of this module.
 */
function testSurvivingJob() {
	return job({
		name: TEST_SURVIVING_JOB,
		input: z.strictObject({}),
		result: z.object({}),
		title: "Test job that must finish",
		cancellable: false,
		survivesQuit: true,
	});
}

/** The project test kind's name. */
const TEST_PROJECT_JOB = "test.projectWork";

/**
 * A job on a project that runs until it is cancelled, and asks before quitting or closing the project stops it (the
 * default). Built when asked, as the surviving kind is.
 */
function testProjectJob() {
	return job({
		name: TEST_PROJECT_JOB,
		input: z.strictObject({ projectId: ProjectId }),
		result: z.object({}),
		errors: [ERROR_CODES.projectNotOpen],
		title: "Test job on the project",
		cancellable: true,
		survivesQuit: false,
	});
}

/** The contract's job kinds and the test kinds: what JobService runs while the test hooks are on. */
export function testJobKinds() {
	return Object.freeze({
		...contractJobKinds,
		[TEST_SURVIVING_JOB]: testSurvivingJob(),
		[TEST_PROJECT_JOB]: testProjectJob(),
	});
}

/** What the test hooks can do with the test kind. */
export interface TestJobs {
	/** Starts a job of the test kind; it runs until `finishSurvivingJobs` or a cancel (Quit anyway). */
	startSurvivingJob(): JobId;
	/** Ends every running job of the test kind, as if its work were done. */
	finishSurvivingJobs(): void;
	/** Starts a job of the project test kind on the open project; it runs until cancelled. Throws with none open. */
	startProjectJob(): Promise<JobId>;
	/** A job's state, as JobService lists it (undefined when it is not listed). */
	jobState(jobId: string): string | undefined;
}

/**
 * Gives the test kinds their runners on `jobs` (built with testJobKinds()), and answers the calls that drive them.
 * `currentProjectId` answers the open project's id (index.ts asks `project.current`).
 */
export function defineTestJobs(
	jobs: JobService,
	currentProjectId: () => Promise<string | undefined> = async () => undefined,
): TestJobs {
	// `jobs` was built with testJobKinds() (registerServices' `jobKinds`); its type names the contract's kinds only.
	const service = jobs as unknown as JobService<
		ReturnType<typeof testJobKinds>
	>;
	// By job id: a finish may come before the job's runner has been called (it starts after the record is written).
	const started = new Set<JobId>();
	const finished = new Set<JobId>();
	const finishers = new Map<JobId, () => void>();
	service.define(
		TEST_SURVIVING_JOB,
		(_input, ctx) =>
			new Promise<Record<string, never>>((resolve, reject) => {
				if (finished.has(ctx.jobId)) {
					resolve({});
					return;
				}
				finishers.set(ctx.jobId, () => resolve({}));
				ctx.signal.addEventListener(
					"abort",
					() => {
						finishers.delete(ctx.jobId);
						reject(ctx.signal.reason);
					},
					{ once: true },
				);
			}),
	);
	const start = service.handler(TEST_SURVIVING_JOB);
	service.define(
		TEST_PROJECT_JOB,
		(_input, ctx) =>
			new Promise<Record<string, never>>((_resolve, reject) => {
				ctx.signal.addEventListener("abort", () => reject(ctx.signal.reason), {
					once: true,
				});
			}),
	);
	const startOnProject = service.handler(TEST_PROJECT_JOB);
	return {
		jobState: (jobId) =>
			jobs.list().find((listed) => listed.id === jobId)?.state,
		startProjectJob: async () => {
			const projectId = await currentProjectId();
			if (projectId === undefined)
				throw new Error("no project is open to start the test job on");
			const { jobId } = (await startOnProject({ projectId })) as {
				jobId: JobId;
			};
			return jobId;
		},
		startSurvivingJob: () => {
			const { jobId } = start({}) as { jobId: JobId };
			started.add(jobId);
			return jobId;
		},
		finishSurvivingJobs: () => {
			for (const jobId of started) {
				finished.add(jobId);
				finishers.get(jobId)?.();
				finishers.delete(jobId);
			}
			started.clear();
		},
	};
}
