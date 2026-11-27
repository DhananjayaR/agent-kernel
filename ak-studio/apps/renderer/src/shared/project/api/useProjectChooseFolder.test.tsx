// useProjectChooseFolder's test: the hook calls `project.chooseFolder` through the mock transport, which serves it
// as the app does (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	MOCK_PROJECT_ROOT,
} from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useProjectChooseFolder } from "./useProjectChooseFolder";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useProjectChooseFolder", () => {
	it("answers the mock's fixture folder from project.chooseFolder", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectChooseFolder(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(result.current.mutateAsync({})).resolves.toEqual({
				path: MOCK_PROJECT_ROOT,
			});
		});
	});
});
