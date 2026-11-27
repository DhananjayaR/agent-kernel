// killTree tests with an injected platform, signal sender and taskkill runner (P2-plan rulings 1 and 19): on POSIX
// the child's process group gets a terminate signal, then a kill three seconds later if the group still exists, even
// when the child itself has gone (a grandchild may ignore the first); a group that ends before then gets no kill (its
// id could be reused), and a group already gone is not an error. On Windows it runs
// `taskkill /pid <pid> /T /F` from the system folder. The real tree kill on Linux is proved in
// NodeProcessLauncher.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KILL_GRACE_MS, killTree, PROBE_INTERVAL_MS } from "./killTree";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("killTree", () => {
	const gone = (): Error =>
		Object.assign(new Error("kill ESRCH"), { code: "ESRCH" });
	/** The signals sent, leaving out the existence probes (signal 0). */
	const sent = (kill: ReturnType<typeof vi.fn>): unknown[] =>
		kill.mock.calls.filter(([, signal]) => signal !== 0);

	it("terminates the process group on POSIX, then kills it after three seconds while it still exists", () => {
		const kill = vi.fn();
		killTree({ pid: 4242 }, { platform: "linux", kill });
		expect(kill.mock.calls).toEqual([[-4242, "SIGTERM"]]);
		vi.advanceTimersByTime(KILL_GRACE_MS - 1);
		expect(sent(kill)).toEqual([[-4242, "SIGTERM"]]);
		// The group is probed while it is waited for.
		expect(kill).toHaveBeenCalledWith(-4242, 0);
		vi.advanceTimersByTime(1);
		expect(sent(kill)).toEqual([
			[-4242, "SIGTERM"],
			[-4242, "SIGKILL"],
		]);
		vi.advanceTimersByTime(10 * KILL_GRACE_MS);
		expect(sent(kill)).toHaveLength(2);
		expect(KILL_GRACE_MS).toBe(3000);
	});

	it("sends no kill, and stops probing, once the whole group has ended before three seconds", () => {
		let ended = false;
		const kill = vi.fn((_pid: number, signal: NodeJS.Signals | 0) => {
			if (signal === 0 && ended) throw gone();
		});
		killTree({ pid: 4242 }, { platform: "linux", kill });
		vi.advanceTimersByTime(1000);
		ended = true;
		vi.advanceTimersByTime(PROBE_INTERVAL_MS);
		const probes = kill.mock.calls.length;
		vi.advanceTimersByTime(10 * KILL_GRACE_MS);
		expect(kill.mock.calls.length).toBe(probes);
		expect(sent(kill)).toEqual([[-4242, "SIGTERM"]]);
	});

	it("does the same on macOS, and a group already gone at the terminate signal is not an error and gets nothing more", () => {
		const kill = vi.fn(() => {
			throw gone();
		});
		expect(() =>
			killTree({ pid: 7 }, { platform: "darwin", kill }),
		).not.toThrow();
		expect(() => vi.advanceTimersByTime(KILL_GRACE_MS)).not.toThrow();
		expect(kill.mock.calls).toEqual([[-7, "SIGTERM"]]);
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
