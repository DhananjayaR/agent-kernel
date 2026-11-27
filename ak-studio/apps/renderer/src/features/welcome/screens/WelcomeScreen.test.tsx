// The Welcome screen on the mock (P2-plan Task 13): the toolchain check starts once when Welcome first shows with no
// result and again on "Recheck"; the first-launch, missing-tool and wrong-Python views; the recent list with its
// version forms, "Folder not found" and "Remove from list"; and every way an open ends: opened, the three
// not-an-OAK-project modals and the unreadable one (each action), a folder gone, the folder dialog cancelled, and the
// opening job shown inline after one second with "Stop". The keyboard reaches every action in reading order.
//
// "Show commands" and the Commands dialog need the app's command list and the bare layout: app/Welcome.test.tsx.
import type { FakeLaunchScript, LaunchRequest } from "@ak-studio/runtime";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { defaultMockLauncherScript } from "../../../shared/bridge/mockToolchain";
import {
	FakeClock,
	MOCK_PROJECT_ROOT,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import { MockApp } from "../../../test/MockApp";
import { welcomeStrings } from "../strings";
import { WelcomeScreen } from "./WelcomeScreen";

type RecentEntry = NonNullable<MockTransportOptions["recentProjects"]>[number];

const DAY = 86_400_000;
/** 27 November 2026, 09:00 UTC. */
const NOW = Date.UTC(2026, 10, 27, 9, 0, 0);

const RESEARCH: RecentEntry = {
	root: "/projects/research-crew",
	name: "research-crew",
	lastOpenedAt: NOW - 3 * DAY,
	version: "0.9.3",
	versionNote: "readOnly",
	frameworks: ["crewai"],
};
const TRIAGE: RecentEntry = {
	root: MOCK_PROJECT_ROOT,
	name: "support-triage",
	lastOpenedAt: NOW - 60_000,
	version: "0.10.2",
	frameworks: ["openai", "langgraph", "adk"],
};

/** The default machine with some programs missing, or answering another version. */
function machine(
	change: Record<string, FakeLaunchScript>,
): (request: LaunchRequest) => FakeLaunchScript | Promise<FakeLaunchScript> {
	return (request) =>
		change[[request.executable, ...request.args].join(" ")] ??
		change[request.executable] ??
		defaultMockLauncherScript(request);
}

interface Setup extends MockTransportOptions {
	/** What the folder dialog answers, in order (default: the support-triage fixture); undefined is a cancel. */
	folders?: (string | undefined)[];
	/** Scripts the mock's folders before the first render. */
	prepare?: (backend: MockBackend) => void;
}

function renderWelcome({ folders, prepare, ...options }: Setup = {}) {
	const clock = new FakeClock(NOW);
	const asked: string[] = [];
	const answers = folders ? [...folders] : undefined;
	let backend: MockBackend | undefined;
	const app = (key: string) => (
		<MockApp
			options={{
				project: null,
				clock,
				...options,
				handlers: {
					...options.handlers,
					"project.chooseFolder": () => {
						asked.push("chooseFolder");
						if (!answers) return { path: MOCK_PROJECT_ROOT };
						const path = answers.shift();
						return path === undefined ? {} : { path };
					},
				},
			}}
			onReady={(made) => {
				backend = made;
				prepare?.(made);
			}}
		>
			<WelcomeScreen key={key} />
		</MockApp>
	);
	const view = render(app("first"));
	/** Welcome again on the same backend (the project closed and Welcome came back). */
	const remount = () => view.rerender(app("again"));
	const mock = () => {
		if (!backend) throw new Error("no backend");
		return backend;
	};
	const kinds = () =>
		mock()
			.jobs.list()
			.map((job) => job.kind);
	const checked = () =>
		waitFor(() =>
			expect(
				mock()
					.jobs.list()
					.some(
						(job) =>
							job.kind === "toolchain.detect" && job.state === "succeeded",
					),
			).toBe(true),
		);
	return {
		clock,
		asked,
		mock,
		kinds,
		checked,
		remount,
		user: userEvent.setup(),
	};
}

const openFolder = () =>
	screen.findByRole("button", { name: welcomeStrings.openFolder });
const current = async (backend: MockBackend) =>
	(await backend.transport.request("project.current", {})).project;

describe("WelcomeScreen: the toolchain check", () => {
	it("starts the check once when Welcome first shows with no result, and lists every tool found in three tiers", async () => {
		const { kinds, checked } = renderWelcome();
		await checked();
		const card = await screen.findByRole("heading", { name: "This computer" });
		expect(card).toBeTruthy();
		await waitFor(() =>
			expect(screen.getAllByText("Found").length).toBeGreaterThanOrEqual(9),
		);
		expect(screen.getByText("Needed for everything")).toBeTruthy();
		expect(screen.getByText("Needed by some features")).toBeTruthy();
		expect(screen.getByText("Optional")).toBeTruthy();
		expect(screen.getByText("Python 3.12 or 3.13")).toBeTruthy();
		expect(kinds()).toEqual(["toolchain.detect"]);
	});

	it("does not start a check when one already has a result, and Recheck starts another", async () => {
		const { kinds, checked, mock, user } = renderWelcome();
		await checked();
		await act(async () => {
			await mock().transport.request("toolchain.status", {});
		});
		await user.click(await screen.findByRole("button", { name: "Recheck" }));
		await waitFor(() =>
			expect(kinds()).toEqual(["toolchain.detect", "toolchain.detect"]),
		);
	});

	it("does not check again on a second Welcome once a result is known", async () => {
		const { checked, kinds, remount } = renderWelcome();
		await checked();
		await waitFor(() =>
			expect(screen.getAllByText("Found").length).toBeGreaterThanOrEqual(9),
		);
		remount();
		// The new Welcome shows the known result at once, and starts nothing.
		await waitFor(() =>
			expect(screen.getAllByText("Found").length).toBeGreaterThanOrEqual(9),
		);
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
		expect(kinds()).toEqual(["toolchain.detect"]);
	});

	it("shows every tool as checking while the first check runs", async () => {
		renderWelcome({
			launcherScript: machine({ uv: { hang: true } }),
		});
		await waitFor(() =>
			expect(screen.getAllByText("Checking").length).toBeGreaterThanOrEqual(9),
		);
		expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
	});
});

describe("WelcomeScreen: first launch and missing tools", () => {
	it("first launch: no recent projects, the folder line, Open folder primary, the two entry points not runnable", async () => {
		const { checked } = renderWelcome();
		await checked();
		expect(await screen.findByText(welcomeStrings.noProjects)).toBeTruthy();
		expect(screen.getByText(welcomeStrings.folderLine)).toBeTruthy();
		const open = await openFolder();
		expect(open.getAttribute("data-variant")).toBe("primary");
		expect(open.hasAttribute("disabled")).toBe(false);
		const newProject = screen.getByRole("button", {
			name: welcomeStrings.newProject,
		});
		expect(newProject.hasAttribute("disabled")).toBe(true);
		expect(
			screen
				.getByRole("button", { name: welcomeStrings.describeProject })
				.hasAttribute("disabled"),
		).toBe(true);
		expect(screen.getByText(welcomeStrings.laterBuild)).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("a required tool missing: the banner names it alone, with its install link; New project gives its reason", async () => {
		const { checked, mock, user } = renderWelcome({
			launcherScript: machine({
				uv: { notFound: true },
				terraform: { notFound: true },
			}),
		});
		await checked();
		const banner = await screen.findByRole("alert");
		expect(
			within(banner).getByText("Install uv to create or run a project."),
		).toBeTruthy();
		// Terraform is missing too, but only deploying needs it: not in the banner.
		expect(banner.textContent).not.toMatch(/Terraform/);
		await user.click(
			within(banner).getByRole("link", { name: "How to install uv" }),
		);
		expect(mock().openedLinks).toEqual([
			"https://docs.astral.sh/uv/getting-started/installation/",
		]);
		expect(
			screen.getByText(welcomeStrings.newProjectNeeds(["uv"])),
		).toBeTruthy();
		const open = await openFolder();
		expect(open.hasAttribute("disabled")).toBe(false);
		// Terraform's row: not installed, what it affects, and its own link.
		expect(
			screen.getByText("Deploy. Only deploying is affected."),
		).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "How to install Terraform" }),
		).toBeTruthy();
		expect(screen.getAllByText("Missing")).toHaveLength(1);
	});

	it("Python the wrong version: the banner and the reason name Python 3.12 or 3.13", async () => {
		const { checked } = renderWelcome({
			launcherScript: machine({
				"python3.12 --version": { output: [["stdout", "Python 3.11.9\n"]] },
			}),
		});
		await checked();
		const banner = await screen.findByRole("alert");
		expect(banner.textContent).toContain(
			"Install Python 3.12 or 3.13 to create or run a project.",
		);
		expect(
			screen.getByText(welcomeStrings.newProjectNeeds(["Python 3.12 or 3.13"])),
		).toBeTruthy();
		expect(screen.getByText("Wrong version")).toBeTruthy();
	});
});

