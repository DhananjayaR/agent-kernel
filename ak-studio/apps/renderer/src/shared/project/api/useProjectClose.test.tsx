// useProjectClose's test: the hook calls `project.close` through the mock transport, which serves it as the app
// does (the feature's service behind a real registry, or its fixture for a desktop-only service). The mock opens the
// project with the real `project.open` first (its `project` option), since only the window's project closes.
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import { defaultMockLauncherScript } from "../../bridge/mockToolchain";
import {
	createMockBackend,
	type MockBackend,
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

/** The id of the project the mock opened at start (`project.close` closes only the window's project). */
async function currentProjectId(backend: MockBackend): Promise<string> {
	const { project } = (await backend.transport.request(
		"project.current",
		{},
	)) as { project?: { id: string } };
	if (project === undefined) throw new Error("the mock opened no project");
	return project.id;
}

describe("useProjectClose", () => {
	it("writes with project.close", async () => {
		const backend = createMockBackend({ project: "support-triage" });
		setTransport(backend.transport);
		const projectId = await currentProjectId(backend);
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(result.current.mutateAsync({ projectId })).resolves.toEqual({
				outcome: "closed",
			});
		});
		expect(backend.scopes.get(projectId)).toBeUndefined();
	});

	it("answers stayed when the person keeps a project whose jobs run (the close's answer, as main gives it)", async () => {
		// Every job the mock's contract can run on a project (a re-read of its version) stops without asking
		// (Task 16 fix round 1), so the person's "stay" is scripted as the operation's answer.
		const backend = createMockBackend({
			handlers: { "project.close": () => ({ outcome: "stayed" }) },
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(
				result.current.mutateAsync({ projectId: "support-triage" }),
			).resolves.toEqual({ outcome: "stayed" });
		});
	});

	it("closes without asking while only a re-read of the version runs, and cancels it", async () => {
		// Once the project is open, every process hangs, so the job below is still running when the close comes.
		let hang = false;
		const backend = createMockBackend({
			project: "support-triage",
			closeAnswer: "stay",
			launcherScript: (request) =>
				hang ? { hang: true } : defaultMockLauncherScript(request),
		});
		setTransport(backend.transport);
		const projectId = await currentProjectId(backend);
		hang = true;
		const calls = backend.launcher.calls.length;
		const { jobId } = (await backend.transport.request("kernel.resolve", {
			projectId,
		})) as { jobId: string };
		await waitFor(() => expect(backend.launcher.calls).toHaveLength(calls + 1));
		const { result } = renderHook(() => useProjectClose(), {
			wrapper: withQueries(),
		});
		await act(async () => {
			await expect(result.current.mutateAsync({ projectId })).resolves.toEqual({
				outcome: "closed",
			});
		});
		expect(backend.closePrompt.asked).toEqual([]);
		expect(backend.scopes.get(projectId)).toBeUndefined();
		expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
			"cancelled",
		);
	});
});
