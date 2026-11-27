// The root route in the app's providers (App) on the mock (P2 Task 12, ruling 20): with no project open, Welcome, and
// any shell path redirects there; "Open folder" opens a project through the real `project.open` job and the shell
// takes over; with a project open, `/welcome` redirects to the first tab, and a reload comes back to the shell (the
// main process owns the open project). `shell.closeProject` closes it (or, when the person keeps it open while its
// jobs run, leaves everything as it is), and the closed project's recorded commands go. On Welcome,
// `shell.showCommands` opens the Commands dialog, filtered to the job it names.
import type { CommandRecord } from "@ak-studio/contract";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTransport } from "../shared/bridge/client";
import {
	createMockBackend,
	defaultMockLauncherScript,
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../shared/bridge/mockTransport";
import { runCommand } from "../shared/commands/runCommand";
import {
	resetCommandStore,
	useCommandStore,
} from "../shared/commands-log/commandStore";
import { useJobStore } from "../shared/jobs/jobStore";
import { MockApp } from "../test/MockApp";
import { App } from "./App";
import { BareLayout } from "./Root";

beforeEach(() => {
	vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
	useJobStore.setState({ jobs: {} });
	resetCommandStore();
	window.location.hash = "";
});
afterEach(() => {
	setTransport(undefined);
	vi.restoreAllMocks();
});

/** The App on a mock backend; `hash` is where the window starts. */
function renderApp(options: MockTransportOptions = {}, hash = "") {
	const backend = createMockBackend(options);
	setTransport(backend.transport);
	window.location.hash = hash;
	const user = userEvent.setup();
	const view = render(<App />);
	return { backend, user, view };
}

const shellTabs = () => screen.findByRole("tablist", { name: "Project views" });
const openFolder = () => screen.findByRole("button", { name: "Open folder" });

describe("Root, with no project open", () => {
	it("shows Welcome at /welcome, outside the shell", async () => {
		renderApp();
		expect(await openFolder()).toBeTruthy();
		await waitFor(() => expect(window.location.hash).toBe("#/welcome"));
		expect(screen.queryByRole("tablist", { name: "Project views" })).toBeNull();
	});

	it("redirects a shell path to Welcome", async () => {
		renderApp({}, "#/deploy");
		expect(await openFolder()).toBeTruthy();
		await waitFor(() => expect(window.location.hash).toBe("#/welcome"));
	});

	it("opens a folder through project.open, and the shell takes over", async () => {
		const { backend, user } = renderApp();
		await user.click(await openFolder());
		expect(await shellTabs()).toBeTruthy();
		await waitFor(() => expect(window.location.hash).toBe("#/canvas"));
		// Welcome checked the toolchain when it first showed.
		expect(backend.jobs.list().map((job) => job.kind)).toEqual([
			"toolchain.detect",
			"project.open",
		]);
		// In the project switcher (the status bar names its folder too).
		expect(
			within(screen.getByRole("banner")).getByText("support-triage"),
		).toBeTruthy();
	});

	it("opens the Commands dialog for shell.showCommands, filtered to the job it names", async () => {
		renderApp();
		await openFolder();
		await act(() => runCommand("shell.showCommands", { jobId: "job-3" }));
		const dialog = await screen.findByRole("dialog", { name: "Commands" });
		// The commands feature's connected view, filtered to a job that ran nothing.
		expect(
			within(dialog).getByText("No commands for this job yet"),
		).toBeTruthy();
		expect(useCommandStore.getState().jobFilter).toBe("job-3");
		// The shell's other commands are not offered here.
		await act(() => runCommand("shell.toggleBottomPanel"));
		expect(screen.queryByRole("button", { name: "Hide the panel" })).toBeNull();
	});
});

describe("Welcome in the bare layout", () => {
	it("Show commands on the toolchain card opens the Commands dialog filtered to the check, listing its commands", async () => {
		const { backend, user } = renderApp({ clock: new FakeClock() });
		await waitFor(() =>
			expect(
				backend.jobs
					.list()
					.some(
						(job) =>
							job.kind === "toolchain.detect" && job.state === "succeeded",
					),
			).toBe(true),
		);
		const card = (
			await screen.findByRole("heading", { name: "This computer" })
		).closest("[data-slot=toolchain-card]") as HTMLElement;
		await user.click(
			within(card).getByRole("button", { name: "Show commands" }),
		);
		const dialog = await screen.findByRole("dialog", { name: "Commands" });
		expect(within(dialog).getByText("Job: Check the toolchain")).toBeTruthy();
		expect(
			within(dialog).getByRole("option", { name: /uv --version/ }),
		).toBeTruthy();
	});
});

describe("BareLayout", () => {
	it("clears the job filter when Welcome gives way to the shell with the dialog still open", async () => {
		const view = render(
			<MockApp options={{ project: null }}>
				<BareLayout error={null} slots={{}} />
			</MockApp>,
		);
		await screen.findByRole("banner");
		await act(() => runCommand("shell.showCommands", { jobId: "job-3" }));
		await screen.findByRole("dialog", { name: "Commands" });
		view.unmount();
		expect(useCommandStore.getState().jobFilter).toBeUndefined();
	});

	it("clears the job filter when the Commands dialog closes, so the shell's Commands tab opens unfiltered", async () => {
		render(
			<MockApp options={{ project: null }}>
				<BareLayout error={null} slots={{}} />
			</MockApp>,
		);
		await screen.findByRole("banner");
		await act(() => runCommand("shell.showCommands", { jobId: "job-3" }));
		const dialog = await screen.findByRole("dialog", { name: "Commands" });
		expect(useCommandStore.getState().jobFilter).toBe("job-3");
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" }),
		);
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Commands" })).toBeNull(),
		);
		expect(useCommandStore.getState().jobFilter).toBeUndefined();
	});

	it("shows the commandsPanel slot in the Commands dialog", async () => {
		render(
			<MockApp options={{ project: null }}>
				<BareLayout
					error={null}
					slots={{ commandsPanel: () => <p>The commands slot</p> }}
				/>
			</MockApp>,
		);
		await screen.findByRole("banner");
		await act(() => runCommand("shell.showCommands"));
		const dialog = await screen.findByRole("dialog", { name: "Commands" });
		expect(within(dialog).getByText("The commands slot")).toBeTruthy();
	});
});

