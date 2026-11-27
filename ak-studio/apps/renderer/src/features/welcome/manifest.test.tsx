// The Welcome feature's manifest: its id, its bare route (outside the shell, shown with no project open; P2 ruling
// 20), the job kinds it owns, and the screen that route mounts: until Task 13, its title and one "Open folder" button,
// which asks for a folder and opens it with the `project.open` job.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { MockBackend } from "../../shared/bridge/mockTransport";
import { MockApp } from "../../test/MockApp";
import { welcomeFeature } from "./manifest";
import { welcomeStrings } from "./strings";

describe("welcomeFeature", () => {
	it("mounts its screen on a bare route at /welcome, and owns the toolchain check and opening a folder", () => {
		expect(welcomeFeature.id).toBe("welcome");
		expect(welcomeFeature.routes).toEqual([
			expect.objectContaining({ path: "/welcome", layout: "bare" }),
		]);
		expect(welcomeFeature.jobs).toEqual(["toolchain.detect", "project.open"]);
	});

	it("shows its title, and Open folder opens the folder chosen with project.open", async () => {
		const route = welcomeFeature.routes?.[0];
		if (!route) throw new Error("no route");
		const Screen = route.component;
		let backend: MockBackend | undefined;
		render(
			<MockApp
				options={{ project: null }}
				onReady={(made) => {
					backend = made;
				}}
			>
				<Screen />
			</MockApp>,
		);
		expect((await screen.findByRole("heading", { level: 2 })).textContent).toBe(
			welcomeStrings.title,
		);
		await userEvent.click(
			screen.getByRole("button", { name: welcomeStrings.openFolder }),
		);
		await waitFor(() =>
			expect(backend?.jobs.list().map((job) => [job.kind, job.state])).toEqual([
				["project.open", "succeeded"],
			]),
		);
		const { project } = (await backend?.transport.request(
			"project.current",
			{},
		)) ?? { project: undefined };
		expect(project?.name).toBe("support-triage");
	});
});
