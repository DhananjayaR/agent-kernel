// The recent list's helpers that ProjectService's tests do not reach one by one: how a folder path becomes a
// project's root (one spelling per folder, so one id, one scope and one recent entry), and a folder's name.
import { describe, expect, it } from "vitest";
import { folderName, normaliseRoot } from "./recent";

describe("normaliseRoot", () => {
	it.each([
		["/work/alpha", "/work/alpha"],
		["/work/alpha/", "/work/alpha"],
		["/work//alpha///", "/work/alpha"],
		["/work/./alpha", "/work/alpha"],
		["/work/x/../alpha", "/work/alpha"],
		["/..", "/"],
		["/", "/"],
		["C:\\work\\alpha\\", "C:\\work\\alpha"],
		["C:\\work\\x\\..\\alpha", "C:\\work\\alpha"],
		["C:/work/alpha/", "C:/work/alpha"],
		["C:\\", "C:\\"],
		["\\\\server\\share\\alpha\\", "\\\\server\\share\\alpha"],
	])("reads %s as %s", (path, root) => {
		expect(normaliseRoot(path)).toBe(root);
	});
});

describe("folderName", () => {
	it.each([
		["/work/alpha", "alpha"],
		["C:\\work\\alpha", "alpha"],
		["/", "/"],
	])("names %s %s", (root, name) => {
		expect(folderName(root)).toBe(name);
	});
});
