// Which modal an ended open calls for, when the opening job shows inline (including "stayed", which only an open
// from the shell can end with: Welcome shows with no project open), and a folder's name from its path.
import type { Job } from "@ak-studio/contract";
import { describe, expect, it } from "vitest";
import { showOpening } from "../screens/WelcomeScreen";
import { folderNameOf, modalKindOf } from "./useOpening";

const job = (over: Partial<Job>): Job =>
	({
		id: "job-1",
		kind: "project.open",
		title: "Open a project",
		state: "running",
		cancellable: true,
		commandIds: [],
		startedAt: 1000,
		...over,
	}) as Job;

describe("modalKindOf", () => {
	it("calls for the notAProject kind, or unreadable for that failure; nothing otherwise", () => {
		expect(
			modalKindOf(
				job({
					state: "succeeded",
					result: { outcome: "notAProject", kind: "python" },
				}),
			),
		).toBe("python");
		expect(
			modalKindOf(
				job({
					state: "failed",
					error: { code: "project.unreadable", message: "x" } as Job["error"],
				}),
			),
		).toBe("unreadable");
		expect(
			modalKindOf(
				job({
					state: "failed",
					error: { code: "project.notFound", message: "x" } as Job["error"],
				}),
			),
		).toBeUndefined();
		expect(
			modalKindOf(job({ state: "succeeded", result: { outcome: "stayed" } })),
		).toBeUndefined();
		expect(modalKindOf(undefined)).toBeUndefined();
	});
});

describe("showOpening", () => {
	it("shows a running open from one second, and how it ended unless a modal or the shell shows it", () => {
		expect(showOpening(job({}), 1999)).toBe(false);
		expect(showOpening(job({}), 2000)).toBe(true);
		expect(
			showOpening(
				job({ state: "succeeded", result: { outcome: "stayed" } }),
				0,
			),
		).toBe(true);
		expect(
			showOpening(
				job({
					state: "succeeded",
					result: { outcome: "notAProject", kind: "empty" },
				}),
				0,
			),
		).toBe(false);
		expect(showOpening(job({ state: "cancelled" }), 0)).toBe(true);
		expect(showOpening(undefined, 0)).toBe(false);
	});
});

describe("folderNameOf", () => {
	it("is the last part of the path, on either separator", () => {
		expect(folderNameOf("/projects/notes")).toBe("notes");
		expect(folderNameOf("C:\\work\\notes\\")).toBe("notes");
	});
});
