// useToolchainStatus's test: the hook calls `toolchain.status` through the mock transport, which serves it as the
// app does (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import { createMockBackend } from "../../bridge/mockTransport";
import { createQueryClient } from "../../query/client";
import { useToolchainStatus } from "./useToolchainStatus";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useToolchainStatus", () => {
	it("reads toolchain.status, which is empty before the first check", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useToolchainStatus(), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		// Nothing has been checked yet: no tools and no time.
		expect(result.current.data).toEqual({ tools: [] });
	});
});
