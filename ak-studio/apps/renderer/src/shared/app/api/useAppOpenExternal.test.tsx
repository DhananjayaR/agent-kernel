// useAppOpenExternal's test: the hook calls `app.openExternal` through the mock transport, whose fixture records the
// address and opens nothing (the desktop's LinkService checks the host list; its own tests prove the refusals).
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import { createMockBackend } from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useAppOpenExternal } from "./useAppOpenExternal";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useAppOpenExternal", () => {
	it("asks app.openExternal to open the address, which the mock records", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useAppOpenExternal(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ url: "https://kernel.yaala.ai/docs" }),
			).resolves.toEqual({});
		});
		expect(backend.openedLinks).toEqual(["https://kernel.yaala.ai/docs"]);
	});
});
