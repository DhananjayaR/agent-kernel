// The ProcessLauncher port: the only thing that starts a process (P2-plan ruling 5). It starts one, passes its
// output on as it arrives and answers how it ended; nothing more. Recording, line assembly, masking and the stream
// belong to the runtime's CommandRunner (commands/CommandRunner.ts), built over this port, so the mock gets them
// too. The desktop implements it on Node from P2 Task 5 (NodeProcessLauncher); tests and the browser's mock use
// FakeProcessLauncher.
import type { StreamChannel } from "@ak-studio/contract";

/** The channels a process writes to. */
export type LaunchOutputChannel = Exclude<StreamChannel, "info">;

export interface LaunchRequest {
	executable: string;
	args: readonly string[];
	/** The working directory: the project folder, a folder inside it, or the home folder with no project open. */
	cwd: string;
	/** Extra environment variables for this run only. */
	env?: Readonly<Record<string, string>>;
	/** Aborting it stops the process; the launch then answers a null exit code. */
	signal: AbortSignal;
	/** Receives the process's output as it arrives, in chunks that need not end at a line break. */
	onOutput?: (channel: LaunchOutputChannel, text: string) => void;
}

export interface LaunchResult {
	/** Null when the process ended by a signal (for example, after an abort) or never started. */
	exitCode: number | null;
	durationMs: number;
	/** The executable was not found: nothing ran. */
	notFound?: boolean;
	/** The file that ran, as the launcher resolved it (a bare name found on the PATH); absent when none ran. */
	executablePath?: string;
}

export interface ProcessLauncher {
	launch(request: LaunchRequest): Promise<LaunchResult>;
}
