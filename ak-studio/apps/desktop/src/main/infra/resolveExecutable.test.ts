// resolveExecutable tests, with an injected file check and platform, so the Windows and macOS lookups run on any
// computer: the first match on the search path wins; Windows tries each PATHEXT ending; empty and relative search
// path entries are skipped (they would resolve against the project folder); a name with a path separator is refused.
import { describe, expect, it } from "vitest";
import { resolveExecutable } from "./resolveExecutable";

const existing =
	(...files: string[]) =>
	async (file: string): Promise<boolean> =>
		files.includes(file);

describe("resolveExecutable", () => {
	it("answers the first match on a POSIX search path", async () => {
		await expect(
			resolveExecutable("uv", {
				path: "/usr/local/bin:/home/studio/.local/bin:/usr/bin",
				platform: "linux",
				exists: existing("/home/studio/.local/bin/uv", "/usr/bin/uv"),
			}),
		).resolves.toBe("/home/studio/.local/bin/uv");
	});

	it("answers undefined when the name is on no entry (macOS too)", async () => {
		await expect(
			resolveExecutable("uv", {
				path: "/usr/local/bin:/usr/bin",
				platform: "darwin",
				exists: existing(),
			}),
		).resolves.toBeUndefined();
	});

	it("skips empty and relative entries, which would search the working directory", async () => {
		const checked: string[] = [];
		await expect(
			resolveExecutable("uv", {
				path: ":.:bin:/usr/bin",
				platform: "linux",
				exists: async (file) => {
					checked.push(file);
					return true;
				},
			}),
		).resolves.toBe("/usr/bin/uv");
		expect(checked).toEqual(["/usr/bin/uv"]);
	});

	it("tries each PATHEXT ending on Windows, entry by entry, with the Windows delimiter", async () => {
		const checked: string[] = [];
		const exists = async (file: string): Promise<boolean> => {
			checked.push(file);
			return file === "C:\\Tools\\uv.cmd";
		};
		await expect(
			resolveExecutable("uv", {
				path: "C:\\Windows\\System32;C:\\Tools",
				pathExt: ".EXE;.CMD",
				platform: "win32",
				exists,
			}),
		).resolves.toBe("C:\\Tools\\uv.cmd");
		expect(checked).toEqual([
			"C:\\Windows\\System32\\uv.exe",
			"C:\\Windows\\System32\\uv.cmd",
			"C:\\Tools\\uv.exe",
			"C:\\Tools\\uv.cmd",
		]);
	});

	it("uses .exe and .cmd when Windows has no PATHEXT, and takes a name that already has an ending as it is", async () => {
		await expect(
			resolveExecutable("git", {
				path: "C:\\Git\\cmd",
				platform: "win32",
				exists: existing("C:\\Git\\cmd\\git.exe"),
			}),
		).resolves.toBe("C:\\Git\\cmd\\git.exe");
		await expect(
			resolveExecutable("git.exe", {
				path: "C:\\Git\\cmd",
				platform: "win32",
				exists: existing("C:\\Git\\cmd\\git.exe"),
			}),
		).resolves.toBe("C:\\Git\\cmd\\git.exe");
	});

	it("refuses a name with a path separator, on every platform", async () => {
		const options = { path: "/usr/bin", exists: existing() };
		await expect(
			resolveExecutable("bin/uv", { ...options, platform: "linux" }),
		).rejects.toThrow(/path separator/);
		await expect(
			resolveExecutable("../uv", { ...options, platform: "darwin" }),
		).rejects.toThrow(/path separator/);
		await expect(
			resolveExecutable("tools\\uv", { ...options, platform: "win32" }),
		).rejects.toThrow(/path separator/);
		await expect(
			resolveExecutable("", { ...options, platform: "linux" }),
		).rejects.toThrow(/empty/);
	});
});
