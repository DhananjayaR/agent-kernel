// useProjectRecent's test: the hook calls `project.recent` through the mock transport, which serves it as the app
// does (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import { createMockBackend } from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useProjectRecent } from "./useProjectRecent";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useProjectRecent", () => {
	it("reads project.recent: empty by default", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectRecent(), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual({ projects: [] });
	});

	it("reads the entries a test seeds the mock with, each checked for its folder", async () => {
		const backend = createMockBackend({
			recentProjects: [
				{
					root: "/projects/gone",
					name: "gone",
					lastOpenedAt: 2,
					frameworks: [],
				},
				{
					root: "/projects/support-triage",
					name: "support-triage",
					lastOpenedAt: 1,
					version: "0.10.2",
					frameworks: ["openai"],
				},
			],
		});
		backend.projectFs("/projects/gone").setMissing();
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectRecent(), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(result.current.data).toEqual({
			projects: [
				{
					root: "/projects/gone",
					name: "gone",
					lastOpenedAt: 2,
					frameworks: [],
					missing: true,
				},
				{
					root: "/projects/support-triage",
					name: "support-triage",
					lastOpenedAt: 1,
					version: "0.10.2",
					frameworks: ["openai"],
					missing: false,
				},
			],
		});
	});
});
