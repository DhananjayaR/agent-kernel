// Opening a project, the step every end-to-end test that needs the shell starts with (P2 Task 12): the app starts at
// Welcome with no project open, and the shell shows only once one is. Shared by the browser spec (the mock, whose
// folder dialog, `project.chooseFolder`, answers its support-triage fixture) and the Electron spec (whose folder
// dialog the test answers first with a temporary copy of the fixture: electron.spec.ts, `chooseFixtureFolder`). Not
// a spec itself. The words are the app's copy, not imported: the renderer's source is not loaded into the runner.
//
// P2 Task 16 adds the checks both specs make of the P2 screens: Welcome's toolchain check and its commands, the
// status bar's version item and popover for support-triage with an environment that has OAK 0.10.2 installed (the
// mock's fixture interpreter, or the Electron spec's stub one: both answer 0.10.2, Python 3.12.8 and the
// openai, langgraph and adk frameworks), and the Commands panel's detection and opening commands. The stub tools on
// the Electron side answer the same versions as the mock's (python3.12 3.12.8, uv 0.8.4, git 2.45.2).
import { expect, type Locator, type Page } from "@playwright/test";

/** The fixtures a test may open: ak-studio/fixtures/<name>. */
export type FixtureName =
	| "support-triage"
	| "older-minor"
	| "no-environment"
	| "not-oak";

/** Opening reads the folder and finds its OAK version: a few commands, so it can take a few seconds when loaded. */
export const OPEN_TIMEOUT = 20_000;

/** The shell's tab list: it shows once a project is open. */
export const shellTabs = (page: Page) =>
	page.getByRole("tablist", { name: "Project views" });

/**
 * Opens `name` from Welcome's recent list (the row's name, "Open {name}"), with no folder dialog, and waits for the
 * shell with the project in the project switcher.
 */
export async function openRecentProject(
	page: Page,
	name: FixtureName,
): Promise<void> {
	await page.getByRole("button", { name: `Open ${name}`, exact: true }).click();
	await expect(shellTabs(page)).toBeVisible({ timeout: OPEN_TIMEOUT });
	await expect(
		page.getByRole("banner").getByRole("button", { name, exact: true }),
	).toBeVisible();
}

/**
 * Presses "Open folder" on Welcome and waits for the shell, with the project `name` in the project switcher. The
 * folder dialog must already have its answer (the browser's mock always answers support-triage).
 */
export async function openFixtureProject(
	page: Page,
	name: FixtureName,
): Promise<void> {
	await page.getByRole("button", { name: "Open folder" }).click();
	await expect(shellTabs(page)).toBeVisible({ timeout: OPEN_TIMEOUT });
	await expect(
		page.getByRole("banner").getByRole("button", { name, exact: true }),
	).toBeVisible();
}

/** The status bar (the shell's contentinfo landmark). */
export const statusBar = (page: Page) => page.getByRole("contentinfo");

/** The status bar's OAK version item: a button named for what it shows ("OAK 0.10.2", "OAK 0.9.3 read-only"). */
export const versionItem = (page: Page) =>
	statusBar(page).getByRole("button", { name: /^OAK / });

/** `text` as a regular expression that matches it literally. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A row of Welcome's "This computer" card, by the tool's name as the card shows it. */
export const toolRow = (page: Page, tool: string) =>
	page
		.getByRole("main")
		.getByRole("listitem")
		.filter({ has: page.getByText(tool, { exact: true }) });

/** The version commands the toolchain check runs for the tools it finds (by `program arguments`). */
export const DETECTION_COMMANDS = [
	"python3.12 --version",
	"uv --version",
	"git --version",
] as const;

/** A command in a Commands list, by its command line (the row's code). */
export const commandOption = (list: Locator, command: string | RegExp) =>
	list
		.getByRole("option")
		.filter({ has: list.page().locator("code").getByText(command) });

/**
 * Welcome with no recent project: "Open a project" with "No projects yet", and the toolchain check's answers for the
 * required tools and git (found, with their versions). Then "Show commands" opens the Commands dialog on the
 * check's job, listing each detection command; the dialog closes again.
 */