describe("BareLayout's settings control", () => {
	it("opens the settings dialog from the top bar, and a theme chosen there is saved", async () => {
		let backend: MockBackend | undefined;
		render(
			<MockApp
				options={{ project: null }}
				onReady={(made) => {
					backend = made;
				}}
			>
				<BareLayout error={null} slots={{}} />
			</MockApp>,
		);
		const banner = await screen.findByRole("banner");
		await userEvent.click(
			within(banner).getByRole("button", { name: "Settings" }),
		);
		const dialog = await screen.findByRole("dialog", { name: "Settings" });
		await userEvent.click(within(dialog).getByRole("radio", { name: "Light" }));
		await waitFor(async () =>
			expect((await backend?.transport.request("app.info", {}))?.theme).toBe(
				"light",
			),
		);
	});
});

describe("Root, with a project open", () => {
	it("shows the shell, with the project in the project switcher, and redirects /welcome to the first tab", async () => {
		renderApp({ project: "support-triage" }, "#/welcome");
		expect(await shellTabs()).toBeTruthy();
		await waitFor(() => expect(window.location.hash).toBe("#/canvas"));
		expect(screen.getByRole("button", { name: "support-triage" })).toBeTruthy();
	});

	it("comes back to the shell, where it was, after a reload (the main process keeps the project open)", async () => {
		const { backend, view } = renderApp(
			{ project: "support-triage" },
			"#/deploy",
		);
		expect(await shellTabs()).toBeTruthy();
		view.unmount();
		// A reload: the same main process, a new window.
		setTransport(backend.transport);
		render(<App />);
		expect(await shellTabs()).toBeTruthy();
		expect(window.location.hash).toBe("#/deploy");
		expect(
			await screen.findByRole("tabpanel", { name: "Deploy" }),
		).toBeTruthy();
	});

	it("closes the project with shell.closeProject, back to Welcome, dropping its recorded commands", async () => {
		const { backend } = renderApp({ project: "support-triage" });
		expect(await shellTabs()).toBeTruthy();
		const { project } = await backend.transport.request("project.current", {});
		await waitFor(() =>
			expect(projectRecords(project?.id).length).toBeGreaterThan(0),
		);
		await act(() => runCommand("shell.closeProject"));
		expect(await openFolder()).toBeTruthy();
		await waitFor(() => expect(window.location.hash).toBe("#/welcome"));
		expect(projectRecords(project?.id)).toEqual([]);
		// Hidden with no project open.
		const close = await import("./registry").then(({ registry }) =>
			registry.command("shell.closeProject"),
		);
		expect(close.when?.()).toBe(false);
	});

	it("leaves everything as it is when the person keeps the project open while its jobs run", async () => {
		// The person's "stay" as main answers it: every job the mock's contract runs on a project (a re-read of its
		// version) stops without asking (Task 16 fix round 1), so the answer is scripted.
		const { backend } = renderApp({
			project: "support-triage",
			clock: new FakeClock(),
			handlers: { "project.close": () => ({ outcome: "stayed" }) },
		});
		expect(await shellTabs()).toBeTruthy();
		await act(() => runCommand("shell.closeProject"));
		expect(screen.getByRole("tablist", { name: "Project views" })).toBeTruthy();
		expect(
			(await backend.transport.request("project.current", {})).project,
		).toBeDefined();
	});

	it("closes at once, asking nothing, while only a re-read of the project's version runs", async () => {
		// After the start, the project's interpreter hangs: a kernel.resolve job stays running.
		let hang = false;
		const { backend } = renderApp({
			project: "support-triage",
			clock: new FakeClock(),
			closeAnswer: "stay",
			launcherScript: (request) =>
				hang && request.executable.includes(".venv")
					? { hang: true }
					: defaultMockLauncherScript(request),
		});
		expect(await shellTabs()).toBeTruthy();
		hang = true;
		await runningResolve(backend);
		await act(() => runCommand("shell.closeProject"));
		expect(await openFolder()).toBeTruthy();
		expect(backend.closePrompt.asked).toEqual([]);
		expect(
			(await backend.transport.request("project.current", {})).project,
		).toBeUndefined();
	});
});

