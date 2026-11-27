// The connected status bar and the below-floor banner on the mock (P2 Task 15), through the real services: the
// fixture projects (support-triage installed at 0.10.2, older-minor locked to 0.9.3, no-environment a constraint
// only), a probe scripted to answer a newer OAK or nothing usable, a pyproject.toml made unreadable and the watch
// told, a resolve held open, and a failed `kernel.resolve` announced as a job. Each item's words are the app's;
// the banner comes and goes with the version.
import { type Job, StudioFailure, studioError } from "@ak-studio/contract";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
	MockBackend,
	MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import { RELEASE_NOTES_URL } from "../../../shared/kernel/upgrade";
import { bindFailureNotice } from "../../../shared/patterns/failureNotice";
import { MockApp } from "../../../test/MockApp";
import {
	GIT_HEAD,
	garbledProbe,
	hangingProbe,
	installedProbe,
	newerProbe,
	PROJECT_ROOT,
	statusScript,
} from "../testing/scripts";
import { BelowFloorBanner } from "./BelowFloorBanner";
import { StatusBarSlot } from "./StatusBarSlot";

let backend: MockBackend | undefined;

afterEach(() => {
	backend = undefined;
	vi.restoreAllMocks();
});

function renderStatus(
	options: MockTransportOptions = {},
	ready?: (made: MockBackend) => void,
) {
	return render(
		<MockApp
			options={options}
			onReady={(made) => {
				backend = made;
				ready?.(made);
			}}
		>
			<BelowFloorBanner />
			<StatusBarSlot />
		</MockApp>,
	);
}

const bar = () => screen.getByRole("contentinfo");
// The bar is queried afresh each time: it is drawn again once the open project is known.
const versionItem = (name: string | RegExp) =>
	waitFor(() => within(bar()).getByRole("button", { name }));
const versionText = () =>
	bar().querySelector("[data-slot=version-item]")?.textContent;
const inBar = (text: string | RegExp) =>
	waitFor(() => within(bar()).getByText(text));
const banner = () =>
	document.querySelector<HTMLElement>("[data-slot=below-floor-banner]");

async function openProjectId(): Promise<string> {
	const answer = await backend?.transport.request("project.current", {});
	const id = (answer as { project?: { id: string } } | undefined)?.project?.id;
	if (!id) throw new Error("no project open");
	return id;
}

