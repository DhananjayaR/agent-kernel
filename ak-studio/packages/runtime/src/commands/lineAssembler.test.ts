// LineAssembler tests: a process's output arrives in chunks that need not end at a line break; only whole lines
// reach the stream, so a line (or a secret) split over two chunks becomes one row, and a line longer than
// MAX_LINE_LENGTH, or the last line with no break, is still flushed.
import { describe, expect, it } from "vitest";
import { LineAssembler, MAX_LINE_LENGTH } from "./lineAssembler";

function setup(max?: number) {
	const writes: Array<[string, string]> = [];
	const assembler = new LineAssembler(
		(channel, text) => writes.push([channel, text]),
		max,
	);
	return { assembler, writes };
}

describe("LineAssembler", () => {
	it("is bounded at 64 KB a line", () => {
		expect(MAX_LINE_LENGTH).toBe(64 * 1024);
	});

	it("holds a partial line until its break arrives: a line split over two chunks is one write", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "hel");
		expect(writes).toEqual([]);
		assembler.push("stdout", "lo\nwor");
		expect(writes).toEqual([["stdout", "hello\n"]]);
		assembler.push("stdout", "ld\n");
		expect(writes).toEqual([
			["stdout", "hello\n"],
			["stdout", "world\n"],
		]);
	});

	it("passes every whole line of a chunk in one write, blank lines included", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "a\n\nb\r\nc");
		expect(writes).toEqual([["stdout", "a\n\nb\r\n"]]);
	});

	it("does not cut a \\r\\n split over two chunks into an extra row", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "a\r");
		assembler.push("stdout", "\nb\n");
		expect(writes).toEqual([["stdout", "a\r\nb\n"]]);
	});

	it("keeps each channel's partial line apart", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "out-");
		assembler.push("stderr", "err-");
		assembler.push("stdout", "1\n");
		assembler.push("stderr", "2\n");
		expect(writes).toEqual([
			["stdout", "out-1\n"],
			["stderr", "err-2\n"],
		]);
	});

	it("flushes the last line without a break, once", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "done");
		assembler.push("stderr", "warn");
		assembler.flush();
		assembler.flush();
		expect(writes).toEqual([
			["stdout", "done"],
			["stderr", "warn"],
		]);
	});

	it("flushes a line that reaches the bound without a break", () => {
		const { assembler, writes } = setup(8);
		assembler.push("stdout", "12345");
		assembler.push("stdout", "6789abcdefghijklm");
		expect(writes).toEqual([
			["stdout", "12345678"],
			["stdout", "9abcdefg"],
		]);
		assembler.flush();
		expect(writes.at(-1)).toEqual(["stdout", "hijklm"]);
	});

	it("flushes a 64 KB line at the default bound", () => {
		const { assembler, writes } = setup();
		assembler.push("stdout", "x".repeat(MAX_LINE_LENGTH - 1));
		expect(writes).toEqual([]);
		assembler.push("stdout", "xy");
		expect(writes).toEqual([["stdout", "x".repeat(MAX_LINE_LENGTH)]]);
		assembler.flush();
		expect(writes.at(-1)).toEqual(["stdout", "y"]);
	});
});
