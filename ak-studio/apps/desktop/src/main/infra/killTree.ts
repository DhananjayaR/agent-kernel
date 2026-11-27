// killTree: stops a process and everything it started (P2-plan ruling 19). On POSIX the child leads its own process
// group (NodeProcessLauncher starts it detached), so the group gets a terminate signal and, three seconds later, a
// kill: the second goes out even when the child itself has already ended, because a grandchild may ignore the
// first. A group that is already gone is not an error. On Windows, `taskkill /pid <pid> /T /F` from the system folder
// ends the tree. One of the two files that may import node:child_process (ruling 5, enforced by dependency-cruiser
// and Biome). The platform, the signal sender and the taskkill runner are passed in for the tests.
import { spawn } from "node:child_process";
import { win32 } from "node:path";

/** How long a terminated process group has before it is killed. */
export const KILL_GRACE_MS = 3000;

export interface KillTreeOptions {
	platform: NodeJS.Platform;
	/** Sends a signal; a negative pid is a process group. Defaults to `process.kill`. */
	kill?: (pid: number, signal: NodeJS.Signals) => void;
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
	const kill =
		options.kill ??
		((target: number, signal: NodeJS.Signals) => {
			process.kill(target, signal);
		});
	signalGroup(kill, pid, "SIGTERM");
	const timer = setTimeout(() => {
		try {
			signalGroup(kill, pid, "SIGKILL");
		} catch {
			// Nobody is left to tell: a failure here must not end the main process.
		}
	}, KILL_GRACE_MS);
	// The pending kill must not keep the app from quitting.
	timer.unref?.();
}

function signalGroup(
	kill: (pid: number, signal: NodeJS.Signals) => void,
	pid: number,
	signal: NodeJS.Signals,
): void {
	try {
		kill(-pid, signal);
	} catch (err) {
		// ESRCH: the whole group has already ended.
		if ((err as NodeJS.ErrnoException).code !== "ESRCH") throw err;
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