export async function checkWelcomeToolchain(page: Page): Promise<void> {
	const main = page.getByRole("main");
	await expect(
		main.getByRole("heading", { name: "Open a project", level: 2 }),
	).toBeVisible();
	await expect(
		main.getByRole("heading", { name: "No projects yet", level: 3 }),
	).toBeVisible();
	await expect(
		main.getByRole("heading", { name: "This computer", level: 2 }),
	).toBeVisible();
	for (const [tool, version] of [
		["Python 3.12 or 3.13", "3.12.8"],
		["uv", "0.8.4"],
		["git", "2.45.2"],
	] as const) {
		const row = toolRow(page, tool);
		await expect(row, tool).toHaveText(
			new RegExp(`${literal(version)}\\s*Found$`),
			{ timeout: OPEN_TIMEOUT },
		);
	}
	await main.getByRole("button", { name: "Show commands" }).click();
	const dialog = page.getByRole("dialog", { name: "Commands" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole("grid", { name: "Filters" })).toContainText(
		"Job: Check the toolchain",
	);
	const list = dialog.getByRole("listbox", { name: "Commands" });
	for (const command of DETECTION_COMMANDS)
		await expect(commandOption(list, command), command).toContainText("Exit 0");
	// No python3.13 on either side: its search reads "Not found", never "Ended by a signal".
	await expect(commandOption(list, "python3.13 --version")).toContainText(
		"Not found",
	);
	await expect(list.getByText("Ended by a signal")).toHaveCount(0);
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
}

/**
 * The open support-triage with OAK 0.10.2 installed in its environment: the status bar says "Python environment
 * ready" and "OAK 0.10.2", and the version popover gives the source ("Installed in .venv"), the Python version and
 * the frameworks found. The popover closes again.
 */
export async function checkInstalledVersion(page: Page): Promise<void> {
	await expect(statusBar(page)).toContainText("Python environment ready", {
		timeout: OPEN_TIMEOUT,
	});
	await expect(versionItem(page)).toHaveAccessibleName("OAK 0.10.2");
	await versionItem(page).click();
	const popover = page.getByRole("dialog", { name: "OAK 0.10.2" });
	await expect(popover).toBeVisible();
	await expect(definition(popover, "Source")).toHaveText("Installed in .venv");
	await expect(definition(popover, "Python")).toHaveText("3.12.8 (.venv)");
	for (const framework of FRAMEWORKS)
		await expect(definition(popover, "Frameworks")).toContainText(framework);
	await page.keyboard.press("Escape");
	await expect(popover).toBeHidden();
}

/** The frameworks the environment has (openai, langgraph and adk), as the popover names them. */
const FRAMEWORKS = ["OpenAI Agents SDK", "LangGraph", "Google ADK"] as const;

/** The definition that follows term `term` in a description list inside `scope`. */
export const definition = (scope: Locator, term: string) =>
	scope
		.getByRole("term")
		.filter({ hasText: new RegExp(`^${literal(term)}$`) })
		.locator("xpath=following-sibling::*[1]");

/**
 * The bottom panel's Commands view, opened: the toolchain check's detection commands and the opening's version
 * probe (the project's own interpreter, `.venv/bin/python -I -c ...`), each ended with exit 0. Answers the list.
 */
export async function checkOpeningCommands(page: Page): Promise<Locator> {
	await page
		.getByRole("region", { name: "Panel" })
		.getByRole("tab", { name: "Commands" })
		.click();
	const list = page
		.getByRole("tabpanel", { name: "Commands" })
		.getByRole("listbox", { name: "Commands" });
	for (const command of DETECTION_COMMANDS)
		await expect(commandOption(list, command), command).toContainText("Exit 0");
	await expect(commandOption(list, PROBE_COMMAND).first()).toContainText(
		"Exit 0",
	);
	return list;
}

/** The version probe's command line: the project's own interpreter with `-I -c` and the script. */
export const PROBE_COMMAND = /\/\.venv\/bin\/python -I -c /;
