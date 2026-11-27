// toolPath tests (P2-plan ruling 14), hermetic: the home folder, the app's PATH, the platform and the folder check
// are all passed in. The app's PATH comes first; ~/.local/bin and ~/.cargo/bin follow when they exist; the result
// has no repeats and no empty entries.
import { describe, expect, it } from "vitest";
import { toolPath } from "./toolPath";

const folders =
	(...dirs: string[]) =>
	(dir: string): boolean =>
		dirs.includes(dir);

describe("toolPath", () => {
	it("adds ~/.local/bin and ~/.cargo/bin after the app's PATH when they exist", () => {
		expect(
			toolPath({
				path: "/usr/local/bin:/usr/bin",
				home: "/home/studio",
				platform: "linux",
				isDirectory: folders(
					"/home/studio/.local/bin",
					"/home/studio/.cargo/bin",
				),
			}),
		).toBe(
			"/usr/local/bin:/usr/bin:/home/studio/.local/bin:/home/studio/.cargo/bin",
		);
	});

	it("leaves out a folder that does not exist", () => {
		expect(
			toolPath({
				path: "/usr/bin",
				home: "/home/studio",
				platform: "linux",
				isDirectory: folders("/home/studio/.cargo/bin"),
			}),
		).toBe("/usr/bin:/home/studio/.cargo/bin");
	});

	it("removes repeats and empty entries, keeping the first place", () => {
		expect(
			toolPath({
				path: "/home/studio/.local/bin::/usr/bin:/usr/bin:",
				home: "/home/studio",
				platform: "linux",
				isDirectory: folders("/home/studio/.local/bin"),
			}),
		).toBe("/home/studio/.local/bin:/usr/bin");
	});

	it("answers the folders alone when the app has no PATH", () => {
		expect(
			toolPath({
				path: undefined,
				home: "/home/studio",
				platform: "linux",
				isDirectory: folders("/home/studio/.local/bin"),
			}),
		).toBe("/home/studio/.local/bin");
	});

	it("uses the Windows delimiter and separator, and compares entries without case", () => {
		expect(
			toolPath({
				path: "C:\\Windows;C:\\Users\\Studio\\.local\\bin",
				home: "C:\\Users\\Studio",
				platform: "win32",
				isDirectory: folders(
					"C:\\Users\\Studio\\.local\\bin",
					"C:\\Users\\Studio\\.cargo\\bin",
				),
			}),
		).toBe(
			"C:\\Windows;C:\\Users\\Studio\\.local\\bin;C:\\Users\\Studio\\.cargo\\bin",
		);
		expect(
			toolPath({
				path: "c:\\users\\studio\\.LOCAL\\bin",
				home: "C:\\Users\\Studio",
				platform: "win32",
				isDirectory: folders("C:\\Users\\Studio\\.local\\bin"),
			}),
		).toBe("c:\\users\\studio\\.LOCAL\\bin");
	});
});
