// The recorded-command operations: list the records (the app's, and one project's) and stop a running command.
import { describe, expect, it } from "vitest";
import { commandsList, commandsStop } from "./commands";
import { ERROR_CODES } from "./errors";
import { operations } from "./operations";

const record = {
	id: "c1",
	source: "app",
	executable: "uv",
	args: ["--version"],
	cwd: "/home/studio",
	env: [{ name: "TOKEN_FILE" }],
	state: "ended",
	startedAt: 1,
	endedAt: 2,
	exitCode: 0,
};

describe("commands operations", () => {
	it("are a query and a command, in the operations map", () => {
		expect([commandsList.shape, commandsStop.shape]).toEqual([
			"query",
			"command",
		]);
		expect(operations["commands.list"]).toBe(commandsList);
		expect(operations["commands.stop"]).toBe(commandsStop);
	});

	it("list takes an optional projectId and answers records", () => {
		expect(commandsList.input.parse({})).toEqual({});
		expect(commandsList.input.parse({ projectId: "p1" })).toEqual({
			projectId: "p1",
		});
		expect(commandsList.input.safeParse({ projectId: "" }).success).toBe(false);
		expect(
			commandsList.input.safeParse({ projectId: "p".repeat(201) }).success,
		).toBe(false);
		expect(commandsList.input.safeParse({ other: 1 }).success).toBe(false);
		expect(commandsList.output.parse({ records: [record] })).toEqual({
			records: [record],
		});
	});

	it("stop takes a bounded command id and lists command.notFound and job.notCancellable", () => {
		expect(commandsStop.input.parse({ commandId: "c1" })).toEqual({
			commandId: "c1",
		});
		for (const commandId of ["", "c".repeat(201)])
			expect(commandsStop.input.safeParse({ commandId }).success).toBe(false);
		expect(commandsStop.errors).toEqual([
			ERROR_CODES.commandNotFound,
			ERROR_CODES.jobNotCancellable,
		]);
		expect(ERROR_CODES.commandNotFound).toBe("command.notFound");
	});
});