describe("the status bar", () => {
	it("shows a supported project: its folder (copy only), Python ready, in sync, the version, the coding agent and the Studio", async () => {
		// After userEvent.setup, which puts its own clipboard on the navigator.
		const user = userEvent.setup();
		const writeText = vi.fn(async (_text: string) => {});
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		renderStatus();
		await versionItem("OAK 0.10.2");
		await inBar("Python environment ready");
		await inBar("Files in sync");
		await inBar("0.0.0-mock");
		const footer = bar();
		expect(within(footer).getByText("Claude Agent not set up")).toBeTruthy();
		// No main-process operation reveals a folder yet: Copy only.
		expect(within(footer).queryByRole("button", { name: /Reveal/ })).toBeNull();
		await user.click(within(footer).getByRole("button", { name: "Copy path" }));
		expect(writeText).toHaveBeenCalledWith(PROJECT_ROOT);
		// No repository: no branch.
		expect(footer.querySelector("[data-slot=git-branch]")).toBeNull();
		expect(banner()).toBeNull();
	});

	it("shows the branch of a repository, once git (found by the toolchain check) has read it", async () => {
		renderStatus({ launcherScript: statusScript() }, (made) => {
			made.projectFs(PROJECT_ROOT).setFile(".git/HEAD", GIT_HEAD);
		});
		await versionItem("OAK 0.10.2");
		await act(async () => {
			await backend?.transport.request("toolchain.detect", {});
		});
		await waitFor(() =>
			expect(
				bar().querySelector("[data-slot=git-branch]")?.textContent,
			).toContain("main"),
		);
	});

	it("opens the version popover: where the version came from, Python, frameworks and extras", async () => {
		const user = userEvent.setup();
		renderStatus();
		await user.click(await versionItem("OAK 0.10.2"));
		const popover = await screen.findByRole("dialog", { name: "OAK 0.10.2" });
		expect(popover.textContent).toContain("Installed in .venv");
		expect(popover.textContent).toContain("3.12.8 (.venv)");
		expect(popover.textContent).toContain("OpenAI Agents SDK");
		// A supported project has no command to copy.
		expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	});

	it("is read-only below the floor: the item, the popover's command at the floor, and the banner that cannot be dismissed", async () => {
		const user = userEvent.setup();
		renderStatus({ project: "older-minor" });
		const item = await versionItem("OAK 0.9.3 · read-only");
		await inBar("No Python environment");
		await waitFor(() => expect(banner()).not.toBeNull());
		const shown = banner() as HTMLElement;
		expect(shown.textContent).toContain(
			"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		expect(shown.textContent).toContain(
			"To change it here, upgrade OAK in this project:",
		);
		expect(shown.textContent).toContain('uv add "agentkernel[openai]>=0.10"');
		expect(
			within(shown).queryByRole("button", { name: /Dismiss|Close/ }),
		).toBeNull();
		await user.click(
			within(shown).getByRole("button", { name: "Release notes" }),
		);
		await waitFor(() =>
			expect(backend?.openedLinks).toEqual([RELEASE_NOTES_URL]),
		);
		await user.click(item);
		const popover = await screen.findByRole("dialog");
		expect(popover.textContent).toContain('uv add "agentkernel[openai]>=0.10"');
		expect(popover.textContent).toContain("From uv.lock");
	});

	it("drops the banner when the version re-resolves above the floor", async () => {
		renderStatus({ project: "older-minor" });
		await versionItem("OAK 0.9.3 · read-only");
		await waitFor(() => expect(banner()).not.toBeNull());
		const root = "/projects/older-minor";
		const fs = backend?.projectFs(root);
		fs?.setFile(
			"pyproject.toml",
			'[project]\nname = "older-minor"\ndependencies = ["agentkernel[openai]>=0.10.2"]\n',
		);
		fs?.setFile(
			"uv.lock",
			'version = 1\n[[package]]\nname = "agentkernel"\nversion = "0.10.2"\n',
		);
		act(() => backend?.watcher.change(root, ["pyproject.toml", "uv.lock"]));
		await versionItem("OAK 0.10.2 · not installed");
		await waitFor(() => expect(banner()).toBeNull());
	});

	it("reads a constraint-only project's constraint, not installed, with no banner", async () => {
		renderStatus({ project: "no-environment" });
		await versionItem("OAK >=0.10 · not installed");
		await inBar("No Python environment");
		expect(banner()).toBeNull();
	});

	it("reads a newer OAK in the item only: no banner", async () => {
		renderStatus({ launcherScript: statusScript({ probe: newerProbe }) });
		await versionItem("OAK 0.12.0 · Studio update available");
		expect(banner()).toBeNull();
	});

	it("reads an environment that gives no usable answer as 'cannot be read'", async () => {
		renderStatus({ launcherScript: statusScript({ probe: garbledProbe }) });
		await inBar("Python environment cannot be read");
	});

	it("is unknown, with the reason, when pyproject.toml cannot be read, and the file sync item names the file", async () => {
		const user = userEvent.setup();
		renderStatus();
		await versionItem("OAK 0.10.2");
		backend?.projectFs(PROJECT_ROOT).setUnreadable("pyproject.toml");
		act(() => backend?.watcher.change(PROJECT_ROOT, ["pyproject.toml"]));
		await user.click(await versionItem("OAK version unknown"));
		const popover = await screen.findByRole("dialog");
		expect(popover.textContent).toContain("pyproject.toml cannot be read");
		// The next step follows the cause, never the generic "lists agentkernel" hint (fix round 1).
		expect(popover.textContent).toContain(
			"Fix pyproject.toml, or save it again",
		);
		expect(popover.textContent).not.toContain("lists agentkernel");
		await inBar("pyproject.toml cannot be read");
	});

	it("reads 'Reading changes' while a resolve the app started runs, then 'Files in sync'", async () => {
		let hang = false;
		renderStatus({
			launcherScript: statusScript({
				probe: () => (hang ? hangingProbe() : installedProbe()),
			}),
		});
		await versionItem("OAK 0.10.2");
		await inBar("Files in sync");
		hang = true;
		const id = await openProjectId();
		let jobId = "";
		await act(async () => {
			const started = (await backend?.transport.request("kernel.resolve", {
				projectId: id,
			})) as { jobId: string };
			jobId = started.jobId;
		});
		await inBar("Reading changes");
		// The re-resolve publishes no fast answer: the installed version stands while it reads (fix round 1).
		expect(versionText()).toBe("OAK 0.10.2");
		await act(async () => {
			await backend?.transport.request("job.cancel", { jobId });
		});
		await inBar("Files in sync");
		// Cancelled mid-probe: the last final answer still stands.
		expect(versionText()).toBe("OAK 0.10.2");
		expect(banner()).toBeNull();
	});

	it("shows a failed kernel.resolve on the version item as unknown with its reason", async () => {
		const user = userEvent.setup();
		renderStatus();
		await versionItem("OAK 0.10.2");
		const id = await openProjectId();
		const failed: Job = {
			id: "job-failed-resolve",
			kind: "kernel.resolve",
			title: "Find the OAK version",
			state: "failed",
			commandIds: [],
			cancellable: true,
			survivesQuit: false,
			projectId: id,
			error: {
				code: "internal.unexpected",
				message: "The project's interpreter stopped the version check.",
			},
			seq: 1,
		} as Job;
		act(() => backend?.events.emit({ type: "job.updated", job: failed }));
		await user.click(await versionItem("OAK version unknown"));
		const popover = await screen.findByRole("dialog");
		expect(popover.textContent).toContain(
			"The project's interpreter stopped the version check.",
		);
		expect(popover.textContent).toContain("Show the commands");
		expect(popover.textContent).not.toContain("lists agentkernel");
	});

	it("drops a failed resolve's unknown once the project's version is read again by reopening it", async () => {
		renderStatus();
		await versionItem("OAK 0.10.2");
		const id = await openProjectId();
		act(() =>
			backend?.events.emit({
				type: "job.updated",
				job: {
					id: "job-failed-resolve",
					kind: "kernel.resolve",
					title: "Find the OAK version",
					state: "failed",
					commandIds: [],
					cancellable: true,
					survivesQuit: false,
					projectId: id,
					error: { code: "internal.unexpected", message: "It failed." },
					seq: 1,
				} as Job,
			}),
		);
		await versionItem("OAK version unknown");
		// Opening the same folder again reads its version again (project.open's own step, no kernel.resolve job).
		await act(async () => {
			await backend?.transport.request("project.open", { path: PROJECT_ROOT });
		});
		await versionItem("OAK 0.10.2");
	});

	it("shows the folder as people read it and copies its full path", async () => {
		const user = userEvent.setup();
		const writeText = vi.fn(async (_text: string) => {});
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		renderStatus({
			handlers: {
				"project.status": () => ({
					root: "/home/studio/code/support-triage",
					displayRoot: "~/code/support-triage",
					fileSync: "inSync",
				}),
			},
		});
		await waitFor(() =>
			expect(bar().textContent).toContain("~/code/support-triage"),
		);
		await user.click(within(bar()).getByRole("button", { name: "Copy path" }));
		expect(writeText).toHaveBeenCalledWith("/home/studio/code/support-triage");
	});

	it("reports a release notes link the app refuses, rather than failing silently", async () => {
		const notices: string[] = [];
		const unbind = bindFailureNotice((notice) => notices.push(notice.title));
		vi.spyOn(console, "error").mockImplementation(() => {});
		const user = userEvent.setup();
		renderStatus({
			project: "older-minor",
			handlers: {
				"app.openExternal": () => {
					throw new StudioFailure(
						studioError("app.linkNotAllowed", "That address is not allowed."),
					);
				},
			},
		});
		await waitFor(() => expect(banner()).not.toBeNull());
		await user.click(
			within(banner() as HTMLElement).getByRole("button", {
				name: "Release notes",
			}),
		);
		await waitFor(() =>
			expect(notices).toEqual(["The release notes could not be opened"]),
		);
		unbind();
	});

	it("is resolving before the version's first answer", async () => {
		renderStatus({
			handlers: {
				"kernel.version": () => ({
					version: { state: "resolving" },
					pythonEnvironment: "none",
					frameworks: [],
					extras: [],
					knownUpTo: "0.10.2",
					floor: "0.10.0",
				}),
			},
		});
		await inBar("Reading the OAK version");
		// Nothing is said about Python before the environment was asked.
		expect(
			within(bar()).queryByText(/Python environment|No Python/),
		).toBeNull();
	});
});
