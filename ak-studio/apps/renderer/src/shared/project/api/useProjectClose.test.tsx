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

	it("answers stayed when the person keeps a project whose jobs run (the mock's scripted answer)", async () => {
		// Every process hangs, so the job below is still running when the close asks.
		const backend = createMockBackend({
			closeAnswer: "stay",
			launcherScript: () => ({ hang: true }),
		});
		backend.scopes.open("support-triage", {
			root: MOCK_PROJECT_ROOT,
			fs: backend.projectFs(MOCK_PROJECT_ROOT),
		});
		setTransport(backend.transport);
		// A job of the project, still running: kernel.resolve waits on the project's interpreter.
		await backend.transport.request("kernel.resolve", {
			projectId: "support-triage",
		});
		await waitFor(() => expect(backend.launcher.calls).toHaveLength(1));
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ projectId: "support-triage" }),
			).resolves.toEqual({ outcome: "stayed" });
		});
		expect(backend.closePrompt.asked).toHaveLength(1);
		expect(backend.scopes.get("support-triage")).toBeDefined();
	});
});
