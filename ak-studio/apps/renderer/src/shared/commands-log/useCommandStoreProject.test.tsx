// useCommandStoreProject on the mock: moving to a project lists its records afresh (a stale record of an earlier,
// uncommitted open of that folder goes, keeping the selection and the filter), and moving away drops them.
import type { CommandRecord } from "@ak-studio/contract";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type ConnectedMock, connectMock } from "../../test/connectedMock";
import {
	applyCommands,
	selectCommand,
	setJobFilter,
	useCommandStore,
	useCommandStoreProject,
} from "./commandStore";

let mock: ConnectedMock | undefined;
afterEach(() => {
	mock?.dispose();
	mock = undefined;
});

const stale = (projectId: string): CommandRecord => ({
	id: "stale-probe",
	projectId,
	jobId: "old-open",
	source: "app",
	executable: "/projects/support-triage/.venv/bin/python",
	args: ["-I", "-c", "probe"],
	cwd: "/projects/support-triage",
	env: [],
	state: "ended",
	startedAt: 1,
	endedAt: 2,
	exitCode: 0,
});

const recordsOf = (projectId: string | undefined) =>
	Object.values(useCommandStore.getState().records).filter(
		(record) => record.projectId === projectId,
	);

describe("useCommandStoreProject", () => {
	it("lists a project's records afresh when it opens, dropping a stale one, and drops them when it closes", async () => {
		mock = connectMock();
		const { project } = await mock.backend.transport.request(
			"project.current",
			{},
		);
		const projectId = project?.id ?? "";
		applyCommands([stale(projectId)]);
		selectCommand("an-app-command");
		setJobFilter("old-open");
		const { rerender } = renderHook(
			({ id }: { id: string | undefined }) => useCommandStoreProject(id),
			{
				wrapper: mock.wrapper,
				initialProps: { id: undefined } as { id: string | undefined },
			},
		);
		rerender({ id: projectId });
		await waitFor(() => expect(recordsOf(projectId).length).toBeGreaterThan(0));
		expect(recordsOf(projectId).map((record) => record.id)).not.toContain(
			"stale-probe",
		);
		expect(useCommandStore.getState().jobFilter).toBe("old-open");
		expect(useCommandStore.getState().selectedId).toBe("an-app-command");

		rerender({ id: undefined });
		expect(recordsOf(projectId)).toEqual([]);
	});
});
