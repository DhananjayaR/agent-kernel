// The desktop's placeholder ports (until P2 Task 5): building and passing them is harmless, using any of them fails
// loudly, naming the port and the task that brings the real one.
import { describe, expect, it } from "vitest";
import {
	unavailableLauncher,
	unavailableProjectFs,
	unavailableWatcher,
} from "./unavailablePorts";

describe("the desktop's placeholder ports", () => {
	it("fail on use, saying the real port comes in P2 Task 5", async () => {
		await expect(
			unavailableLauncher.launch({
				executable: "uv",
				args: [],
				cwd: "/",
				signal: new AbortController().signal,
			}),
		).rejects.toThrow(/ProcessLauncher is not available until P2 Task 5/);
		expect(() => unavailableProjectFs("/projects/p1")).toThrow(
			/ProjectFs is not available until P2 Task 5/,
		);
		expect(() => unavailableWatcher.watch("/projects/p1", () => {})).toThrow(
			/Watcher is not available until P2 Task 5/,
		);
	});
});
