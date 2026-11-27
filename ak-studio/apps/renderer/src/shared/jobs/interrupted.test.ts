// The interrupted-job filter's tests (P2 Task 10, P1b final review): the banner shows a record of the given kinds
// only when it belongs to the open project or to no project; with no project open (or while the open project is
// still being read), only the records of no project.
import type { InterruptedJob } from "@ak-studio/contract";
import { describe, expect, it } from "vitest";
import { interruptedToShow } from "./interrupted";

const record = (
	jobId: string,
	kind: string,
	projectId?: string,
): InterruptedJob => ({
	jobId,
	kind,
	title: "A job",
	...(projectId === undefined ? {} : { projectId }),
	startedAt: 1,
	commandIds: [],
});

const records = [
	record("a", "deploy.apply", "p1"),
	record("b", "deploy.apply", "p2"),
	record("c", "deploy.apply"),
	record("d", "about.demoJob", "p1"),
];

describe("interruptedToShow", () => {
	it("keeps the open project's records and those of no project, of the given kinds", () => {
		expect(
			interruptedToShow(records, ["deploy.apply"], "p1").map((r) => r.jobId),
		).toEqual(["a", "c"]);
	});

	it("keeps only the records of no project when no project is open", () => {
		expect(
			interruptedToShow(records, ["deploy.apply"], undefined).map(
				(r) => r.jobId,
			),
		).toEqual(["c"]);
	});

	it("keeps nothing of other kinds", () => {
		expect(interruptedToShow(records, ["other.kind"], "p1")).toEqual([]);
	});
});
