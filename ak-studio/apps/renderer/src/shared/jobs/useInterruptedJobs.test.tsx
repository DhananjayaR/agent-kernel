// useInterruptedJobs's test (P2 Task 10): through the mock transport, the hook keeps the records of the given kinds
// that belong to the open project (`project.current`) or to no project, and hides another project's.
import type { InterruptedJob } from "@ak-studio/contract";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../bridge/client";
import { createMockBackend } from "../bridge/mockTransport";
import { createQueryClient } from "../query/client";
import { useInterruptedJobs } from "./interrupted";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

const record = (jobId: string, projectId?: string): InterruptedJob => ({
	jobId,
	kind: "about.demoJob",
	title: "Demo job",
	...(projectId === undefined ? {} : { projectId }),
	startedAt: 1,
	commandIds: [],
});

describe("useInterruptedJobs", () => {
	it("shows the open project's records and those of no project, not another project's", async () => {
		const backend = createMockBackend({
			handlers: {
				"jobs.interrupted": () => ({
					records: [
						record("mine", "aaaaaaaaaaaaaaaa"),
						record("other", "bbbbbbbbbbbbbbbb"),
						record("none"),
					],
				}),
				"project.current": () => ({
					project: {
						id: "aaaaaaaaaaaaaaaa",
						root: "/projects/a",
						name: "a",
						signal: "dependency",
					},
				}),
			},
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useInterruptedJobs(["about.demoJob"]), {
			wrapper: withQueries(),
		});
		await waitFor(() =>
			expect(result.current.records.map((r) => r.jobId)).toEqual([
				"mine",
				"none",
			]),
		);
	});

	it("shows only the records of no project when no project is open", async () => {
		const backend = createMockBackend({
			handlers: {
				"jobs.interrupted": () => ({
					records: [record("other", "bbbbbbbbbbbbbbbb"), record("none")],
				}),
			},
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useInterruptedJobs(["about.demoJob"]), {
			wrapper: withQueries(),
		});
		await waitFor(() =>
			expect(result.current.records.map((r) => r.jobId)).toEqual(["none"]),
		);
	});
});
