// killTree tests with an injected platform, signal sender and taskkill runner (P2-plan rulings 1 and 19): on POSIX
// the child's process group gets a terminate signal, then a kill three seconds later even if the child itself has
// gone (a grandchild may ignore the first); a group already gone is not an error. On Windows it runs
// `taskkill /pid <pid> /T /F` from the system folder. The real tree kill on Linux is proved in
// NodeProcessLauncher.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KILL_GRACE_MS, killTree } from "./killTree";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("killTree", () => {
	it("terminates the process group on POSIX, then kills it after three seconds", () => {
		const kill = vi.fn();
		killTree({ pid: 4242 }, { platform: "linux", kill });
		expect(kill.mock.calls).toEqual([[-4242, "SIGTERM"]]);
		vi.advanceTimersByTime(KILL_GRACE_MS - 1);
		expect(kill).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		expect(kill.mock.calls).toEqual([
			[-4242, "SIGTERM"],
			[-4242, "SIGKILL"],
		]);
		expect(KILL_GRACE_MS).toBe(3000);
	});

	it("does the same on macOS, and a group already gone is not an error", () => {
		const gone = Object.assign(new Error("kill ESRCH"), { code: "ESRCH" });
		const kill = vi.fn(() => {
			throw gone;
		});
		expect(() =>
			killTree({ pid: 7 }, { platform: "darwin", kill }),
		).not.toThrow();
		expect(() => vi.advanceTimersByTime(KILL_GRACE_MS)).not.toThrow();
		expect(kill.mock.calls).toEqual([
			[-7, "SIGTERM"],
			[-7, "SIGKILL"],
		]);
	});

	it("passes on any other failure to signal", () => {
		const denied = Object.assign(new Error("kill EPERM"), { code: "EPERM" });
		expect(() =>
			killTree(
				{ pid: 7 },
				{
					platform: "linux",
					kill: () => {
						throw denied;
					},
				},
			),
		).toThrow(denied);
	});

	it("does nothing for a child that never started (no pid)", () => {
		const kill = vi.fn();
		const taskkill = vi.fn();
		killTree({ pid: undefined }, { platform: "linux", kill });
		killTree({ pid: undefined }, { platform: "win32", taskkill });
		vi.advanceTimersByTime(KILL_GRACE_MS);
		expect(kill).not.toHaveBeenCalled();
		expect(taskkill).not.toHaveBeenCalled();
	});

	it("runs taskkill for the whole tree on Windows, from the system folder", () => {
		const taskkill = vi.fn();
		const kill = vi.fn();
		killTree(
			{ pid: 900 },
			{
				platform: "win32",
				kill,
				taskkill,
				systemRoot: "C:\\Windows",
			},
		);
		expect(taskkill).toHaveBeenCalledWith(
			"C:\\Windows\\System32\\taskkill.exe",
			["/pid", "900", "/T", "/F"],
		);
		vi.advanceTimersByTime(KILL_GRACE_MS);
		expect(kill).not.toHaveBeenCalled();
	});
});
