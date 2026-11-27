// useProjectClose's test: the hook calls `project.close` through the mock transport, which serves it as the app
// does (the feature's service behind a real registry, or its fixture for a desktop-only service). The project is
// opened in the mock first.
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	MOCK_PROJECT_ROOT,
} from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useProjectClose } from "./useProjectClose";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useProjectClose", () => {
	it("writes with project.close", async () => {
		const backend = createMockBackend();
		backend.scopes.open("support-triage", {
			root: MOCK_PROJECT_ROOT,
			fs: backend.projectFs(MOCK_PROJECT_ROOT),
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ projectId: "support-triage" }),
			).resolves.toEqual({ outcome: "closed" });
		});
		expect(backend.scopes.get("support-triage")).toBeUndefined();
	});

	it("answers stayed when the person keeps a project whose jobs run (the close's answer, as main gives it)", async () => {
		// Every job the mock's contract can run on a project (a re-read of its version) stops without asking
		// (Task 16 fix round 1), so the person's "stay" is scripted as the operation's answer.
		const backend = createMockBackend({
			handlers: { "project.close": () => ({ outcome: "stayed" }) },
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ projectId: "support-triage" }),
			).resolves.toEqual({ outcome: "stayed" });
		});
	});

	it("closes without asking while only a re-read of the version runs, and cancels it", async () => {
		// Every process hangs, so the job below is still running when the close comes.
		const backend = createMockBackend({
			closeAnswer: "stay",
			launcherScript: () => ({ hang: true }),
		});
		backend.scopes.open("support-triage", {
			root: MOCK_PROJECT_ROOT,
			fs: backend.projectFs(MOCK_PROJECT_ROOT),
		});
		setTransport(backend.transport);
		const { jobId } = (await backend.transport.request("kernel.resolve", {
			projectId: "support-triage",
		})) as { jobId: string };
		await waitFor(() => expect(backend.launcher.calls).toHaveLength(1));
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ projectId: "support-triage" }),
			).resolves.toEqual({ outcome: "closed" });
		});
		expect(backend.closePrompt.asked).toEqual([]);
		expect(backend.scopes.get("support-triage")).toBeUndefined();
		expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
			"cancelled",
		);
	});
});
