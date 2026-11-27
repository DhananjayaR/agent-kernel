// useKernelResolve's test: the hook calls `kernel.resolve` through the mock transport, which serves it as the app
// does (the feature's service behind a real registry, or its fixture for a desktop-only service). The project is
// opened in the mock first.
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	MOCK_PROJECT_ROOT,
} from "../../bridge/mockTransport";
import { useKernelResolve } from "./useKernelResolve";

afterEach(() => {
	setTransport(undefined);
});

describe("useKernelResolve", () => {
	it("starts one kernel.resolve job, which runs to its result", async () => {
		const backend = createMockBackend();
		backend.scopes.open("support-triage", {
			root: MOCK_PROJECT_ROOT,
			fs: backend.projectFs(MOCK_PROJECT_ROOT),
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useKernelResolve());
		const jobId = await result.current.start({ projectId: "support-triage" });
		await waitFor(() =>
			expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		// The mock's interpreter for the fixture project answers an installed 0.10.2.
		expect(
			backend.jobs.list().find((job) => job.id === jobId)?.result,
		).toMatchObject({
			version: { state: "resolved", source: "environment", version: "0.10.2" },
		});
	});
});
