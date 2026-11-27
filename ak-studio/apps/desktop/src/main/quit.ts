// The quit rule (P1b ruling 11; architecture.md, Jobs) and the unload prompt, as plain logic: index.ts wires the
// gate to Electron's `before-quit` and to closing the last window, and `confirmUnload` to `will-prevent-unload`,
// with native dialogs behind the injected `ask`. No Electron import, so both are tested without it.
//
// The rule: with nothing running and nothing unsaved, quit at once. Unsaved work the renderer reported
// (`app.setUnsaved`): ask first, before anything is cancelled. Jobs that can be cancelled (and every queued job):
// ask, then cancel them. A started job that survives quit (`terraform apply`): ask with Wait as the default and a warned
// Quit anyway. A job past its point of no return (`ctx.commit()`) is not asked about and not cancelled: quitting
// waits for it. Sessions alone are stopped without asking. Cancelling and stopping get 5 seconds in all
// (QUIT_WAIT_MS, the runtime's, shared with closing a project); the app then quits whatever is left (logged), and a
// job left behind shows as interrupted on the next launch. A quit the gate allowed that has not happened 5 seconds
// later is withdrawn, so a later quit is asked afresh. The job questions are asked through closeGate.ts's
// askAboutJobs, which closing a project shares.
import type { Job, Session } from "@ak-studio/contract";
import { type Log, QUIT_WAIT_MS, type QuitPlan } from "@ak-studio/runtime";
import {
	type Ask,
	askAboutJobs,
	type JobAnswers,
	type PromptDialog,
} from "./closeGate";
import { dialogStrings } from "./strings";

/** How long quitting waits, in all, for jobs to cancel and sessions to stop (the runtime's, shared with closing). */
export { QUIT_WAIT_MS } from "@ak-studio/runtime";
export type { PromptDialog } from "./closeGate";

/** Starts a timer; the answer cancels it. */
export type SetTimer = (fn: () => void, ms: number) => () => void;

export interface QuitGateOptions {
	jobs: {
		quitPlan(): QuitPlan;
		cancelAll(jobs: readonly Pick<Job, "id">[]): Promise<void>;
	};
	sessions: { list(): Session[]; stopAll(): Promise<void> };
	/** What the renderer last reported as unsaved (`app.setUnsaved`), as labels. */
	unsaved(): readonly string[];
	/** Shows a dialog and answers the index of the button chosen. */
	ask: Ask;
	/** Quits for real (Electron's `app.quit()`), once the gate allows it; that quit passes `request()`. */
	quit(): void;
	log: Log;
	/** Defaults to setTimeout; tests use fake timers. */
	setTimer?: SetTimer;
}

const defaultSetTimer: SetTimer = (fn, ms) => {
	const timer = setTimeout(fn, ms);
	return () => clearTimeout(timer);
};

const liveSessions = (sessions: readonly Session[]) =>
	sessions.filter((s) => s.state !== "stopped" && s.state !== "failed");

/**
 * Every unfinished job in the plan: to cancel, blocking, finishing (committed: waited for, never cancelled) and those
 * cancelled without a question (a read-only detection: askAboutJobs asks only about toCancel and blocking).
 */
const allJobs = (plan: QuitPlan): Job[] => [
	...plan.toCancel,
	...plan.blocking,
	...(plan.finishing ?? []),
	...(plan.cancelSilently ?? []),
];

export function quitUnsavedDialog(items: readonly string[]): PromptDialog {
	const s = dialogStrings.quitUnsaved;
	return {
		type: "warning",
		message: s.message,
		detail: s.detail(items),
		buttons: [s.quit, s.stay],
		defaultId: 1,
		cancelId: 1,
	};
}

export function cancelJobsDialog(plan: QuitPlan): PromptDialog {
	const s = dialogStrings.cancelJobs;
	return {
		type: "question",
		message: s.message(plan.toCancel.length),
		detail: s.detail(plan.toCancel.map((j) => j.title)),
		buttons: [s.confirm, s.keep],
		defaultId: 0,
		cancelId: 1,
	};
}

export function finishJobsDialog(plan: QuitPlan): PromptDialog {
	const s = dialogStrings.finishJobs;
	return {
		type: "warning",
		message: s.message(plan.blocking.length),
		detail: s.detail(
			plan.blocking.map((j) => j.title),
			plan.toCancel.length,
		),
		buttons: [s.wait, s.quitAnyway],
		defaultId: 0,
		cancelId: 0,
	};
}

const quitDialogs = { finish: finishJobsDialog, cancel: cancelJobsDialog };

/**
 * Decides whether the app may quit. `request()` is called for every quit attempt (`before-quit`, and closing the
 * last window on Linux and Windows): it answers true when the quit may go on now; false means the caller stops
 * it, and the gate asks, cancels and stops in the background, then calls `quit()` itself. A second attempt while
 * it is doing that does nothing more.
 */
export class QuitGate {
	readonly #jobs: QuitGateOptions["jobs"];
	readonly #sessions: QuitGateOptions["sessions"];
	readonly #unsaved: () => readonly string[];
	readonly #ask: QuitGateOptions["ask"];
	readonly #quit: () => void;
	readonly #log: Log;
	readonly #setTimer: SetTimer;
	#state: "idle" | "busy" | "allowed" = "idle";
	/** Set while allowed: the person chose "Quit without saving" in this quit. */
	#unsavedConfirmed = false;
	/** Withdraws an allowance that was not used in time. */
	#cancelAllowance: () => void = () => {};

