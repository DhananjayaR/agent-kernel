// Opening a project, the step every end-to-end test that needs the shell starts with (P2 Task 12): the app starts at
// Welcome with no project open, and the shell shows only once one is. Shared by the browser spec (the mock, whose
// folder dialog, `project.chooseFolder`, answers its support-triage fixture) and the Electron spec (whose folder
// dialog the test answers first with a temporary copy of the fixture: electron.spec.ts, `chooseFixtureFolder`). Not
// a spec itself. The words are the app's copy, not imported: the renderer's source is not loaded into the runner.
import { expect, type Page } from "@playwright/test";

/** The fixtures a test may open: ak-studio/fixtures/<name>. */
export type FixtureName = "support-triage" | "older-minor" | "no-environment";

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
