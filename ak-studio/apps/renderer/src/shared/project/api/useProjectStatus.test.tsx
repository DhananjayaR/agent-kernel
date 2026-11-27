// useProjectStatus's test: the hook calls `project.status` through the mock transport, which serves it as the app
// does (the feature's service behind a real registry, or its fixture for a desktop-only service). The project is
// opened in the mock first.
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
import { useProjectStatus } from "./useProjectStatus";

afterEach(() => {
	setTransport(undefined);
});

function withQueries() {
	const client = createQueryClient();
	return ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
}

describe("useProjectStatus", () => {
	it("reads project.status", async () => {
		const backend = createMockBackend();
		backend.scopes.open("support-triage", {
			root: MOCK_PROJECT_ROOT,
			fs: backend.projectFs(MOCK_PROJECT_ROOT),
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectStatus("support-triage"), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		// No git in the mock's toolchain answer yet, so no branch; nothing changed on disk, so in sync.
		expect(result.current.data).toEqual({
			root: MOCK_PROJECT_ROOT,
			displayRoot: MOCK_PROJECT_ROOT,
			fileSync: "inSync",
		});
	});

	it("refuses project.status for a project that is not open", async () => {
		setTransport(createMockBackend().transport);
		const { result } = renderHook(() => useProjectStatus("support-triage"), {
			wrapper: withQueries(),
		});
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.error?.error.code).toBe("project.notOpen");
	});
});
