// The questions jobs need before the app quits or a project closes (P1b ruling 11, P2-plan ruling 7), as plain
// logic, and closeGate, the desktop's answer to "close this project while jobs run?" (the runtime's ClosePrompt,
// passed to createCore by registerServices). Both the quit rule (quit.ts) and closeGate ask through
// `askAboutJobs`: a started job that survives quit is asked about first, with Wait the default and a warned
// "anyway"; then jobs that may be cancelled, with cancelling the default. The native dialog behind `ask` comes from
// index.ts, so this is tested without Electron.
import type { Job } from "@ak-studio/contract";
import type { ClosePrompt, QuitPlan } from "@ak-studio/runtime";
import { dialogStrings } from "./strings";

/** A native message box, as plain data: index.ts hands it to Electron's dialog. Answers are button indexes. */
export interface PromptDialog {
	type: "question" | "warning";
	message: string;
	detail: string;
	buttons: string[];
	/** The button Enter picks. */
	defaultId: number;
	/** The button Esc, or closing the dialog, picks. Never the one that loses work. */
	cancelId: number;
}

/** Shows a dialog and answers the index of the button chosen. */
export type Ask = (dialog: PromptDialog) => Promise<number>;

/** The two job questions, as one caller words them (quitting, or closing a project). */
export interface JobDialogs {
	/** Started jobs that survive quit must finish: buttons [wait, go on anyway]. */
	finish(plan: QuitPlan): PromptDialog;
	/** Jobs to cancel: buttons [cancel them and go on, keep working]. */
	cancel(plan: QuitPlan): PromptDialog;
}

/** What the person has agreed to so far in one quit or close. */
export interface JobAnswers {
	cancelConfirmed: boolean;
	overrideConfirmed: boolean;
}

/**
 * Asks the next question `plan`'s jobs need, given what was already agreed: `asked` (agreed; ask again with a fresh
 * plan, since a job may have started meanwhile), `stay` (the person keeps working) or `done` (nothing left to ask).
 * Going on anyway past a job that must finish also agrees to cancel the rest.
 */
export async function askAboutJobs(
	plan: QuitPlan,
	answers: JobAnswers,
	ask: Ask,
	dialogs: JobDialogs,
): Promise<"asked" | "stay" | "done"> {
	if (plan.blocking.length > 0 && !answers.overrideConfirmed) {
		if ((await ask(dialogs.finish(plan))) !== 1) return "stay";
		answers.overrideConfirmed = true;
		answers.cancelConfirmed = true;
		return "asked";
	}
	if (plan.toCancel.length > 0 && !answers.cancelConfirmed) {
		if ((await ask(dialogs.cancel(plan))) !== 0) return "stay";
		answers.cancelConfirmed = true;
		return "asked";
	}
	return "done";
}

/** The question when closing a project would cancel jobs. */
export function closeCancelJobsDialog(plan: QuitPlan): PromptDialog {
	const s = dialogStrings.closeCancelJobs;
	return {
		type: "question",
		message: s.message(plan.toCancel.length),
		detail: s.detail(plan.toCancel.map((j) => j.title)),
		buttons: [s.confirm, s.keep],
		defaultId: 0,
		cancelId: 1,
	};
}

/** The question when a job of the project survives quit: Wait is the default and the Esc answer. */
export function closeFinishJobsDialog(plan: QuitPlan): PromptDialog {
	const s = dialogStrings.closeFinishJobs;
	return {
		type: "warning",
		message: s.message(plan.blocking.length),
		detail: s.detail(
			plan.blocking.map((j) => j.title),
			plan.toCancel.length,
		),
		buttons: [s.wait, s.closeAnyway],
		defaultId: 0,
		cancelId: 0,
	};
}

const closeDialogs: JobDialogs = {
	finish: closeFinishJobsDialog,
	cancel: closeCancelJobsDialog,
};

/**
 * The desktop's ClosePrompt: asks about `plan`'s jobs with native dialogs through `ask` and answers "close" once the
 * person has agreed to everything, "stay" otherwise. Nothing to ask about closes at once; a dialog that fails stays.
 */
export function closeGate(ask: Ask): ClosePrompt {
	return async (plan: { toCancel: Job[]; blocking: Job[] }) => {
		const answers: JobAnswers = {
			cancelConfirmed: false,
			overrideConfirmed: false,
		};
		try {
			for (;;) {
				const step = await askAboutJobs(plan, answers, ask, closeDialogs);
				if (step === "stay") return "stay";
				if (step === "done") return "close";
			}
		} catch {
			return "stay";
		}
	};
}
