// useToolchainDetect's test: the hook calls `toolchain.detect` through the mock transport, which serves it as the
// app does (the feature's service behind a real registry, or its fixture for a desktop-only service).
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { setTransport } from "../../bridge/client";
import {
	createMockBackend,
	defaultMockLauncherScript,
} from "../../bridge/mockTransport";
import { useToolchainDetect } from "./useToolchainDetect";

afterEach(() => {
	setTransport(undefined);
});

describe("useToolchainDetect", () => {
	it("starts one toolchain.detect job, which runs to its result", async () => {
		const backend = createMockBackend();
		setTransport(backend.transport);
		const { result } = renderHook(() => useToolchainDetect());
		const jobId = await result.current.start({});
		await waitFor(() =>
			expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		// The mock's default script answers every tool found, Python 3.12 among them.
		const found = backend.jobs.list().find((job) => job.id === jobId)
			?.result as { tools: { id: string; state: string; version?: string }[] };
		expect(found.tools).toHaveLength(9);
		expect(found.tools.every((tool) => tool.state === "found")).toBe(true);
		expect(found.tools.find((tool) => tool.id === "python")?.version).toBe(
			"3.12.8",
		);
		// Each found tool shows the file the mock's launcher resolved.
		expect(found.tools.find((tool) => tool.id === "git")).toMatchObject({
			path: "/usr/bin/git",
		});
	});

	it("shows a missing tool when the launcher script is replaced", async () => {
		const backend = createMockBackend({
			launcherScript: (request) =>
				request.executable === "uv"
					? { notFound: true }
					: defaultMockLauncherScript(request),
		});
		setTransport(backend.transport);
		const { result } = renderHook(() => useToolchainDetect());
		const jobId = await result.current.start({});
		await waitFor(() =>
			expect(backend.jobs.list().find((job) => job.id === jobId)?.state).toBe(
				"succeeded",
			),
		);
		const job = backend.jobs.list().find((j) => j.id === jobId);
		const tools =
			(job?.result as { tools: { id: string; state: string }[] } | undefined)
				?.tools ?? [];
		expect(tools.find((tool) => tool.id === "uv")?.state).toBe("missing");
		expect(tools.find((tool) => tool.id === "python")?.state).toBe("found");
	});
});