	constructor(options: QuitGateOptions) {
		this.#jobs = options.jobs;
		this.#sessions = options.sessions;
		this.#unsaved = options.unsaved;
		this.#ask = options.ask;
		this.#quit = options.quit;
		this.#log = options.log;
		this.#setTimer = options.setTimer ?? defaultSetTimer;
	}

	/** Whether a quit has been allowed (and not aborted or withdrawn since). */
	get allowed(): boolean {
		return this.#state === "allowed";
	}

	/**
	 * Whether this allowed quit was confirmed as "Quit without saving": the window's `beforeunload` that follows
	 * then passes without asking again (index.ts, `will-prevent-unload`).
	 */
	get unsavedConfirmed(): boolean {
		return this.#state === "allowed" && this.#unsavedConfirmed;
	}

	/** A quit attempt: true lets it go on now; false means stop it (the gate quits later if it may). */
	request(): boolean {
		if (this.#state === "allowed") return true;
		if (this.#state === "busy") return false;
		const plan = this.#jobs.quitPlan();
		if (
			allJobs(plan).length === 0 &&
			liveSessions(this.#sessions.list()).length === 0 &&
			this.#unsaved().length === 0
		) {
			this.#allow(false);
			return true;
		}
		this.#state = "busy";
		void this.#decide();
		return false;
	}

	/** A quit the gate allowed did not happen (a window chose to stay open): the next quit is decided afresh. */
	aborted(): void {
		if (this.#state === "allowed") this.#withdraw();
	}

	/**
	 * Allows the quit. If the app is still running QUIT_WAIT_MS later (a window's unload stalled, or the quit was
	 * stopped some other way), the allowance is withdrawn, so a later quit is decided afresh.
	 */
	#allow(unsavedConfirmed: boolean): void {
		this.#cancelAllowance();
		this.#state = "allowed";
		this.#unsavedConfirmed = unsavedConfirmed;
		this.#cancelAllowance = this.#setTimer(() => {
			if (this.#state === "allowed") this.#withdraw();
		}, QUIT_WAIT_MS);
	}

	#withdraw(): void {
		this.#cancelAllowance();
		this.#cancelAllowance = () => {};
		this.#state = "idle";
		this.#unsavedConfirmed = false;
	}

	async #decide(): Promise<void> {
		try {
			// Asked afresh after each answer: a job can start, or a queued one turn into one that must finish, or
			// something new become unsaved, while a dialog is open, and it must not be lost without its own question.
			// Unsaved work is asked about first, before anything is cancelled.
			const answers: JobAnswers = {
				cancelConfirmed: false,
				overrideConfirmed: false,
			};
			const unsavedConfirmed = new Set<string>();
			for (;;) {
				const unsaved = this.#unsaved();
				if (unsaved.some((item) => !unsavedConfirmed.has(item))) {
					const choice = await this.#ask(quitUnsavedDialog(unsaved));
					if (choice !== 0) return this.#stayOpen();
					for (const item of unsaved) unsavedConfirmed.add(item);
					continue;
				}
				const step = await askAboutJobs(
					this.#jobs.quitPlan(),
					answers,
					this.#ask,
					quitDialogs,
				);
				if (step === "stay") return this.#stayOpen();
				if (step === "done") break;
			}
			await this.#shutDown();
			this.#allow(unsavedConfirmed.size > 0);
		} catch (err) {
			this.#log(
				`the quit dialog failed, so the app stays open: ${describe(err)}`,
			);
			return this.#stayOpen();
		}
		this.#quit();
	}

	#stayOpen(): void {
		this.#state = "idle";
	}

	/** Cancels every job and stops every session, waiting QUIT_WAIT_MS at most; logs what was left. */
	async #shutDown(): Promise<void> {
		const plan = this.#jobs.quitPlan();
		// Only unsaved work was asked about: nothing to wait for.
		if (
			allJobs(plan).length === 0 &&
			liveSessions(this.#sessions.list()).length === 0
		)
			return;
		// Each failure is logged as it happens; one failing does not cut the other's wait short.
		const settled = (what: string, run: () => Promise<void>) =>
			new Promise<void>((resolve) => resolve(run())).catch((err: unknown) => {
				this.#log(`${what} on quit failed: ${describe(err)}`);
			});
		const work = Promise.all([
			// A finishing (committed) job is only waited for: cancelAll does not cancel it.
			settled("cancelling jobs", () => this.#jobs.cancelAll(allJobs(plan))),
			settled("stopping sessions", () => this.#sessions.stopAll()),
		]).then(() => true);
		let cancelTimer = () => {};
		const timeout = new Promise<false>((resolve) => {
			cancelTimer = this.#setTimer(() => resolve(false), QUIT_WAIT_MS);
		});
		const finished = await Promise.race([work, timeout]);
		cancelTimer();
		if (!finished) {
			const jobs = allJobs(this.#jobs.quitPlan()).map((j) => j.title);
			const sessions = liveSessions(this.#sessions.list()).map((s) => s.kind);
			this.#log(
				`quitting before everything stopped (after ${QUIT_WAIT_MS / 1000} s): jobs [${jobs.join(", ")}], sessions [${sessions.join(", ")}]`,
			);
		}
	}
}

/**
 * The renderer's `beforeunload` asked to stay (unsaved changes; Electron's `will-prevent-unload`): asks whether to
 * leave anyway. Synchronous, because Electron allows the unload only from inside the event. True means leave.
 */
export function confirmUnload(ask: (dialog: PromptDialog) => number): boolean {
	const s = dialogStrings.unsaved;
	return (
		ask({
			type: "warning",
			message: s.message,
			detail: s.detail,
			buttons: [s.leave, s.stay],
			defaultId: 1,
			cancelId: 1,
		}) === 0
	);
}

function describe(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}
