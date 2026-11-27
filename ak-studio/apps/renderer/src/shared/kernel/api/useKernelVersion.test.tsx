// useKernelVersion's test: the hook calls `kernel.version` through the mock transport, which serves it as the app
// does: the fixture project is opened with `project.open` first, whose second step reads its version (the lock, then
// the mock's interpreter answer).
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	MOCK_PROJECT_ROOT,
} from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useKernelVersion } from "./useKernelVersion";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useKernelVersion", () => {
	it("reads kernel.version: the version shown, the version gated on, and the environment", async () => {
		const backend = createMockBackend();
		await backend.transport.request("project.open", {
			path: MOCK_PROJECT_ROOT,
		});
		await waitFor(() =>
			expect(backend.jobs.list()[0]?.state).toBe("succeeded"),
		);
		const { project } = await backend.transport.request("project.current", {});
		setTransport(backend.transport);
		const { result } = renderHook(() => useKernelVersion(project?.id ?? ""), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toMatchObject({
			version: {
				state: "resolved",
				version: "0.10.2",
				gateVersion: "0.10.2",
				source: "environment",
				installed: true,
			},
			pythonEnvironment: "ready",
			pythonVersion: "3.12.8",
			frameworks: ["openai", "langgraph", "adk"],
			extras: [
				"openai",
				"langgraph",
				"adk",
				"api",
				"slack",
				"whatsapp",
				"gmail",
				"redis",
				"langfuse",
			],
		});
		// The line's pieces, for CatalogProvider's upgradeCommand(since) (@ak-studio/kernel-catalog).
		expect(result.current.data?.dependency).toEqual({
			extras: [
				"openai",
				"langgraph",
				"adk",
				"api",
				"slack",
				"whatsapp",
				"gmail",
				"redis",
				"langfuse",
			],
		});
	});

	it("refuses kernel.version for a project that is not open", async () => {
		setTransport(createMockBackend().transport);
		const { result } = renderHook(() => useKernelVersion("support-triage"), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.error?.error.code).toBe("project.notOpen");
	});
});
