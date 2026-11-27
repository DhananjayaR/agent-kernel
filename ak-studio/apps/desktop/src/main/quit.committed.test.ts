// The quit rule with a real JobService (P2 Task 10): a job past its point of no return (`ctx.commit()`, project.open's
// switch) is neither asked about nor cancelled when the app quits; the quit waits for it (within QUIT_WAIT_MS), then
// goes on. quit.test.ts holds the rule's own tests, on a fake JobService, unchanged.
import { type JobKindMap, job } from "@ak-studio/contract";
import {
	EventBus,
	InMemoryJobRecordStore,
	type JobContext,
	JobService,
	type Log,
	ProjectScopes,
	SecretMasker,
	StreamHub,
} from "@ak-studio/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { type PromptDialog, QuitGate } from "./quit";

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

const flush = () => vi.advanceTimersByTimeAsync(0);

describe("QuitGate: a job past its point of no return (P2 Task 10)", () => {
	it("waits for a committed job without asking and never aborts it, then quits", async () => {
		const kinds = {
			"t.switch": job({
				name: "t.switch",
				input: z.strictObject({}),
				result: z.object({}),
				title: "Open a project",
				cancellable: true,
				survivesQuit: false,
			}),
		};
		const masker = new SecretMasker();
		const events = new EventBus({ masker });
		const streams = new StreamHub({ masker });
		const jobs = new JobService({
			events,
			streams,
			scopes: new ProjectScopes({ masker }),
			records: new InMemoryJobRecordStore(),
			masker,
			jobKinds: kinds as unknown as JobKindMap,
		}) as unknown as JobService;
		let finish: () => void = () => {};
		let signal: AbortSignal | undefined;
		jobs.define(
			"t.switch" as never,
			((_input: unknown, ctx: JobContext) => {
				ctx.commit();
				signal = ctx.signal;
				return new Promise((resolve) => {
					finish = () => resolve({});
				});
			}) as never,
		);
		(
			jobs.handler("t.switch" as never) as unknown as (input: object) => unknown
		)({});
		await flush();
		expect(signal).toBeDefined();
		const ask = vi.fn(async (_dialog: PromptDialog) => 0);
		const quit = vi.fn();
		const gate = new QuitGate({
			jobs,
			sessions: { list: () => [], stopAll: async () => {} },
			unsaved: () => [],
			ask,
			quit,
			log: vi.fn<Log>(),
		});
		expect(gate.request()).toBe(false);
		await flush();
		expect(ask).not.toHaveBeenCalled();
		expect(signal?.aborted).toBe(false);
		expect(quit).not.toHaveBeenCalled();
		finish();
		await flush();
		await flush();
		expect(quit).toHaveBeenCalledOnce();
		expect(signal?.aborted).toBe(false);
	});
});