describe("Opening a folder from the shell (shell.openFolder)", () => {
	/** The shell on support-triage, its folder dialog answering `folder`. */
	async function shellOpening(folder: string) {
		const app = renderApp({
			project: "support-triage",
			clock: new FakeClock(),
			handlers: { "project.chooseFolder": () => ({ path: folder }) },
		});
		expect(await shellTabs()).toBeTruthy();
		return app;
	}

	it("an empty folder shows the empty folder's modal over the shell, and the project stays open", async () => {
		const { backend } = await shellOpening("/projects/notes");
		await act(() => runCommand("shell.openFolder"));
		const dialog = await screen.findByRole("dialog", {
			name: "notes is empty",
		});
		expect(
			within(dialog).getByRole("button", { name: "Choose another folder" }),
		).toBeTruthy();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(
			(await backend.transport.request("project.current", {})).project?.name,
		).toBe("support-triage");
	});

	it("a folder the app may not read shows the unreadable modal; Try again opens the same folder again", async () => {
		const { backend } = await shellOpening("/projects/locked");
		backend.projectFs("/projects/locked").setUnreadable("");
		await act(() => runCommand("shell.openFolder"));
		const dialog = await screen.findByRole("dialog", {
			name: "The app cannot read locked",
		});
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Try again" }),
		);
		await waitFor(() =>
			expect(
				backend.jobs.list().filter((job) => job.kind === "project.open"),
			).toHaveLength(3),
		);
		expect(
			await screen.findByRole("dialog", { name: "The app cannot read locked" }),
		).toBeTruthy();
	});

	it("a folder that is not there raises a danger toast with the error's message", async () => {
		const { backend } = await shellOpening("/projects/gone");
		backend.projectFs("/projects/gone").setMissing();
		await act(() => runCommand("shell.openFolder"));
		expect(
			await screen.findByText(/This folder is not there any more/),
		).toBeTruthy();
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("Opening a folder from Welcome", () => {
	it("shows exactly one not-a-project modal", async () => {
		const { user } = renderApp({
			handlers: { "project.chooseFolder": () => ({ path: "/projects/notes" }) },
		});
		await user.click(await openFolder());
		await screen.findByRole("dialog", { name: "notes is empty" });
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
	});
});

/** The store's records of `projectId`. */
function projectRecords(projectId: string | undefined): CommandRecord[] {
	return Object.values(useCommandStore.getState().records).filter(
		(record) => record.projectId === projectId,
	);
}

/** Starts a kernel.resolve job on the open project and waits until it is running its probe. */
async function runningResolve(backend: MockBackend) {
	const { project } = await backend.transport.request("project.current", {});
	if (!project) throw new Error("no project open");
	await backend.transport.request("kernel.resolve", { projectId: project.id });
	await waitFor(() =>
		expect(
			backend.jobs
				.list()
				.some(
					(job) => job.kind === "kernel.resolve" && job.state === "running",
				),
		).toBe(true),
	);
}
