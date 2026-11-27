// useProjectOpen's test: the hook calls `project.open` through the mock transport, which serves it as the app does
// (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	MOCK_PROJECT_ROOT,
} from "../../bridge/mockTransport";
import { useProjectOpen } from "./useProjectOpen";

afterEach(() => {
	setTransport(undefined);
});

describe("useProjectOpen", () => {
	it("opens the mock's fixture project with one project.open job", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectOpen());
		const jobId = await result.current.start({ path: MOCK_PROJECT_ROOT });
		await waitFor(() =>
			expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		expect(
			backend.jobs.list().find((job) => job.id === jobId)?.result,
		).toMatchObject({
			outcome: "opened",
			project: {
				root: MOCK_PROJECT_ROOT,
				name: "support-triage",
				signal: "dependency",
			},
		});
		expect(await backend.transport.request("project.recent", {})).toMatchObject(
			{ projects: [{ root: MOCK_PROJECT_ROOT, missing: false }] },
		);
	});

	it("answers notAProject for any other folder, which the mock holds empty", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectOpen());
		const jobId = await result.current.start({ path: "/projects/nothing" });
		await waitFor(() =>
			expect(
				backend.jobs.list().find((job) => job.id === jobId)?.result,
			).toEqual({ outcome: "notAProject", kind: "empty" }),
		);
	});
});
