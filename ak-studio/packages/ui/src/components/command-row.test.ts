// How a recorded command reads as one line (P2 design gate row (b)): the environment's variables first, a secret as
// `NAME=[hidden]` (never its value or dots of its length), then the executable and its arguments, quoted as typed.
import { describe, expect, it } from "vitest";
import { uiStrings } from "../strings";
import { commandStatus, formatCommand } from "./command-row";

describe("formatCommand", () => {
	it("puts the environment before the executable and hides a secret's value", () => {
		expect(
			formatCommand(
				"uv",
				["run", "python", "app.py"],
				[{ name: "OPENAI_API_KEY" }, { name: "REGION", value: "West Europe" }],
			),
		).toBe("OPENAI_API_KEY=[hidden] REGION='West Europe' uv run python app.py");
	});

	it("reads as before with no environment", () => {
		expect(formatCommand("uv", ["add", "agentkernel[openai]>=0.10"])).toBe(
			"uv add agentkernel[openai]>=0.10",
		);
	});

	it("shows an empty value as an empty quoted string, not as hidden", () => {
		expect(formatCommand("env", [], [{ name: "EMPTY", value: "" }])).toBe(
			"EMPTY='' env",
		);
	});

	it("takes the hidden word from the strings", () => {
		expect(formatCommand("uv", ["sync"], [{ name: "TOKEN" }], "<secret>")).toBe(
			"TOKEN=<secret> uv sync",
		);
	});
});

describe("commandStatus", () => {
	const text = uiStrings.commandRow;
	it("reads a stopped command as Stopped in the not-set-up state", () => {
		expect(commandStatus("stopped", undefined, text)).toEqual({
			status: "not-set-up",
			label: "Stopped",
		});
	});

	it("reads a non-zero exit as failed", () => {
		expect(commandStatus("ended", 1, text)).toEqual({
			status: "failed",
			label: "Exit 1",
		});
	});

	it("reads a command whose program was not found as Not found in the not-set-up state, never as a signal", () => {
		expect(commandStatus("ended", null, text, true)).toEqual({
			status: "not-set-up",
			label: "Not found",
		});
		expect(commandStatus("ended", null, text)).toEqual({
			status: "failed",
			label: "Ended by a signal",
		});
	});

	it("reads a running command as running and exit 0 as passed", () => {
		expect(commandStatus("running", undefined, text).status).toBe("running");
		expect(commandStatus("ended", 0, text)).toEqual({
			status: "passed",
			label: "Exit 0",
		});
	});
});