describe("WelcomeScreen: recent projects", () => {
	it("lists each recent project with its version as text and when it was last opened", async () => {
		renderWelcome({
			recentProjects: [
				TRIAGE,
				RESEARCH,
				{
					root: "/projects/fresh-start",
					name: "fresh-start",
					lastOpenedAt: NOW - 20 * DAY,
					version: "0.10.0",
					versionNote: "notInstalled",
					constraint: ">=0.10",
					frameworks: [],
				},
			],
		});
		const list = await screen.findByRole("list", {
			name: welcomeStrings.recent,
		});
		const rows = [...list.children];
		expect(rows).toHaveLength(3);
		expect(rows[0]?.textContent).toContain("OAK 0.10.2");
		expect(rows[0]?.textContent).toContain("today");
		expect(rows[0]?.textContent).toContain("OpenAI Agents SDK");
		expect(rows[1]?.textContent).toContain("OAK 0.9.3 · read-only");
		expect(rows[1]?.textContent).toContain("3 days ago");
		expect(rows[2]?.textContent).toContain("OAK >=0.10 · not installed");
		expect(rows[2]?.textContent).toContain("2 weeks ago");
		expect(screen.queryByText(welcomeStrings.noProjects)).toBeNull();
	});

	it("shows a folder under the home folder as ~, and keeps the full path for the chip's reading", async () => {
		renderWelcome({
			recentProjects: [
				{ ...TRIAGE, root: "/home/studio/code/support-triage" },
				RESEARCH,
			],
			launcherScript: machine({
				uv: {
					output: [["stdout", "uv 0.8.4\n"]],
					executablePath: "/home/studio/.local/bin/uv",
				},
			}),
		});
		const list = await screen.findByRole("list", {
			name: welcomeStrings.recent,
		});
		const [home, outside] = [...list.children] as HTMLElement[];
		const homeChip = home?.querySelector("[data-slot=path-chip]");
		expect(homeChip?.getAttribute("title")).toBe(
			"/home/studio/code/support-triage",
		);
		expect(homeChip?.querySelector("[aria-hidden=true]")?.textContent).toBe(
			"~/code/support-triage",
		);
		expect(
			outside?.querySelector("[data-slot=path-chip] [aria-hidden=true]")
				?.textContent,
		).toBe("/projects/research-crew");
		// A tool under the home folder too.
		await waitFor(() =>
			expect(
				[...document.querySelectorAll("[data-slot=path-chip]")].some(
					(chip) => chip.getAttribute("title") === "/home/studio/.local/bin/uv",
				),
			).toBe(true),
		);
		const uvChip = [...document.querySelectorAll("[data-slot=path-chip]")].find(
			(chip) => chip.getAttribute("title") === "/home/studio/.local/bin/uv",
		);
		expect(uvChip?.querySelector("[aria-hidden=true]")?.textContent).toBe(
			"~/.local/bin/uv",
		);
	});

	it("a recent row opens its project directly, with no folder dialog", async () => {
		const { asked, mock, user } = renderWelcome({ recentProjects: [TRIAGE] });
		await user.click(
			await screen.findByRole("button", { name: "Open support-triage" }),
		);
		await waitFor(async () =>
			expect((await current(mock()))?.name).toBe("support-triage"),
		);
		expect(asked).toEqual([]);
	});

	it("a recent folder that is gone keeps its row, Folder not found, and Remove from list takes it away", async () => {
		const { user } = renderWelcome({
			recentProjects: [TRIAGE, RESEARCH],
			prepare: (backend) => backend.projectFs(RESEARCH.root).setMissing(),
		});
		const list = await screen.findByRole("list", {
			name: welcomeStrings.recent,
		});
		await within(list).findByText("Folder not found");
		// Static, so a stale row is not read out on load.
		expect(within(list).queryByRole("alert")).toBeNull();
		await user.click(
			within(list).getByRole("button", { name: "Remove from list" }),
		);
		await waitFor(() => expect(list.children).toHaveLength(1));
		expect(within(list).queryByText("research-crew")).toBeNull();
	});

	it("a recent folder gone since the list was read: the job says so, and the row turns to Folder not found", async () => {
		const { mock, user } = renderWelcome({ recentProjects: [RESEARCH] });
		const open = await screen.findByRole("button", {
			name: "Open research-crew",
		});
		// Moved away after the list was read.
		mock().projectFs(RESEARCH.root).setMissing();
		await user.click(open);
		await screen.findByText(/This folder is not there any more/);
		const list = screen.getByRole("list", { name: welcomeStrings.recent });
		await within(list).findByText("Folder not found");
	});
});

