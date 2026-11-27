// killTree: stops a process and everything it started (P2-plan ruling 19). On POSIX the child leads its own process
// group (NodeProcessLauncher starts it detached), so the group gets a terminate signal and, three seconds later, a
// kill if the group still exists: the kill goes out even when the child itself has already ended, because a
// grandchild may ignore the first signal. Until then the group is probed (signal 0) every PROBE_INTERVAL_MS; once it
// has ended nothing more is sent, since its id could be reused by an unrelated group. A group that is already gone
// is not an error. On Windows, `taskkill /pid <pid> /T /F` from the system folder
// ends the tree. One of the two files that may import node:child_process (ruling 5, enforced by dependency-cruiser
// and Biome). The platform, the signal sender and the taskkill runner are passed in for the tests.
import { spawn } from "node:child_process";
import { win32 } from "node:path";

/** How long a terminated process group has before it is killed. */
export const KILL_GRACE_MS = 3000;
/** How often a terminated group is asked whether it still exists. */
export const PROBE_INTERVAL_MS = 250;

/** Sends a signal (0 only asks whether the target exists); a negative pid is a process group. */
type Kill = (pid: number, signal: NodeJS.Signals | 0) => void;

export interface KillTreeOptions {
	platform: NodeJS.Platform;
	/** Sends a signal; a negative pid is a process group. Defaults to `process.kill`. */
	kill?: Kill;
	/** Windows: runs taskkill with its arguments. Defaults to a hidden, detached spawn. */
	taskkill?: (file: string, args: string[]) => void;
	/** Windows: the system folder. Defaults to `%SystemRoot%`, then `C:\Windows`. */
	systemRoot?: string;
}

export function killTree(
	child: { readonly pid?: number | undefined },
	options: KillTreeOptions,
): void {
	const { pid } = child;
	if (pid === undefined) return;
	if (options.platform === "win32") {
		const systemRoot =
			options.systemRoot ?? process.env.SystemRoot ?? "C:\\Windows";
		const run = options.taskkill ?? runTaskkill;
		run(win32.join(systemRoot, "System32", "taskkill.exe"), [
			"/pid",
			String(pid),
			"/T",
			"/F",
		]);
		return;
	}
	const kill: Kill =
		options.kill ??
		((target, signal) => {
			process.kill(target, signal);
		});
	if (!signalGroup(kill, pid, "SIGTERM")) return;
	let waited = 0;
	const timer = setInterval(() => {
		waited += PROBE_INTERVAL_MS;
		try {
			if (waited < KILL_GRACE_MS) {
				if (signalGroup(kill, pid, 0)) return;
			} else {
				signalGroup(kill, pid, "SIGKILL");
			}
		} catch {
			// Nobody is left to tell (EPERM): a failure here must not end the main process.
		}
		clearInterval(timer);
	}, PROBE_INTERVAL_MS);
	// The pending kill must not keep the app from quitting.
	timer.unref?.();
}

/** Signals the group; false when it has already ended (ESRCH). Any other failure is thrown. */
function signalGroup(
	kill: Kill,
	pid: number,
	signal: NodeJS.Signals | 0,
): boolean {
	try {
		kill(-pid, signal);
		return true;
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw err;
		return false;
	}
}

function runTaskkill(file: string, args: string[]): void {
	const child = spawn(file, args, {
		shell: false,
		stdio: "ignore",
		windowsHide: true,
	});
	// A taskkill that cannot start leaves nothing to clean up; the tree is then left as it is.
	child.on("error", () => {});
}
