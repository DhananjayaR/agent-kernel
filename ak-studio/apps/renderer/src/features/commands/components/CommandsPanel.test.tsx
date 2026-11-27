// The connected Commands view on the mock: empty before any command; the detection job's commands under its job
// filter, which can be removed; and "Stop" on a running command stops its job (`commands.stop`), so it reads
// "Stopped". The output's rows are not looked for here (StreamingList is virtualised; happy-dom has no layout).
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { defaultMockLauncherScript } from "../../../shared/bridge/mockToolchain";
import {
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import {
	setJobFilter,
	useCommandStore,
} from "../../../shared/commands-log/commandStore";
import { MockApp } from "../../../test/MockApp";
import { CommandsPanel } from "./CommandsPanel";

let backend: MockBackend | undefined;

afterEach(() => {
	backend = undefined;
});

function renderPanel(options: MockTransportOptions = {}) {
	return render(
		<MockApp
			options={{ project: null, clock: new FakeClock(), ...options }}
			onReady={(made) => {
				backend = made;
			}}
		>
			<CommandsPanel />
		</MockApp>,
	);
}

async function detect(): Promise<string> {
	const answer = (await backend?.transport.request("toolchain.detect", {})) as {
		jobId: string;
	};
	return answer.jobId;
}

describe("CommandsPanel", () => {
	it("says what the place is for before any command ran", async () => {
		renderPanel();
		expect(await screen.findByText("No commands yet")).toBeTruthy();
	});

	it("lists the detection job's commands under its job filter, and the filter can be removed", async () => {
		renderPanel();
		await screen.findByText("No commands yet");
		const jobId = await detect();
		await waitFor(() =>
			expect(
				Object.values(useCommandStore.getState().records).length,
			).toBeGreaterThan(8),
		);
		act(() => setJobFilter(jobId));
		const list = await screen.findByRole("listbox", { name: "Commands" });
		expect(within(list).getByText(/uv --version/)).toBeTruthy();
		expect(screen.getByText("Job: Check the toolchain")).toBeTruthy();
		await userEvent.click(
			screen.getByRole("button", { name: /Remove filter/ }),
		);
		expect(useCommandStore.getState().jobFilter).toBeUndefined();
		await waitFor(() =>
			expect(screen.queryByText("Job: Check the toolchain")).toBeNull(),
		);
	});

	it("Stop on a running command stops its job, and the command reads Stopped", async () => {
		renderPanel({
			launcherScript: (request) =>
				request.executable === "uv"
					? { hang: true }
					: defaultMockLauncherScript(request),
		});
		await screen.findByText("No commands yet");
		await detect();
		const option = await screen.findByRole("option", { name: /uv --version/ });
		await userEvent.click(option);
		await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
		await waitFor(() =>
			expect(
				backend?.jobs.list().find((job) => job.kind === "toolchain.detect")
					?.state,
			).toBe("cancelled"),
		);
		await waitFor(() =>
			expect(
				screen.getByRole("option", { name: /uv --version/ }).textContent,
			).toMatch(/Stopped/),
		);
	});
});
