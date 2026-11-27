// LineAssembler: sits inside CommandRunner between a process's output and StreamHub (P2 ruling 8). A process
// writes chunks that need not end at a line break, and StreamHub treats every write as whole lines, so the
// assembler buffers each channel up to its last line break and passes on only whole lines. A line split over two
// chunks, and a secret split with it, therefore reaches the hub (and its masker) whole. A buffer that reaches
// MAX_LINE_LENGTH without a break is flushed anyway, and `flush` passes on what is left when the process ends.
import type { LaunchOutputChannel } from "../ports/processLauncher";

/** The longest partial line held before it is flushed without a break: 64 KB (in UTF-16 code units). */
export const MAX_LINE_LENGTH = 64 * 1024;

export class LineAssembler {
	readonly #write: (channel: LaunchOutputChannel, text: string) => void;
	readonly #max: number;
	readonly #pending: Record<LaunchOutputChannel, string> = {
		stdout: "",
		stderr: "",
	};

	/** `write` receives whole lines: one call per chunk's worth, each ending at a line break (except a flush). */
	constructor(
		write: (channel: LaunchOutputChannel, text: string) => void,
		maxLineLength = MAX_LINE_LENGTH,
	) {
		this.#write = write;
		this.#max = maxLineLength;
	}

	/**
	 * Adds a chunk. Everything up to and including its channel's last \n is written in one call (so blank lines
	 * survive, and a \r\n split over two chunks is not cut in two); the rest waits, flushed in pieces of
	 * MAX_LINE_LENGTH if it grows that long.
	 */
	push(channel: LaunchOutputChannel, text: string): void {
		if (text.length === 0) return;
		let buffer = this.#pending[channel] + text;
		const lastBreak = buffer.lastIndexOf("\n");
		if (lastBreak !== -1) {
			this.#write(channel, buffer.slice(0, lastBreak + 1));
			buffer = buffer.slice(lastBreak + 1);
		}
		while (buffer.length >= this.#max) {
			this.#write(channel, buffer.slice(0, this.#max));
			buffer = buffer.slice(this.#max);
		}
		this.#pending[channel] = buffer;
	}

	/** Writes each channel's last line, the one with no break after it (the process has ended). */
	flush(): void {
		for (const channel of ["stdout", "stderr"] as const) {
			const rest = this.#pending[channel];
			this.#pending[channel] = "";
			if (rest.length > 0) this.#write(channel, rest);
		}
	}
}
