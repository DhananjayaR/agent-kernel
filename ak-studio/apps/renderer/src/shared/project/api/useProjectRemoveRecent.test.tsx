// useProjectRemoveRecent's test: the hook calls `project.removeRecent` through the mock transport, which serves it
// as the app does (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import { createMockBackend } from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useProjectRemoveRecent } from "./useProjectRemoveRecent";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useProjectRemoveRecent", () => {
	it("removes a folder from the recent list with project.removeRecent", async () => {
		const backend = createMockBackend({
			recentProjects: [
				{
					root: "/projects/old",
					name: "old",
					lastOpenedAt: 1,
					frameworks: [],
				},
			],
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectRemoveRecent(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ root: "/projects/old" }),
			).resolves.toEqual({});
		});
		expect(await backend.transport.request("project.recent", {})).toEqual({
			projects: [],
		});
	});
});
