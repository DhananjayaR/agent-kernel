// The recorded-command store (P2 Task 12): records by id, newest wins by `startedAt` and `state` (a late event never
// turns an ended record back into a running one), bounded like the main process's list, cleared per project when it
// closes, with the selection and the job filter beside the records.
import type { CommandRecord } from "@ak-studio/contract";
import {
	COMMAND_BACKLOG_LINES,
	COMMAND_RECORDS_KEPT,
} from "@ak-studio/runtime";
import { beforeEach, describe, expect, it } from "vitest";
import {
	applyCommands,
	COMMAND_OUTPUT_LINES,
	COMMAND_RECORDS_LIMIT,
	commandsFor,
	dropProjectCommands,
	outputKept,
	resetCommandStore,
	selectCommand,
	setJobFilter,
	useCommandStore,
} from "./commandStore";

const record = (
	id: string,
	state: CommandRecord["state"],
	startedAt = 1000,
	extra: Partial<CommandRecord> = {},
): CommandRecord => ({
	id,
	source: "app",
	executable: "uv",
	args: ["--version"],
	cwd: "/home/studio",
	env: [],
	state,
	startedAt,
	...(state === "running" ? {} : { endedAt: startedAt + 5, exitCode: 0 }),
	streamId: `stream-${id}`,
	...extra,
});

const records = () => useCommandStore.getState().records;

beforeEach(() => resetCommandStore());

describe("applyCommands", () => {
	it("keeps each record by id, and an ended record replaces its running one", () => {
		applyCommands([record("c1", "running"), record("c2", "running", 1001)]);
		applyCommands([record("c1", "ended")]);
		expect(records().c1?.state).toBe("ended");
		expect(records().c2?.state).toBe("running");
	});

	it("never turns an ended or stopped record back into a running one (a late event or list)", () => {
		applyCommands([record("c1", "ended"), record("c2", "stopped")]);
		const kept = records();
		applyCommands([record("c1", "running"), record("c2", "running")]);
		expect(records().c1?.state).toBe("ended");
		expect(records().c2?.state).toBe("stopped");
		// Nothing was newer: the store did not change, so no view re-renders.
		expect(records()).toBe(kept);
	});

	it("keeps the newer of two records with one id by startedAt", () => {
		applyCommands([record("c1", "ended", 2000)]);
		applyCommands([record("c1", "ended", 1000, { exitCode: 3 })]);
		expect(records().c1?.exitCode).toBe(0);
	});

	it("keeps as many lines of a command's output as the main process does (ruling 18)", () => {
		expect(COMMAND_OUTPUT_LINES).toBe(COMMAND_BACKLOG_LINES);
		expect(COMMAND_OUTPUT_LINES).toBe(10_000);
	});

	it(`keeps the newest ${COMMAND_RECORDS_LIMIT} records, as the main process does`, () => {
		expect(COMMAND_RECORDS_LIMIT).toBe(COMMAND_RECORDS_KEPT);
		applyCommands(
			Array.from({ length: COMMAND_RECORDS_LIMIT + 2 }, (_, i) =>
				record(`c${i}`, "ended", 1000 + i),
			),
		);
		expect(Object.keys(records())).toHaveLength(COMMAND_RECORDS_LIMIT);
		expect(records().c0).toBeUndefined();
		expect(records().c1).toBeUndefined();
		expect(records()[`c${COMMAND_RECORDS_LIMIT + 1}`]).toBeDefined();
	});
});

describe("commandsFor", () => {
	it("answers the app's records and the project's, in run order, and no other project's", () => {
		applyCommands([
			record("late", "ended", 3000, { projectId: "p1" }),
			record("app", "ended", 1000),
			record("other", "ended", 2000, { projectId: "p2" }),
			record("early", "running", 1500, { projectId: "p1" }),
		]);
		const ids = (projectId?: string) =>
			commandsFor(records(), projectId).map((r) => r.id);
		expect(ids("p1")).toEqual(["app", "early", "late"]);
		expect(ids()).toEqual(["app"]);
	});
});

describe("dropProjectCommands", () => {
	it("drops a closed project's records (it sends no final event for them), its selection and its filter", () => {
		applyCommands([
			record("app", "ended"),
			record("mine", "running", 1001, { projectId: "p1", jobId: "j1" }),
		]);
		selectCommand("mine");
		setJobFilter("j1");
		dropProjectCommands("p1");
		expect(Object.keys(records())).toEqual(["app"]);
		expect(useCommandStore.getState().selectedId).toBeUndefined();
		expect(useCommandStore.getState().jobFilter).toBeUndefined();
	});

	it("keeps the selection and the filter when they are not the project's", () => {
		applyCommands([
			record("app", "ended", 1000, { jobId: "j0" }),
			record("mine", "ended", 1001, { projectId: "p1" }),
		]);
		selectCommand("app");
		setJobFilter("j0");
		dropProjectCommands("p1");
		expect(useCommandStore.getState().selectedId).toBe("app");
		expect(useCommandStore.getState().jobFilter).toBe("j0");
	});
});

describe("outputKept", () => {
	it("reads a stream the main process no longer keeps (a record past its bound) as output not kept, not an error", () => {
		expect(
			outputKept({
				lines: [],
				dropped: 0,
				ended: true,
				error: { code: "stream.notFound", message: "gone" },
			}),
		).toBe(false);
		expect(outputKept({ lines: [], dropped: 0, ended: false })).toBe(true);
		expect(
			outputKept({
				lines: [],
				dropped: 0,
				ended: true,
				error: { code: "bridge.unavailable", message: "x" },
			}),
		).toBe(true);
	});
});
