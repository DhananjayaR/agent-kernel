// The e2e's test job kind (testJobs.ts) on the real services, as index.ts wires it when the test hooks are on: a
// started job of the kind blocks the quit (the quit plan's `blocking`), finishing it ends it succeeded, and a cancel
// (the quit rule's "Quit anyway") ends it cancelled. Without the test kinds, the contract's JobService refuses it.
// The project kind (Task 16 fix round 1) runs on the open project and asks before closing it stops it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeProjectFs } from "@ak-studio/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerServices } from "./services/registerServices";
import { defineTestJobs, testJobKinds } from "./testJobs";

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0))
		rmSync(root, { recursive: true, force: true });
});

function services(withTestKinds: boolean) {
	const root = mkdtempSync(join(tmpdir(), "ak-studio-test-jobs-"));
	roots.push(root);
	return registerServices({
		window: () => null,
		app: {
			version: "1.0.0",
			platform: "linux",
			preferencesFile: join(root, "preferences.json"),
		},
		jobRecordsDir: join(root, "jobs"),
		recentFile: join(root, "recent-projects.json"),
		chooseFolder: async () => undefined,
		openExternal: async () => {},
		confirmClose: async () => "close" as const,
		log: vi.fn(),
		...(withTestKinds ? { jobKinds: testJobKinds() } : {}),
	});
}

describe("the test job kind", () => {
	it("blocks the quit while it runs, and ends succeeded when finished", async () => {
		const { jobs } = services(true);
		const test = defineTestJobs(jobs);
		const jobId = test.startSurvivingJob();
		await vi.waitFor(() =>
			expect(jobs.quitPlan().blocking.map((job) => job.id)).toEqual([jobId]),
		);
		expect(jobs.quitPlan().toCancel).toEqual([]);
		test.finishSurvivingJobs();
		await vi.waitFor(() =>
			expect(jobs.list().find((job) => job.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		expect(jobs.quitPlan().blocking).toEqual([]);
	});

	it("ends cancelled when the quit cancels it", async () => {
		const { jobs } = services(true);
		const jobId = defineTestJobs(jobs).startSurvivingJob();
		await jobs.cancelAll([{ id: jobId }]);
		expect(jobs.list().find((job) => job.id === jobId)?.state).toBe(
			"cancelled",
		);
	});

	it("runs a project's job that asks before it is stopped: closing the project would ask about it, and a cancel ends it", async () => {
		const { jobs, scopes } = services(true);
		scopes.open("p1", { root: "/p1", fs: new FakeProjectFs("/p1") });
		const test = defineTestJobs(jobs, async () => "p1");
		const jobId = await test.startProjectJob();
		await vi.waitFor(() =>
			expect(jobs.projectPlan("p1").toCancel.map((job) => job.id)).toEqual([
				jobId,
			]),
		);
		expect(jobs.projectPlan("p1").cancelSilently).toEqual([]);
		expect(test.jobState(jobId)).toBe("running");
		await jobs.cancelAll([{ id: jobId }]);
		expect(jobs.list().find((job) => job.id === jobId)?.state).toBe(
			"cancelled",
		);
	});

	it("refuses to start the project's job with no project open", async () => {
		const { jobs } = services(true);
		await expect(
			defineTestJobs(jobs, async () => undefined).startProjectJob(),
		).rejects.toThrow(/no project is open/);
	});

	it("is not a kind the app's JobService runs", () => {
		const { jobs } = services(false);
		expect(() => defineTestJobs(jobs)).toThrow(/not a job kind/);
	});
});
