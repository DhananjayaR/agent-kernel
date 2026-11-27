// currentProject's tests, on the mock wired as the app wires it (connectMock: the one events subscription refreshes
// queries on `domain.changed`): no project before one is opened, then the project `project.open` opened, by itself
// and by its id, once the service announces the change.
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { type ConnectedMock, connectMock } from "../../test/connectedMock";
import { MOCK_PROJECT_ROOT } from "../bridge/mockTransport";
import { useCurrentProject, useCurrentProjectId } from "./currentProject";

let mock: ConnectedMock | undefined;
afterEach(() => {
	mock?.dispose();
	mock = undefined;
});

describe("useCurrentProject", () => {
	it("answers no project before one is opened, then the project project.open opened", async () => {
		mock = connectMock({ project: null });
		const { result } = renderHook(
			() => ({ project: useCurrentProject(), id: useCurrentProjectId() }),
			{ wrapper: mock.wrapper },
		);
		await waitFor(() => expect(result.current.project.isSuccess).toBe(true));
		expect(result.current.project.project).toBeUndefined();
		expect(result.current.id).toBeUndefined();

		await mock.backend.transport.request("project.open", {
			path: MOCK_PROJECT_ROOT,
		});
		await waitFor(() =>
			expect(result.current.project.project).toMatchObject({
				root: MOCK_PROJECT_ROOT,
				name: "support-triage",
				signal: "dependency",
			}),
		);
		expect(result.current.id).toMatch(/^[0-9a-f]{16}$/);
		expect(result.current.id).toBe(result.current.project.project?.id);
	});
});
