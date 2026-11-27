// closeGate's tests (P2 Task 10): the desktop's answer to "close this project while jobs run?", on the prompt logic
// the quit rule shares (askAboutJobs). Nothing running closes without asking; jobs that may be cancelled are asked
// about with "Cancel jobs and close" the default; a job that survives quit blocks with "Wait" the default and a
// warned "Close anyway". A dialog that fails keeps the project open. No Electron: `ask` is a plain function.
import type { Job } from "@ak-studio/contract";
import { describe, expect, it, vi } from "vitest";
import { closeGate } from "./closeGate";
import type { PromptDialog } from "./quit";
import { dialogStrings } from "./strings";

const job = (id: string, title: string, extra: Partial<Job> = {}): Job => ({
	id,
	kind: "t.demo",
	title,
	state: "running",
	commandIds: [],
	cancellable: true,
	survivesQuit: false,
	seq: 1,
	...extra,
});

/** An `ask` that picks the button labelled with each of `labels` in turn, and records each dialog. */
function answering(...labels: string[]) {
	const asked: PromptDialog[] = [];
	const ask = vi.fn(async (dialog: PromptDialog) => {
		asked.push(dialog);
		const label = labels[asked.length - 1] as string;
		const index = dialog.buttons.indexOf(label);
		expect(index, `no "${label}" button`).not.toBe(-1);
		return index;
	});
	return { ask, asked };
}

describe("closeGate", () => {
	it("closes without asking when nothing needs asking about", async () => {
		const { ask } = answering();
		expect(await closeGate(ask)({ toCancel: [], blocking: [] })).toBe("close");
		expect(ask).not.toHaveBeenCalled();
	});

	it("asks before cancelling jobs, with Cancel jobs and close the default and Keep working on Esc", async () => {
		const s = dialogStrings.closeCancelJobs;
		const { ask, asked } = answering(s.confirm);
		const plan = { toCancel: [job("a", "Find the OAK version")], blocking: [] };
		expect(await closeGate(ask)(plan)).toBe("close");
		expect(asked).toEqual([
			{
				type: "question",
				message: s.message(1),
				detail: s.detail(["Find the OAK version"]),
				buttons: [s.confirm, s.keep],
				defaultId: 0,
				cancelId: 1,
			},
		]);
		expect(s.message(1)).toBe("Close the project and cancel 1 job?");
	});

	it("stays when the person keeps working", async () => {
		const s = dialogStrings.closeCancelJobs;
		const { ask } = answering(s.keep);
		const plan = { toCancel: [job("a", "Some work")], blocking: [] };
		expect(await closeGate(ask)(plan)).toBe("stay");
	});

	it("names a job that survives quit as blocking, with Wait the default; Wait stays", async () => {
		const s = dialogStrings.closeFinishJobs;
		const { ask, asked } = answering(s.wait);
		const plan = {
			toCancel: [job("a", "Some work")],
			blocking: [job("b", "Apply changes", { survivesQuit: true })],
		};
		expect(await closeGate(ask)(plan)).toBe("stay");
		expect(asked).toEqual([
			{
				type: "warning",
				message: s.message(1),
				detail: s.detail(["Apply changes"], 1),
				buttons: [s.wait, s.closeAnyway],
				defaultId: 0,
				cancelId: 0,
			},
		]);
	});

	it("Close anyway closes, without asking again about the other jobs", async () => {
		const s = dialogStrings.closeFinishJobs;
		const { ask } = answering(s.closeAnyway);
		const plan = {
			toCancel: [job("a", "Some work")],
			blocking: [job("b", "Apply changes", { survivesQuit: true })],
		};
		expect(await closeGate(ask)(plan)).toBe("close");
		expect(ask).toHaveBeenCalledOnce();
	});

	it("stays when the dialog fails", async () => {
		const ask = vi.fn(async () => {
			throw new Error("no window");
		});
		const plan = { toCancel: [job("a", "Some work")], blocking: [] };
		expect(await closeGate(ask)(plan)).toBe("stay");
	});
});