describe("WelcomeScreen: opening a folder", () => {
	it("Open folder asks for a folder and opens it", async () => {
		const { asked, mock, user } = renderWelcome();
		await user.click(await openFolder());
		await waitFor(async () =>
			expect((await current(mock()))?.name).toBe("support-triage"),
		);
		expect(asked).toEqual(["chooseFolder"]);
	});

	it("a cancelled folder dialog leaves Welcome as it was", async () => {
		const { kinds, checked, user } = renderWelcome({ folders: [undefined] });
		await checked();
		await user.click(await openFolder());
		await waitFor(() => expect(kinds()).toEqual(["toolchain.detect"]));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(await openFolder()).toBeTruthy();
	});

	it.each([
		["an empty folder", "/projects/notes", () => {}, "notes is empty"],
		[
			"a Python project without OAK",
			"/projects/scripts",
			(b: MockBackend) =>
				b.projectFs("/projects/scripts").setFile("main.py", "print(1)\n"),
			"scripts is a Python project without OAK",
		],
		[
			"a folder of something else",
			"/projects/photos",
			(b: MockBackend) =>
				b.projectFs("/projects/photos").setFile("cat.jpg", "x"),
			"No OAK project in photos",
		],
	])(
		"%s: its modal offers Cancel, Choose another folder, and Create a project here (not yet)",
		async (_name, folder, prepare, title) => {
			const { asked, mock, user } = renderWelcome({
				folders: [folder, undefined],
				prepare,
			});
			await user.click(await openFolder());
			const dialog = await screen.findByRole("dialog", { name: title });
			const create = within(dialog).getByRole("button", {
				name: welcomeStrings.notAProject.createHere,
			});
			expect(create.hasAttribute("disabled")).toBe(true);
			expect(
				within(dialog).getByText(welcomeStrings.notAProject.createLater),
			).toBeTruthy();
			// Choose another folder: the folder dialog again (cancelled here), and the modal goes.
			await user.click(
				within(dialog).getByRole("button", {
					name: welcomeStrings.notAProject.chooseAnother,
				}),
			);
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(asked).toEqual(["chooseFolder", "chooseFolder"]);
			expect(await current(mock())).toBeUndefined();
		},
	);

	it("Cancel closes a not-an-OAK-project modal, and it does not come back", async () => {
		const { user } = renderWelcome({ folders: ["/projects/notes"] });
		await user.click(await openFolder());
		const dialog = await screen.findByRole("dialog", {
			name: "notes is empty",
		});
		await user.click(
			within(dialog).getByRole("button", {
				name: welcomeStrings.notAProject.cancel,
			}),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("an unreadable folder: its modal offers Try again and Choose another folder, and no Create a project here", async () => {
		const { kinds, user } = renderWelcome({
			folders: ["/projects/locked"],
			prepare: (b) => b.projectFs("/projects/locked").setUnreadable(""),
		});
		await user.click(await openFolder());
		const dialog = await screen.findByRole("dialog", {
			name: "The app cannot read locked",
		});
		expect(
			within(dialog).queryByRole("button", {
				name: welcomeStrings.notAProject.createHere,
			}),
		).toBeNull();
		const chooseAnother = within(dialog).getByRole("button", {
			name: welcomeStrings.notAProject.chooseAnother,
		});
		expect(chooseAnother.getAttribute("data-variant")).toBe("primary");
		await user.click(
			within(dialog).getByRole("button", {
				name: welcomeStrings.notAProject.tryAgain,
			}),
		);
		// Try again opens the same folder again, with no folder dialog: still unreadable, the modal is back.
		await waitFor(() =>
			expect(kinds().filter((kind) => kind === "project.open")).toHaveLength(2),
		);
		expect(
			await screen.findByRole("dialog", { name: "The app cannot read locked" }),
		).toBeTruthy();
	});

	it("shows the opening job inline after one second, with Stop, which stops it", async () => {
		const { clock, mock, user } = renderWelcome({
			recentProjects: [TRIAGE],
			launcherScript: machine({
				[`${MOCK_PROJECT_ROOT}/.venv/bin/python`]: { hang: true },
			}),
		});
		await user.click(
			await screen.findByRole("button", { name: "Open support-triage" }),
		);
		await waitFor(() =>
			expect(
				mock()
					.jobs.list()
					.find((job) => job.kind === "project.open")?.progress?.step,
			).toBe(2),
		);
		// Under a second: nothing shows yet.
		expect(
			screen.queryByRole("region", { name: "Opening support-triage" }),
		).toBeNull();
		await act(() => clock.advance(1000));
		const job = await screen.findByRole(
			"region",
			{ name: "Opening support-triage" },
			{ timeout: 2500 },
		);
		expect(job.textContent).toContain("Finding the OAK version");
		await user.click(within(job).getByRole("button", { name: "Stop" }));
		await waitFor(() =>
			expect(
				mock()
					.jobs.list()
					.find((j) => j.kind === "project.open")?.state,
			).toBe("cancelled"),
		);
		expect(await current(mock())).toBeUndefined();
	});
});

describe("WelcomeScreen: the keyboard", () => {
	it("reaches every action in reading order: the actions, the recent rows, then the toolchain card", async () => {
		const { checked, user } = renderWelcome({
			recentProjects: [TRIAGE],
			launcherScript: machine({ uv: { notFound: true } }),
		});
		await checked();
		await screen.findAllByRole("link", { name: "How to install uv" });
		const banner = screen.getByRole("alert");
		const order = [
			within(banner).getByRole("link", { name: "How to install uv" }),
			screen.getByRole("button", { name: welcomeStrings.openFolder }),
			screen.getByRole("button", { name: "Open support-triage" }),
			screen.getByRole("button", { name: "Recheck" }),
		];
		await user.tab();
		const seen: Element[] = [];
		for (let i = 0; i < 40 && seen.length < order.length; i++) {
			const active = document.activeElement;
			if (
				active &&
				order.includes(active as HTMLElement) &&
				!seen.includes(active)
			)
				seen.push(active);
			await user.tab();
		}
		expect(seen).toEqual(order);
	});
});
