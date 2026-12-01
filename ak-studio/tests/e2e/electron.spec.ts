// Electron end-to-end tests: the built, unpackaged app (apps/desktop/out/, from `pnpm build:e2e`) with the real main
// process. Started with AK_STUDIO_TEST_HOOKS=1 so main exposes its test hooks (the request gate's counter, and the
// test job kind that survives quit), and with a fresh --user-data-dir per test. Production and packaged builds have
// no hooks, and packaged builds lack the --inspect support Playwright needs. Main's native dialogs are stubbed in
// every test (stubDialogs). The About slice (P1b Task 18) runs here through every shape, as in the browser, plus
// what only the real main process has: reattach after a reload, the quit rule, a crash's interrupted job, and the
// 10,000-line burst's frame times.
//
// P2 (Task 12; ruling 21): the app starts at Welcome, so withStudio opens support-triage first, by default, through
// "Open folder": the stubbed folder dialog answers a temporary copy of the fixture (a folder named for it, in a
// temporary folder the test owns and removes). The app is launched with PATH set to a folder of stub tools only
// (tests/e2e/stubs/bin) and HOME to a temporary folder, so no real tool, no ~/.local/bin and no real `uv python find`
// can answer.
//
// P2 Task 16 adds the P2 cases: Welcome and the toolchain check, each fixture's version state, the not-an-OAK-project
// modals, a missing required tool (launched with a stub left off PATH), the recent list after a relaunch, and what
// only the real main process has: the version item following a change to pyproject.toml on disk, Stop on a hanging
// command, a 10,000-line burst in the Commands panel, and closing a project with a job running. Projects with an
// environment get a stub interpreter (tests/e2e/stubs/interpreters, shell scripts) at `.venv/bin/python` in their
// copy; the hang and the burst are stub interpreters too, run by a re-read of the version.
import {
	copyFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
	type ElectronApplication,
	_electron as electron,
	expect,
	type Locator,
	type Page,
	test,
} from "@playwright/test";
import {
	checkInfo,
	checkJobApproved,
	checkJobCancelled,
	checkJobDenied,
	checkNoteStaleWrite,
	checkPaletteRunsDemoJob,
	checkTicker,
	newestJob,
	openAbout,
	STEP_TIMEOUT,
	section,
} from "./aboutSteps";
import {
	checkInstalledVersion,
	checkOpeningCommands,
	checkWelcomeToolchain,
	commandOption,
	definition,
	type FixtureName,
	OPEN_TIMEOUT,
	openFixtureProject,
	openRecentProject,
	PROBE_COMMAND,
	shellTabs,
	statusBar,
	toolRow,
	versionItem,
} from "./projectSteps";

/** Main's test hooks (apps/desktop/src/main/index.ts, StudioTestHooks). */
interface StudioTestHooks {
	cancelledRequestCount(): number;
	cancelledRequestUrls(): readonly string[];
	startSurvivingJob(): string;
	finishSurvivingJobs(): void;
	startProjectJob(): Promise<string>;
	jobState(jobId: string): string | undefined;
}
type WithHooks = { __akStudioTestHooks?: StudioTestHooks };

interface Studio {
	app: ElectronApplication;
	page: Page;
}

/** The e2e folder (tests/e2e), where the stub tools are. */
const e2eDir = () => test.info().project.testDir;

/** The stub tools (tests/e2e/stubs/bin): python3.12, uv and git. */
type StubTool = "python3.12" | "uv" | "git";

/**
 * The PATH the app is launched with: the stub tools' folder, or (when `leaveOut` names some) a folder of the others
 * made in the data folder, so a required tool can be missing.
 */
function stubPath(userDataDir: string, leaveOut: readonly StubTool[]): string {
	const stubs = join(e2eDir(), "stubs/bin");
	if (leaveOut.length === 0) return stubs;
	const bin = join(userDataDir, "stub-bin");
	mkdirSync(bin, { recursive: true });
	for (const tool of readdirSync(stubs))
		if (!leaveOut.includes(tool as StubTool))
			copyFileSync(join(stubs, tool), join(bin, tool));
	return bin;
}

/**
 * Launches the built app with test hooks on, on `userDataDir`; the caller closes it (or kills it). `leaveOut` names
 * stub tools left off its PATH.
 */
async function launchStudio(
	userDataDir: string,
	leaveOut: readonly StubTool[] = [],
): Promise<Studio> {
	const desktopDir = resolve(test.info().project.testDir, "../../apps/desktop");
	const mainEntry = join(desktopDir, "out/main/index.js");
	if (!existsSync(mainEntry)) {
		throw new Error(
			`${mainEntry} is missing: run \`pnpm build:e2e\` first (pnpm test:e2e does)`,
		);
	}
	// The `electron` package's main export is the path of the binary it downloaded.
	const executablePath = createRequire(join(desktopDir, "package.json"))(
		"electron",
	) as string;
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value !== undefined && key !== "ELECTRON_RENDERER_URL")
			env[key] = value;
	}
	env.AK_STUDIO_TEST_HOOKS = "1";
	// Ruling 21's launch environment: only the stub tools on PATH, and a home folder of the test's own (inside the
	// data folder, so it goes with it).
	env.PATH = stubPath(userDataDir, leaveOut);
	env.HOME = join(userDataDir, "home");
	mkdirSync(env.HOME, { recursive: true });
	const app = await electron.launch({
		executablePath,
		args: [desktopDir, `--user-data-dir=${userDataDir}`],
		cwd: desktopDir,
		env,
		// No emulation (null is Playwright's "no override"): prefers-color-scheme comes from Electron's
		// nativeTheme, which follows the stored preference.
		colorScheme: null,
	});
	try {
		await stubDialogs(app);
		return { app, page: await app.firstWindow() };
	} catch (err) {
		// The caller never gets the app: close it here, so it does not outlive its data folder.
		await app.close().catch(() => {});
		throw err;
	}
}

/**
 * Launches the built app, opens a project (support-triage unless `open` names another, or is false), runs `body`,
 * then closes the app. With no `userDataDir` it uses a fresh data folder and removes it afterwards, even if the
 * launch, the body or `app.close()` throws; removal retries, since on Windows the app's child processes can hold
 * files for a moment after close. A caller that passes `userDataDir` (a restart test) owns the folder; so does one
 * that passes `projectsDir`, the folder the fixture copies are made in (a restart test that reopens the same copy).
 * `environment` adds a stub interpreter to the copy (addInterpreter); `leaveOut` launches without some stub tools.
 * Main's native dialogs are stubbed (stubDialogs). After the body, while the app still runs, no dialog may have come
 * that the test did not queue an answer for, and no queued answer may be left unused (a test that expected a dialog
 * that never came): either fails the test. Teardown's own quit questions (a test that leaves a job running or a note
 * unsaved) come after that check, and the stub lets that quit go on.
 */
async function withStudio(
	body: (studio: Studio & { projectsDir: string }) => Promise<void>,
	options: {
		userDataDir?: string;
		projectsDir?: string;
		open?: FixtureName | false;
		environment?: Interpreter;
		leaveOut?: readonly StubTool[];
	} = {},
) {
	const ownFolder = options.userDataDir === undefined;
	const ownProjects = options.projectsDir === undefined;
	let userDataDir = options.userDataDir;
	let projectsDir = options.projectsDir;
	let studio: Studio | undefined;
	try {
		userDataDir ??= mkdtempSync(join(tmpdir(), "ak-studio-e2e-"));
		projectsDir ??= mkdtempSync(join(tmpdir(), "ak-studio-e2e-projects-"));
		studio = await launchStudio(userDataDir, options.leaveOut);
		const open = options.open ?? "support-triage";
		if (open !== false)
			await openProject(studio, open, projectsDir, options.environment);
		await body({ ...studio, projectsDir });
		if (studio.app.process().exitCode === null)
			await expectOnlyQueuedDialogs(studio.app);
	} finally {
		try {
			await studio?.app.close();
		} finally {
			if (ownFolder && userDataDir) removeFolder(userDataDir);
			if (ownProjects && projectsDir) removeFolder(projectsDir);
		}
	}
}

/**
 * Opens fixture `name` from Welcome: a copy of ak-studio/fixtures/<name> in `projectsDir` (made once, so a relaunch
 * reopens the same folder), answered by the stubbed folder dialog, then "Open folder" (projectSteps.ts). With
 * `environment`, the copy gets that stub interpreter first.
 */
async function openProject(
	studio: Studio,
	name: FixtureName,
	projectsDir: string,
	environment?: Interpreter,
): Promise<void> {
	const copy = fixtureCopy(projectsDir, name);
	if (environment !== undefined) addInterpreter(copy, environment);
	await chooseFixtureFolder(studio.app, copy);
	await openFixtureProject(studio.page, name);
}

/** A copy of ak-studio/fixtures/<name> in `projectsDir`, made the first time it is asked for. */
function fixtureCopy(projectsDir: string, name: string): string {
	const copy = join(projectsDir, name);
	if (!existsSync(copy))
		cpSync(resolve(e2eDir(), "../../fixtures", name), copy, {
			recursive: true,
		});
	return copy;
}

/**
 * The stub project interpreters (tests/e2e/stubs/interpreters, shell scripts): `python` answers the version probe
 * (agentkernel 0.10.2 installed), `python-hang` waits until stopped, `python-burst` writes 10,000 lines and then
 * answers.
 */
type Interpreter = "python" | "python-hang" | "python-burst";

/** Puts stub interpreter `which` at `<project>/.venv/bin/python` (replacing one already there). */
function addInterpreter(project: string, which: Interpreter): void {
	const bin = join(project, ".venv/bin");
	mkdirSync(bin, { recursive: true });
	copyFileSync(
		join(e2eDir(), "stubs/interpreters", which),
		join(bin, "python"),
	);
}

/** A native message box main showed, as the stub recorded it. */
interface DialogCall {
	message: string;
	buttons: string[];
	answer: string;
	/** The test queued this answer (answerDialogs); false: the stub answered a dialog no test asked for. */
	queued: boolean;
}
type WithDialogStub = {
	__dialogCalls?: DialogCall[];
	__dialogAnswers?: string[];
	/** The folders the folder dialog answers next, in order (chooseFixtureFolder). */
	__folderAnswers?: string[];
	/** Folder dialogs that came with no folder queued (answered as cancelled). */
	__unexpectedFolderDialogs?: number;
};

/**
 * Replaces main's native message boxes (the quit and unload prompts, P1b ruling 11) with a stub that records each
 * call and answers by button label: the next label queued with `answerDialogs`, else (recorded as not queued, which
 * withStudio fails) the one that lets the quit or unload go on. The folder dialog (`project.chooseFolder`) answers
 * the next folder queued with `chooseFixtureFolder`, else cancels (counted, which withStudio fails). A real dialog
 * would wait for a person and hang the test.
 */
async function stubDialogs(app: ElectronApplication): Promise<void> {
	await app.evaluate(({ dialog }) => {
		const g = globalThis as WithDialogStub;
		g.__dialogCalls = [];
		g.__dialogAnswers = [];
		g.__folderAnswers = [];
		g.__unexpectedFolderDialogs = 0;
		const goOn = [
			"Quit without saving",
			"Cancel jobs and quit",
			"Quit anyway",
			"Leave",
		];
		type Options = { message: string; buttons?: string[]; cancelId?: number };
		const answer = (first: unknown, second?: unknown): number => {
			const options = (second ?? first) as Options;
			const buttons = options.buttons ?? [];
			const queued = g.__dialogAnswers?.shift();
			const wanted = queued ?? buttons.find((label) => goOn.includes(label));
			const index = wanted === undefined ? -1 : buttons.indexOf(wanted);
			const chosen = index >= 0 ? index : (options.cancelId ?? 0);
			g.__dialogCalls?.push({
				message: options.message,
				buttons,
				answer: buttons[chosen] ?? "",
				queued: queued !== undefined,
			});
			return chosen;
		};
		const stub = dialog as unknown as {
			showMessageBox: (a: unknown, b?: unknown) => Promise<unknown>;
			showMessageBoxSync: (a: unknown, b?: unknown) => number;
			showOpenDialog: (a: unknown, b?: unknown) => Promise<unknown>;
		};
		stub.showOpenDialog = async () => {
			const folder = g.__folderAnswers?.shift();
			if (folder === undefined) {
				g.__unexpectedFolderDialogs = (g.__unexpectedFolderDialogs ?? 0) + 1;
				return { canceled: true, filePaths: [] };
			}
			return { canceled: false, filePaths: [folder] };
		};
		stub.showMessageBox = async (a, b) => ({
			response: answer(a, b),
			checkboxChecked: false,
		});
		stub.showMessageBoxSync = (a, b) => answer(a, b);
	});
}

/** Queues the labels the stubbed dialogs answer next, in order. */
function answerDialogs(app: ElectronApplication, labels: string[]) {
	return app.evaluate((_electron, queued) => {
		(globalThis as WithDialogStub).__dialogAnswers = [...queued];
	}, labels);
}

/** Queues the folder the stubbed folder dialog answers next. */
function chooseFixtureFolder(app: ElectronApplication, folder: string) {
	return app.evaluate((_electron, path) => {
		(globalThis as WithDialogStub).__folderAnswers?.push(path);
	}, folder);
}

/** The dialogs main has shown so far. */
function dialogCalls(app: ElectronApplication): Promise<DialogCall[]> {
	return app.evaluate(() => [
		...((globalThis as WithDialogStub).__dialogCalls ?? []),
	]);
}

/** No dialog came that the test did not queue an answer for, and no queued answer is left unused. */
async function expectOnlyQueuedDialogs(
	app: ElectronApplication,
): Promise<void> {
	const { calls, left, folders, unexpectedFolders } = await app.evaluate(() => {
		const g = globalThis as WithDialogStub;
		return {
			calls: [...(g.__dialogCalls ?? [])],
			left: [...(g.__dialogAnswers ?? [])],
			folders: [...(g.__folderAnswers ?? [])],
			unexpectedFolders: g.__unexpectedFolderDialogs ?? 0,
		};
	});
	expect(
		calls.filter((call) => !call.queued),
		"dialogs the test did not expect",
	).toEqual([]);
	expect(left, "queued answers no dialog used").toEqual([]);
	expect(unexpectedFolders, "folder dialogs the test did not expect").toBe(0);
	expect(folders, "queued folders no dialog used").toEqual([]);
}

function removeFolder(dir: string): void {
	rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/**
 * A data folder shared by several launches (a restart), and a folder for the fixture copies they open (so a relaunch
 * reopens the same project), both removed afterwards.
 */
async function withDataFolder(
	body: (dir: string, projectsDir: string) => Promise<void>,
) {
	const dir = mkdtempSync(join(tmpdir(), "ak-studio-e2e-"));
	const projectsDir = mkdtempSync(join(tmpdir(), "ak-studio-e2e-projects-"));
	try {
		await body(dir, projectsDir);
	} finally {
		removeFolder(dir);
		removeFolder(projectsDir);
	}
}

/** The stored preferences (apps/desktop/src/main/services/AppService.ts, PREFERENCES_FILE). */
function readPreferences(dir: string): unknown {
	try {
		return JSON.parse(readFileSync(join(dir, "preferences.json"), "utf8"));
	} catch {
		return undefined;
	}
}

/** The Studio's version in the status bar. */
const appVersion = (page: Page) =>
	page.locator('[data-slot="app-version-number"]');

/** Opens settings and picks a theme there (the settings modal's segmented control). */
async function chooseTheme(page: Page, theme: "System" | "Dark" | "Light") {
	const dialog = page.getByRole("dialog", { name: "Settings" });
	if (!(await dialog.isVisible()))
		await page.getByRole("button", { name: "Settings" }).click();
	await dialog.getByRole("radio", { name: theme }).click();
	await expect(dialog.getByRole("radio", { name: theme })).toBeChecked();
}

/** The request gate's cancelled-request counter and newest URLs, read in main. */
function cancelledRequests(
	app: ElectronApplication,
): Promise<{ count: number; urls: readonly string[] }> {
	return app.evaluate(() => {
		const hooks = (globalThis as WithHooks).__akStudioTestHooks;
		if (!hooks)
			throw new Error(
				"test hooks missing: built with `pnpm build:e2e`, started with AK_STUDIO_TEST_HOOKS=1?",
			);
		return {
			count: hooks.cancelledRequestCount(),
			urls: hooks.cancelledRequestUrls(),
		};
	});
}

test("built app starts and shows the shell with the version from the real main process", async () => {
	await withStudio(async ({ app, page }) => {
		const main = await app.evaluate(({ app }) => app.getVersion());
		// The real version (the mock would say 0.0.0-mock), so the renderer is on the IPC bridge.
		await expect(appVersion(page)).toHaveText(main);
		expect(page.url()).toBe("app://studio/#/canvas");
		// Ruling 21's launch environment reached main: only the stub tools on PATH, and a temporary home folder.
		const env = await app.evaluate(() => ({
			path: process.env.PATH,
			home: process.env.HOME,
		}));
		expect(env.path).toBe(join(e2eDir(), "stubs/bin"));
		expect(env.home).toMatch(/ak-studio-e2e-[^/]+\/home$/);
		// The project opened from Welcome is in the project switcher.
		await expect(
			page.getByRole("banner").getByRole("button", { name: "support-triage" }),
		).toBeVisible();
		// The full name: the window title, and the app name (unpackaged builds add "(dev)").
		await expect(page).toHaveTitle("Open Agent Kernel Studio");
		expect(
			await app.evaluate(({ app, BrowserWindow }) => [
				app.getName(),
				BrowserWindow.getAllWindows()[0]?.getTitle(),
			]),
		).toEqual(["Open Agent Kernel Studio (dev)", "Open Agent Kernel Studio"]);
		await expect(page.getByRole("banner")).toBeVisible();
		await expect(page.getByRole("group", { name: "Local run" })).toHaveText(
			"No project to run",
		);
		await expect(page.locator('[data-slot="deploy-status"]')).toHaveText(
			"Deployment: Not deployed",
		);
		await expect(page.getByRole("region", { name: "Panel" })).toBeVisible();
	});
});

test("the OAK mark loads from app:// under the production CSP, with no network request", async () => {
	await withStudio(async ({ app, page }) => {
		const mark = page
			.getByRole("banner")
			.getByRole("img", { name: "OAK Studio" });
		await expect(mark).toBeVisible();
		await expect
			.poll(() => mark.evaluate((img: HTMLImageElement) => img.naturalWidth))
			.toBeGreaterThan(0);
		const src = await mark.evaluate((img: HTMLImageElement) => img.currentSrc);
		expect(src).toMatch(
			/^app:\/\/studio\/assets\/oak-mark-orange-[\w-]+\.svg$/,
		);
		expect(await mark.boundingBox()).toMatchObject({ width: 20, height: 20 });
		expect((await cancelledRequests(app)).count).toBe(0);
	});
});

test("each tab opens its empty state, naming the phase that fills it", async () => {
	await withStudio(async ({ page }) => {
		const tabs = [
			["Canvas", "canvas", /P3/],
			["Code", "code", /P3/],
			["Config", "config", /P3/],
			["Test & trace", "test-trace", /P8.*P9/],
			["Deploy", "deploy", /P10/],
		] as const;
		// The five product tabs, then About's temporary one (development and e2e builds only; it goes with the About feature in P8).
		await expect(
			page.getByRole("tablist", { name: "Project views" }).getByRole("tab"),
		).toHaveText([...tabs.map(([name]) => name), "About"]);
		for (const [name, path, phase] of tabs) {
			await page.getByRole("tab", { name }).click();
			expect(page.url()).toBe(`app://studio/#/${path}`);
			const panel = page.getByRole("tabpanel", { name });
			await expect(
				panel.getByRole("heading", { name, level: 2 }),
			).toBeVisible();
			await expect(panel).toContainText(phase);
		}
	});
});

test("the theme switches from the settings modal and reaches the main process", async () => {
	await withStudio(async ({ app, page }) => {
		const html = page.locator("html");
		await expect(appVersion(page)).not.toBeEmpty();
		for (const theme of ["Dark", "Light"] as const) {
			await chooseTheme(page, theme);
			const value = theme.toLowerCase();
			await expect(html).toHaveAttribute("data-theme", value);
			const native = await app.evaluate(({ BrowserWindow, nativeTheme }) => ({
				source: nativeTheme.themeSource,
				dark: nativeTheme.shouldUseDarkColors,
				background: BrowserWindow.getAllWindows()[0]
					?.getBackgroundColor()
					.toLowerCase(),
			}));
			expect(native).toEqual({
				source: value,
				dark: value === "dark",
				background: value === "dark" ? "#011428" : "#ffffff",
			});
		}
	});
});

// The window's background before the renderer paints (no white flash): the stored theme's surface colour, read
// from a preferences file written before the launch. `system` follows the OS (nativeTheme).
test("the window opens with the stored theme's background colour", async () => {
	for (const theme of ["dark", "light", "system"] as const) {
		await withDataFolder(async (dir) => {
			mkdirSync(dir, { recursive: true });
			writeFileSync(join(dir, "preferences.json"), JSON.stringify({ theme }));
			await withStudio(
				async ({ app }) => {
					const window = await app.evaluate(
						({ BrowserWindow, nativeTheme }) => ({
							background: BrowserWindow.getAllWindows()[0]
								?.getBackgroundColor()
								.toLowerCase(),
							dark: nativeTheme.shouldUseDarkColors,
						}),
					);
					const dark = theme === "system" ? window.dark : theme === "dark";
					expect(window.background).toBe(dark ? "#011428" : "#ffffff");
				},
				// The window's background needs no project open.
				{ userDataDir: dir, open: false },
			);
		});
	}
});

test("the bottom panel's open state and height persist across a restart", async () => {
	await withDataFolder(async (dir) => {
		await withStudio(
			async ({ page }) => {
				const panel = page.locator('[data-panel][id="bottom-panel"]');
				await expect(panel).toHaveJSProperty("offsetHeight", 240);
				// Taller from the keyboard (the handle's window splitter keys), then hidden with its toggle.
				await page.getByRole("separator", { name: "Resize the panel" }).focus();
				await page.keyboard.press("ArrowUp");
				await expect
					.poll(() => readPreferences(dir))
					.toMatchObject({ layout: { bottomPanel: { open: true } } });
				const stored = readPreferences(dir) as {
					layout: { bottomPanel: { height: number } };
				};
				expect(stored.layout.bottomPanel.height).toBeGreaterThan(240);
				await page.getByRole("button", { name: "Hide the panel" }).click();
				// Wait for the write before quitting, or it races the close.
				await expect
					.poll(() => readPreferences(dir))
					.toMatchObject({ layout: { bottomPanel: { open: false } } });
			},
			{ userDataDir: dir },
		);
		const { height } = (
			readPreferences(dir) as { layout: { bottomPanel: { height: number } } }
		).layout.bottomPanel;
		await withStudio(
			async ({ page }) => {
				const panel = page.locator('[data-panel][id="bottom-panel"]');
				const show = page.getByRole("button", { name: "Show the panel" });
				await expect(show).toBeVisible();
				await expect(panel).toHaveJSProperty("offsetHeight", 48);
				await show.click();
				await expect
					.poll(() => panel.evaluate((el) => el.getBoundingClientRect().height))
					.toBeCloseTo(height, 0);
			},
			{ userDataDir: dir },
		);
	});
});

// Mod+J through Electron's own key handling: Cmd on macOS (the CI runner), Ctrl elsewhere. The native menu has no
// accelerator on it, so the press reaches the page's one shortcut listener (P1b Task 9 review, minor 10).
test("Mod+J hides and shows the bottom panel, and the toggle names the platform's shortcut", async () => {
	await withStudio(async ({ page }) => {
		const panel = page.locator('[data-panel][id="bottom-panel"]');
		await expect(panel).toHaveJSProperty("offsetHeight", 240);
		await page.keyboard.press("ControlOrMeta+j");
		await expect(panel).toHaveJSProperty("offsetHeight", 48);
		const show = page.getByRole("button", { name: "Show the panel" });
		await expect(show).toHaveAttribute(
			"aria-keyshortcuts",
			process.platform === "darwin" ? "Meta+J" : "Control+J",
		);
		await page.keyboard.press("ControlOrMeta+j");
		await expect(panel).toHaveJSProperty("offsetHeight", 240);
	});
});

test("holds at 1100 px: the top bar in one row (compact, with the window controls), no horizontal scroll", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		await app.evaluate(({ BrowserWindow }) => {
			BrowserWindow.getAllWindows()[0]?.setContentSize(1100, 720);
		});
		// Polled: the resize reaches the page, then the top bar measures itself again.
		await expect
			.poll(() =>
				page.evaluate(() => {
					const bar = document.querySelector(
						'[data-slot="top-bar"]',
					) as HTMLElement;
					return {
						innerWidth: window.innerWidth,
						scrollWidth: document.documentElement.scrollWidth,
						barHeight: bar.getBoundingClientRect().height,
						barScroll: bar.scrollWidth - bar.clientWidth,
						compact: bar.hasAttribute("data-compact"),
					};
				}),
			)
			.toEqual({
				innerWidth: 1100,
				scrollWidth: 1100,
				barHeight: 48,
				barScroll: 0,
				compact: true,
			});
	});
});

// The custom window chrome: no system title bar or menu (Linux and Windows draw the controls in the top bar),
// Maximise and Restore work through the bridge, and the button's name follows. Close and Minimise are not driven
// here: a closed window ends the test's app, and a minimised one is not reliable on a headless or nested display
// (covered by the WindowService unit tests).
test("the window is frameless and its Maximise and Restore buttons work", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		// No frame: the window and its content have the same bounds, and no menu bar shows.
		const frame = await app.evaluate(({ BrowserWindow }) => {
			const win = BrowserWindow.getAllWindows()[0];
			return {
				bounds: win?.getBounds(),
				content: win?.getContentBounds(),
				menuBar: win?.isMenuBarVisible(),
			};
		});
		if (process.platform !== "darwin") {
			expect(frame.content).toEqual(frame.bounds);
			expect(frame.menuBar).toBe(false);
		}
		const isMaximized = () =>
			app.evaluate(
				({ BrowserWindow }) =>
					BrowserWindow.getAllWindows()[0]?.isMaximized() ?? false,
			);
		expect(await isMaximized()).toBe(false);
		if (process.platform === "darwin") return; // macOS has the system's traffic lights, not ours.
		const controls = page.getByRole("group", { name: "Window controls" });
		await expect(controls).toBeVisible();
		await controls.getByRole("button", { name: "Maximise" }).click();
		await expect.poll(isMaximized).toBe(true);
		await controls.getByRole("button", { name: "Restore" }).click();
		await expect.poll(isMaximized).toBe(false);
		await expect(
			controls.getByRole("button", { name: "Maximise" }),
		).toBeVisible();
	});
});

// Closing the last window quits on Linux and Windows, and goes through the quit rule first (P1b ruling 11): with no
// job or session running, the rule lets it go on at once. The prompt for a running job is Task 18's test (the
// About job). macOS keeps its convention: closing the window does not quit.
test("closing the window with nothing running quits the app at once", async () => {
	test.skip(
		process.platform === "darwin",
		"macOS keeps the app open when its window closes",
	);
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		const exited = new Promise<number | null>((resolve) =>
			app.process().once("exit", (code) => resolve(code)),
		);
		const close = page
			.getByRole("group", { name: "Window controls" })
			.getByRole("button", { name: "Close" });
		// The page goes away with the window, so the click may not see its own end.
		await close.click().catch(() => {});
		expect(await exited).toBe(0);
	});
});

test("makes no network request (Chromium requests only; Node networking in main is not covered)", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		await chooseTheme(page, "Dark");
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
		// Fonts and the rest of the page have loaded.
		await page.evaluate(() => document.fonts.ready.then(() => undefined));
		// Read last, after everything the page does at start and on a theme switch.
		expect(await cancelledRequests(app)).toEqual({ count: 0, urls: [] });
	});
});

// A font the CSP blocks never reaches the request gate, so a zero count alone would not catch it: this test
// records `securitypolicyviolation` events from the first script on, and checks where the loaded faces' files are
// declared (their @font-face sources, resolved) and, when resource timing records them, where they were fetched.
test("uses the bundled fonts (UI, heading, mono), loaded from app:// with no CSP violation", async () => {
	await withStudio(async ({ app, page }) => {
		// The window loaded before the test could add a listener: add it as an init script, then load again.
		await page.addInitScript(() => {
			const w = window as unknown as { __cspViolations: string[] };
			w.__cspViolations = [];
			document.addEventListener("securitypolicyviolation", (event) => {
				w.__cspViolations.push(
					`${event.effectiveDirective} ${event.blockedURI}`,
				);
			});
		});
		// From the root (it redirects to `#/canvas`). Resource timing is not dependable here: in Electron 45 some
		// loads record no resource entry at all (not even the script's), so the sources come from the CSS.
		await page.goto("app://studio/");
		await expect(appVersion(page)).not.toBeEmpty();
		const fonts = await page.evaluate(async () => {
			// Each family token in the shell: body text (Inter), a tab's empty-state heading (Archivo), the
			// version number in the status bar (JetBrains Mono, tabular figures).
			const samples = {
				ui: document.querySelector("main"),
				heading: document.querySelector("main h2"),
				mono: document.querySelector('[data-slot="app-version-number"]'),
			};
			const used: Record<string, { family: string; numeric: string }> = {};
			const loaded: { family: string; status: string }[] = [];
			for (const [role, el] of Object.entries(samples)) {
				const style = el ? getComputedStyle(el) : null;
				used[role] = {
					family: style?.fontFamily ?? "",
					numeric: style?.fontVariantNumeric ?? "",
				};
				// The faces needed for that element's text, loaded (this waits for any load in progress).
				const family = style?.fontFamily.split(",")[0] ?? "";
				for (const face of await document.fonts.load(
					`16px ${family}`,
					el?.textContent ?? "",
				))
					loaded.push({ family: face.family, status: face.status });
			}
			await document.fonts.ready;
			// Where each loaded family's files are declared: the @font-face `src` URLs, resolved against their
			// stylesheet (the bundled CSS on app://).
			const families = new Set(loaded.map((face) => face.family));
			const sources: string[] = [];
			for (const sheet of document.styleSheets) {
				for (const rule of sheet.cssRules) {
					if (!(rule instanceof CSSFontFaceRule)) continue;
					const family = rule.style
						.getPropertyValue("font-family")
						.replace(/["']/g, "");
					if (!families.has(family)) continue;
					const src = rule.style.getPropertyValue("src");
					for (const m of src.matchAll(/url\(["']?([^"')]+)["']?\)/g))
						sources.push(new URL(m[1] ?? "", sheet.href ?? location.href).href);
				}
			}
			return {
				used,
				loaded,
				sources,
				files: performance
					.getEntriesByType("resource")
					.map((entry) => entry.name)
					.filter((name) => /\.woff2?$/.test(name)),
				violations: (window as unknown as { __cspViolations: string[] })
					.__cspViolations,
			};
		});
		expect(fonts.used.ui?.family).toMatch(/^"?Inter Variable"?,/);
		expect(fonts.used.heading?.family).toMatch(/^"?Archivo Variable"?,/);
		expect(fonts.used.mono?.family).toMatch(/^"?JetBrains Mono"?,/);
		expect(fonts.used.mono?.numeric).toBe("tabular-nums");
		expect(new Set(fonts.loaded.map((face) => face.family))).toEqual(
			new Set(["Inter Variable", "Archivo Variable", "JetBrains Mono"]),
		);
		for (const face of fonts.loaded) expect(face.status).toBe("loaded");
		// Every file the loaded faces can come from is a bundled asset on app://. Resource timing, when it records
		// the fetches (not on every load in Electron 45), must agree.
		for (const family of ["inter", "archivo", "jetbrains-mono"])
			expect(
				fonts.sources.some((src) => src.includes(`/assets/${family}-`)),
			).toBe(true);
		for (const file of [...fonts.sources, ...fonts.files]) {
			expect(file).toMatch(
				/^app:\/\/studio\/assets\/(inter|archivo|jetbrains-mono)-[^/]+\.woff2?$/,
			);
		}
		expect(fonts.violations).toEqual([]);
		expect(await cancelledRequests(app)).toEqual({ count: 0, urls: [] });
	});
});

test("the request gate counts a refused request (so a zero count means something)", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		const outcome = await app.evaluate(async ({ net }) => {
			try {
				await net.fetch("https://example.invalid/");
				return "completed";
			} catch {
				return "refused";
			}
		});
		expect(outcome).toBe("refused");
		expect(await cancelledRequests(app)).toEqual({
			count: 1,
			urls: ["https://example.invalid/"],
		});
	});
});

// ---- The About slice (P1b Task 18) on the real main process ----

/** Starts a job of main's test kind (testJobs.ts): it survives quit, so it blocks one until it finishes. */
function startSurvivingJob(app: ElectronApplication): Promise<string> {
	return app.evaluate(() => {
		const hooks = (globalThis as WithHooks).__akStudioTestHooks;
		if (!hooks) throw new Error("test hooks missing");
		return hooks.startSurvivingJob();
	});
}

/** Starts a job of main's project test kind on the open project (testJobs.ts): it asks before it is stopped. */
function startProjectJob(app: ElectronApplication): Promise<string> {
	return app.evaluate(() => {
		const hooks = (globalThis as WithHooks).__akStudioTestHooks;
		if (!hooks) throw new Error("test hooks missing");
		return hooks.startProjectJob();
	});
}

/** A job's state as main's JobService lists it (undefined once it is no longer listed). */
function jobState(
	app: ElectronApplication,
	jobId: string,
): Promise<string | undefined> {
	return app.evaluate(
		(_electron, id) =>
			(globalThis as WithHooks).__akStudioTestHooks?.jobState(id),
		jobId,
	);
}

function finishSurvivingJobs(app: ElectronApplication): Promise<void> {
	return app.evaluate(() => {
		(globalThis as WithHooks).__akStudioTestHooks?.finishSurvivingJobs();
	});
}

/** Asks main to quit (as the menu, Cmd+Q or the OS would): the quit rule decides. */
function requestQuit(app: ElectronApplication): Promise<void> {
	return app.evaluate(({ app }) => {
		app.quit();
	});
}

/** How the app's main process ended. */
interface Exit {
	code: number | null;
	signal: NodeJS.Signals | null;
}

/** Resolves once the app's main process has exited, with its code and signal. */
function exited(app: ElectronApplication): Promise<Exit> {
	const child = app.process();
	if (child.exitCode !== null || child.signalCode !== null)
		return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
	return new Promise((resolve) =>
		child.once("exit", (code, signal) => resolve({ code, signal })),
	);
}

/** A clean exit: code 0. */
const CLEAN_EXIT: Exit = { code: 0, signal: null };

/** Starts the demo job on the About screen and waits for its question (it then waits there indefinitely). */
async function parkDemoJobAtQuestion(page: Page): Promise<void> {
	await section(page, "Jobs")
		.getByRole("button", { name: "Run the demo job" })
		.click();
	await expect(
		newestJob(page).getByRole("region", { name: "Run the last step?" }),
	).toBeVisible({ timeout: STEP_TIMEOUT });
}

/** The crash records main has on disk (`<userData>/jobs/*.json`, NodeJobRecordStore). */
function jobRecords(dir: string): string[] {
	try {
		return readdirSync(join(dir, "jobs")).filter((name) =>
			name.endsWith(".json"),
		);
	} catch {
		return [];
	}
}

test("the About screen works through every shape on the real main process", async () => {
	await withStudio(async ({ app, page }) => {
		const version = await app.evaluate(({ app }) => app.getVersion());
		await openAbout(page);
		expect(page.url()).toBe("app://studio/#/about");
		await checkInfo(page, version, process.platform);
		await checkNoteStaleWrite(page);
		await checkJobApproved(page);
		await checkJobDenied(page);
		await checkJobCancelled(page);
		await checkTicker(page);
		await checkPaletteRunsDemoJob(page);
	});
});

test("a reload mid-job reattaches to the job and its stream: the lines continue and the question is still answerable", async () => {
	await withStudio(async ({ page }) => {
		await openAbout(page);
		const output = () =>
			section(page, "Jobs").getByRole("region", { name: "Demo job output" });
		await section(page, "Jobs")
			.getByRole("button", { name: "Run the demo job" })
			.click();
		const step2 = () => output().getByText("Step 2 of 3: Preparing the demo");
		await expect(
			output().getByText("Step 1 of 3: Checking the app"),
		).toBeVisible();
		// Reloaded between the first line and the second (a step takes a second), with one job in this run.
		const cards = () =>
			section(page, "Jobs").getByRole("region", {
				name: "Demo job",
				exact: true,
			});
		await expect(cards()).toHaveCount(1);
		await expect(step2()).toHaveCount(0);
		await page.reload();
		await expect(
			page.getByRole("heading", { name: "About", level: 2 }),
		).toBeVisible();
		// The same job (the run's only one, from `jobs.list`), still live, and its stream's backlog; then the lines go
		// on to the question.
		await expect(cards()).toHaveCount(1);
		const job = newestJob(page);
		await expect(job).toHaveAttribute("data-state", /running|waiting/);
		await expect(
			output().getByText("Step 1 of 3: Checking the app"),
		).toBeVisible();
		const card = job.getByRole("region", { name: "Run the last step?" });
		await expect(card).toBeVisible({ timeout: STEP_TIMEOUT });
		await expect(step2()).toBeVisible();
		await card.getByRole("button", { name: "Run the last step" }).click();
		await expect(job).toHaveAttribute("data-state", "succeeded", {
			timeout: STEP_TIMEOUT,
		});
		await expect(
			output().getByText("Step 3 of 3: Finishing the demo"),
		).toBeVisible();
	});
});

test("quitting with the demo job running asks first: Keep working stays, Cancel jobs and quit exits", async () => {
	await withStudio(async ({ app, page }) => {
		await openAbout(page);
		await parkDemoJobAtQuestion(page);
		await answerDialogs(app, ["Keep working"]);
		await requestQuit(app);
		await expect.poll(() => dialogCalls(app)).toHaveLength(1);
		expect((await dialogCalls(app))[0]).toEqual({
			message: "Quit and cancel 1 job?",
			buttons: ["Cancel jobs and quit", "Keep working"],
			answer: "Keep working",
			queued: true,
		});
		// Still here, the job still waiting for its answer.
		await page.waitForTimeout(500);
		expect(app.process().exitCode).toBeNull();
		await expect(newestJob(page)).toHaveAttribute("data-state", "waiting");

		const exit = exited(app);
		await answerDialogs(app, ["Cancel jobs and quit"]);
		await requestQuit(app);
		expect(await exit).toEqual(CLEAN_EXIT);
	});
});

test("a started job that survives quit blocks it: the dialog offers Wait, and Wait keeps the app open", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(appVersion(page)).not.toBeEmpty();
		await startSurvivingJob(app);
		await answerDialogs(app, ["Wait"]);
		await requestQuit(app);
		await expect.poll(() => dialogCalls(app)).toHaveLength(1);
		const [call] = await dialogCalls(app);
		expect(call?.message).toBe("1 job must finish before the app can quit");
		expect(call?.buttons).toEqual(["Wait", "Quit anyway"]);
		expect(call?.answer).toBe("Wait");
		// Wait only keeps the app open.
		await page.waitForTimeout(500);
		expect(app.process().exitCode).toBeNull();
		await expect(appVersion(page)).not.toBeEmpty();
		// Once the job has finished, quitting asks nothing: were it still asked, "Wait" would keep the app open.
		await finishSurvivingJobs(app);
		const exit = exited(app);
		await answerDialogs(app, ["Wait"]);
		await requestQuit(app);
		expect(await exit).toEqual(CLEAN_EXIT);
	});
});

test("quitting with an unsaved note and a running job asks about the unsaved work first, then the job", async () => {
	await withStudio(async ({ app, page }) => {
		await openAbout(page);
		const field = section(page, "Note").getByRole("textbox", {
			name: "Note",
		});
		await expect(field).toBeEnabled();
		await field.fill("Not saved yet");
		await parkDemoJobAtQuestion(page);
		// Quit without saving, then keep working when asked about the job: both questions, in order, and the app
		// stays.
		await answerDialogs(app, ["Quit without saving", "Keep working"]);
		await requestQuit(app);
		await expect.poll(() => dialogCalls(app)).toHaveLength(2);
		const [unsaved, jobs] = await dialogCalls(app);
		expect(unsaved).toEqual({
			message: "Quit without saving?",
			buttons: ["Quit without saving", "Stay"],
			answer: "Quit without saving",
			queued: true,
		});
		expect(unsaved && jobs && [jobs.message, jobs.answer]).toEqual([
			"Quit and cancel 1 job?",
			"Keep working",
		]);
		await page.waitForTimeout(500);
		expect(app.process().exitCode).toBeNull();
		await expect(field).toHaveValue("Not saved yet");

		// Answered the same way to leave: it quits, with no unload question after "Quit without saving" (were the
		// window's unload asked, the queued "Stay" would keep it open).
		const exit = exited(app);
		await answerDialogs(app, [
			"Quit without saving",
			"Cancel jobs and quit",
			"Stay",
		]);
		await requestQuit(app);
		expect(await exit).toEqual(CLEAN_EXIT);
	});
});

test("killing the app mid-job shows the job as interrupted on the next launch; Dismiss removes its record", async () => {
	await withDataFolder(async (dir, projectsDir) => {
		const first = await launchStudio(dir);
		const exit = exited(first.app);
		try {
			await openProject(first, "support-triage", projectsDir);
			await openAbout(first.page);
			await section(first.page, "Jobs")
				.getByRole("button", { name: "Run the demo job" })
				.click();
			await expect(newestJob(first.page)).toHaveAttribute(
				"data-state",
				"running",
			);
			// The job's start record is on disk before the kill.
			await expect.poll(() => jobRecords(dir)).toHaveLength(1);
		} finally {
			const pid = first.app.process().pid;
			if (pid !== undefined) process.kill(pid, "SIGKILL");
		}
		// Not a clean exit: on Linux and macOS the SIGKILL signal; on Windows the kill is TerminateProcess, seen as
		// exit code 1 with no signal.
		const killed = await exit;
		expect(
			killed.signal === "SIGKILL" ||
				(killed.code !== null && killed.code !== 0),
			`killed, not a clean exit: ${JSON.stringify(killed)}`,
		).toBe(true);
		expect(jobRecords(dir)).toHaveLength(1);

		await withStudio(
			async ({ page }) => {
				// Reopened from Welcome's recent list: the same folder, no folder dialog.
				await openRecentProject(page, "support-triage");
				await openAbout(page);
				const notice = page
					.locator('[data-slot="inline-banner"]')
					.filter({ hasText: "Demo job was interrupted" });
				await expect(notice).toBeVisible();
				await expect(notice).toContainText(
					"The app closed while it ran, so it did not finish.",
				);
				// This run has no such job: nothing is running.
				await expect(newestJob(page)).toHaveCount(0);
				await notice.getByRole("button", { name: "Dismiss" }).click();
				await expect(notice).toBeHidden();
				await expect.poll(() => jobRecords(dir)).toEqual([]);
			},
			{ userDataDir: dir, projectsDir, open: false },
		);
	});
});

test("a 10,000-line burst on the ticker keeps the window responsive, and the list shows its last line", async () => {
	await withStudio(async ({ page }) => {
		await openAbout(page);
		const ticker = section(page, "Ticker");
		const burst = ticker.getByRole("switch", {
			name: "Write 10,000 lines at once after the first tick",
		});
		// The switch's input is visually hidden: press its label, as a person would.
		await ticker
			.getByText("Write 10,000 lines at once after the first tick")
			.click();
		await expect(burst).toBeChecked();
		// Frame times from before the start: the burst lands after the first tick, a second in.
		await page.evaluate(() => {
			const w = window as unknown as {
				__frames: number[];
				__sampling: boolean;
			};
			w.__frames = [];
			w.__sampling = true;
			let last = performance.now();
			const sample = (now: number) => {
				w.__frames.push(now - last);
				last = now;
				if (w.__sampling) requestAnimationFrame(sample);
			};
			requestAnimationFrame(sample);
		});
		await ticker.getByRole("button", { name: "Start" }).click();
		const output = ticker.getByRole("region", { name: "Ticker output" });
		// The list follows the end: the burst's last line (the stream keeps the newest 5,000), then the ticks.
		await expect(output.getByText("Burst line 10000 of 10000")).toBeVisible({
			timeout: STEP_TIMEOUT,
		});
		await page.waitForTimeout(500);
		const frames = await page.evaluate(() => {
			const w = window as unknown as {
				__frames: number[];
				__sampling: boolean;
			};
			w.__sampling = false;
			return w.__frames.slice(1);
		});
		const sorted = [...frames].sort((a, b) => a - b);
		const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
		const longest = sorted[sorted.length - 1] ?? 0;
		const measured = `${frames.length} frames, median ${median.toFixed(1)} ms, longest ${longest.toFixed(1)} ms`;
		console.log(`[burst] ${measured}`);
		test
			.info()
			.annotations.push({ type: "burst frame times", description: measured });
		// At least a second and a half of frames was sampled (so a stalled rAF cannot pass), with no frame gap long
		// enough to feel frozen.
		expect(frames.length).toBeGreaterThan(30);
		expect(longest).toBeLessThan(200);
		expect(median).toBeLessThan(50);
		await ticker.getByRole("button", { name: "Stop" }).click();
		await expect(ticker.getByRole("button", { name: "Start" })).toBeVisible();
	});
});

// ---- P2: a project and its OAK version (Task 16) ----

/** older-minor's upgrade command: its own dependency line (`agentkernel[openai]==0.9.3`) raised to the floor. */
const UPGRADE_COMMAND = /^uv add "agentkernel\[openai\]>=0\.10(\.0)?"$/;

/** Writes `file` in project folder `root` again with the same text, so the watcher reports a change. */
function touch(root: string, file: string): void {
	const path = join(root, file);
	writeFileSync(path, readFileSync(path));
}

/** Runs an app command from the command palette by its title, as the palette lists it ("Shell: Close project"). */
async function runFromPalette(page: Page, title: string): Promise<void> {
	await page.keyboard.press("Control+k");
	const palette = page.getByRole("dialog", { name: "Command palette" });
	await expect(palette).toBeVisible();
	await page.keyboard.type(title);
	await expect(palette.getByRole("option").first()).toContainText(title);
	await page.keyboard.press("Enter");
	await expect(palette).toBeHidden();
}

/** Opens the bottom panel's Commands view and answers its list. */
async function openCommandsPanel(page: Page): Promise<Locator> {
	await page
		.getByRole("region", { name: "Panel" })
		.getByRole("tab", { name: "Commands" })
		.click();
	return page
		.getByRole("tabpanel", { name: "Commands" })
		.getByRole("listbox", { name: "Commands" });
}

/**
 * Swaps the open project's interpreter for stub `which`, then writes uv.lock again: the watcher's change starts a
 * re-read of the version (`kernel.resolve`), whose probe runs the new stub. Answers the Commands list, open, once
 * that probe's command is listed as running.
 */
async function rereadWith(
	page: Page,
	project: string,
	which: Interpreter,
): Promise<{ list: Locator; probe: Locator }> {
	const list = await openCommandsPanel(page);
	// The opening's probe, ended, so the re-read's is the second.
	await expect(commandOption(list, PROBE_COMMAND)).toHaveCount(1);
	addInterpreter(project, which);
	touch(project, "uv.lock");
	const probe = commandOption(list, PROBE_COMMAND).nth(1);
	await expect(probe).toContainText("Running", { timeout: OPEN_TIMEOUT });
	return { list, probe };
}

/**
 * Samples the page's frame times (requestAnimationFrame gaps) while `during` runs, then half a second more, and
 * answers them (the first gap, from before sampling, left out). The About burst test above samples the same way;
 * it is kept as it was since P1b.
 */
async function sampleFrames(
	page: Page,
	during: () => Promise<void>,
): Promise<number[]> {
	await page.evaluate(() => {
		const w = window as unknown as { __frames: number[]; __sampling: boolean };
		w.__frames = [];
		w.__sampling = true;
		let last = performance.now();
		const sample = (now: number) => {
			w.__frames.push(now - last);
			last = now;
			if (w.__sampling) requestAnimationFrame(sample);
		};
		requestAnimationFrame(sample);
	});
	await during();
	await page.waitForTimeout(500);
	return page.evaluate(() => {
		const w = window as unknown as { __frames: number[]; __sampling: boolean };
		w.__sampling = false;
		return w.__frames.slice(1);
	});
}

/**
 * P1b's frame-time limits: more than 30 frames sampled (so a stalled requestAnimationFrame cannot pass), the longest
 * gap under 200 ms and the median under 50 ms. Logs and annotates the numbers.
 */
function expectResponsive(frames: readonly number[]): void {
	const sorted = [...frames].sort((a, b) => a - b);
	const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
	const longest = sorted[sorted.length - 1] ?? 0;
	const measured = `${frames.length} frames, median ${median.toFixed(1)} ms, longest ${longest.toFixed(1)} ms`;
	console.log(`[commands burst] ${measured}`);
	test
		.info()
		.annotations.push({ type: "burst frame times", description: measured });
	expect(frames.length).toBeGreaterThan(30);
	expect(longest).toBeLessThan(200);
	expect(median).toBeLessThan(50);
}

test("launch with no recent project: Welcome, the toolchain check, and its commands in the Commands dialog", async () => {
	await withStudio(
		async ({ page }) => {
			await expect(page).toHaveURL(/#\/welcome$/);
			await checkWelcomeToolchain(page);
			// No stub answers for the tools only some features need: they read "Not installed", and the banner (which
			// names only missing required tools) does not show.
			const main = page.getByRole("main");
			await expect(toolRow(page, "Terraform")).toContainText("Not installed");
			await expect(main.getByText(/to create or run a project\.$/)).toHaveCount(
				0,
			);
		},
		{ open: false },
	);
});

test("opens support-triage with a stub environment: the shell, OAK 0.10.2 installed in .venv, and the detection and opening commands", async () => {
	await withStudio(
		async ({ page }) => {
			await expect(shellTabs(page)).toBeVisible();
			await checkInstalledVersion(page);
			await checkOpeningCommands(page);
		},
		{ environment: "python" },
	);
});

test("opens support-triage with no environment: the version from uv.lock, and No Python environment", async () => {
	await withStudio(async ({ page }) => {
		await expect(statusBar(page)).toContainText("No Python environment", {
			timeout: OPEN_TIMEOUT,
		});
		// Locked, not installed: the lock's version, with its note.
		await expect(versionItem(page)).toHaveAccessibleName(
			"OAK 0.10.2 · not installed",
		);
		await versionItem(page).click();
		const popover = page.getByRole("dialog", { name: /^OAK 0\.10\.2/ });
		await expect(definition(popover, "Source")).toHaveText("From uv.lock");
		await expect(definition(popover, "Python")).toHaveText(
			"No Python environment",
		);
		await page.keyboard.press("Escape");
		await expect(popover).toBeHidden();
	});
});

test("older-minor opens read-only: the banner under the top bar with the upgrade command", async () => {
	await withStudio(
		async ({ page }) => {
			const banner = page.locator('[data-slot="below-floor-banner"]');
			await expect(banner).toContainText(
				"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
				{ timeout: OPEN_TIMEOUT },
			);
			await expect(banner).toContainText(
				"To change it here, upgrade OAK in this project:",
			);
			await expect(banner.locator("code")).toHaveText(UPGRADE_COMMAND);
			await expect(
				banner.getByRole("button", { name: "Release notes" }),
			).toBeVisible();
			await expect(versionItem(page)).toHaveAccessibleName(/^OAK 0\.9\.3/);
			await expect(versionItem(page)).toContainText("read-only");
		},
		{ open: "older-minor" },
	);
});

test("no-environment: the version item says its constraint is not installed", async () => {
	await withStudio(
		async ({ page }) => {
			await expect(versionItem(page)).toContainText("not installed", {
				timeout: OPEN_TIMEOUT,
			});
			await expect(versionItem(page)).toHaveAccessibleName(/^OAK >=0\.10\b/);
			await versionItem(page).click();
			const popover = page.getByRole("dialog", { name: /^OAK >=0\.10/ });
			await expect(definition(popover, "Source")).toHaveText(
				"From pyproject.toml, not installed yet",
			);
			await page.keyboard.press("Escape");
			await expect(popover).toBeHidden();
			await expect(
				page.locator('[data-slot="below-floor-banner"]'),
			).toHaveCount(0);
		},
		{ open: "no-environment" },
	);
});

test("not-oak and an empty folder each show their modal, and Choose another folder opens a project", async () => {
	for (const [folder, title] of [
		["not-oak", "not-oak is a Python project without OAK"],
		["empty-folder", "empty-folder is empty"],
	] as const) {
		await withStudio(
			async ({ app, page, projectsDir }) => {
				const chosen =
					folder === "not-oak"
						? fixtureCopy(projectsDir, folder)
						: join(projectsDir, folder);
				mkdirSync(chosen, { recursive: true });
				await chooseFixtureFolder(app, chosen);
				await page.getByRole("button", { name: "Open folder" }).click();
				const modal = page.getByRole("dialog", { name: title });
				await expect(modal).toBeVisible({ timeout: OPEN_TIMEOUT });
				// Choose another folder asks the folder dialog again: this time it answers support-triage.
				await chooseFixtureFolder(
					app,
					fixtureCopy(projectsDir, "support-triage"),
				);
				await modal
					.getByRole("button", { name: "Choose another folder" })
					.click();
				await expect(shellTabs(page)).toBeVisible({ timeout: OPEN_TIMEOUT });
				await expect(modal).toBeHidden();
				await expect(
					page
						.getByRole("banner")
						.getByRole("button", { name: "support-triage", exact: true }),
				).toBeVisible();
			},
			{ open: false },
		);
	}
});

test("a required tool missing: Welcome's banner names it, and Open folder still opens a project", async () => {
	await withStudio(
		async ({ app, page, projectsDir }) => {
			const main = page.getByRole("main");
			await expect(
				main.getByText("Install uv to create or run a project."),
			).toBeVisible({ timeout: OPEN_TIMEOUT });
			await expect(toolRow(page, "uv")).toContainText("Missing");
			await expect(
				main.getByRole("link", { name: "How to install uv" }).first(),
			).toBeVisible();
			await chooseFixtureFolder(
				app,
				fixtureCopy(projectsDir, "support-triage"),
			);
			await openFixtureProject(page, "support-triage");
			await expect(versionItem(page)).toHaveAccessibleName(
				"OAK 0.10.2 · not installed",
			);
		},
		{ open: false, leaveOut: ["uv"] },
	);
});

test("after quit and relaunch the project is in the recent list with its version, and opens from there", async () => {
	await withDataFolder(async (dir, projectsDir) => {
		await withStudio(
			async ({ page }) => {
				await expect(versionItem(page)).toHaveAccessibleName("OAK 0.10.2");
			},
			{ userDataDir: dir, projectsDir, environment: "python" },
		);
		await withStudio(
			async ({ page }) => {
				const row = page
					.getByRole("main")
					.getByRole("listitem")
					.filter({
						has: page.getByRole("button", {
							name: "Open support-triage",
							exact: true,
						}),
					});
				await expect(row).toContainText("OAK 0.10.2");
				await expect(
					page.getByRole("heading", { name: "No projects yet" }),
				).toHaveCount(0);
				await openRecentProject(page, "support-triage");
				await checkInstalledVersion(page);
			},
			{ userDataDir: dir, projectsDir, open: false },
		);
	});
});

test("a change to pyproject.toml on disk is read again, and the version item follows", async () => {
	await withStudio(
		async ({ page, projectsDir }) => {
			await expect(versionItem(page)).toHaveAccessibleName(/^OAK >=0\.10\b/, {
				timeout: OPEN_TIMEOUT,
			});
			const project = join(projectsDir, "no-environment");
			const pyproject = join(project, "pyproject.toml");
			writeFileSync(
				pyproject,
				readFileSync(pyproject, "utf8").replace(
					'"agentkernel[openai]>=0.10"',
					'"agentkernel[openai]>=0.10.2"',
				),
			);
			// The last answer stands until the re-read's own (P2 ruling 15, as fixed in Task 15): the final state.
			await expect(versionItem(page)).toHaveAccessibleName(
				/^OAK >=0\.10\.2\b/,
				{ timeout: OPEN_TIMEOUT },
			);
			await expect(versionItem(page)).toContainText("not installed");
			await expect(statusBar(page)).toContainText("Files in sync");
		},
		{ open: "no-environment" },
	);
});

test("Stop on a hanging stub tool's command: its row reads Stopped, and the last answer stands", async () => {
	await withStudio(
		async ({ page, projectsDir }) => {
			await checkInstalledVersion(page);
			const { probe } = await rereadWith(
				page,
				join(projectsDir, "support-triage"),
				"python-hang",
			);
			await probe.click();
			const detail = page.locator('[data-slot="commands-detail"]').first();
			await expect(detail.getByText("stub python: waiting")).toBeVisible();
			await detail.getByRole("button", { name: "Stop" }).click();
			await expect(probe).toContainText("Stopped", { timeout: STEP_TIMEOUT });
			await expect(detail.getByRole("button", { name: "Stop" })).toHaveCount(0);
			await expect(versionItem(page)).toHaveAccessibleName("OAK 0.10.2");
		},
		{ environment: "python" },
	);
});

test("a 10,000-line burst from a stub tool keeps the window responsive, and the Commands panel shows its last line", async () => {
	await withStudio(
		async ({ page, projectsDir }) => {
			await checkInstalledVersion(page);
			const { probe } = await rereadWith(
				page,
				join(projectsDir, "support-triage"),
				"python-burst",
			);
			await probe.click();
			const output = page.getByRole("region", { name: "Output" });
			await expect(output.getByText("Burst starting")).toBeVisible();
			const frames = await sampleFrames(page, async () => {
				// Sampling began before the burst (the stub waits four seconds after its first line): a run that
				// selected the command too late, and would measure only idle frames, fails here.
				expect(await output.getByText(/^Burst line /).count()).toBe(0);
				// The list follows the end: the burst's last numbered line, then the probe's answer, the last of all.
				await expect(output.getByText("Burst line 10000 of 10000")).toBeVisible(
					{
						timeout: STEP_TIMEOUT,
					},
				);
				await expect(output.getByText(/"version": "0\.10\.2"/)).toBeVisible();
			});
			expectResponsive(frames);
			await expect(probe).toContainText("Exit 0", { timeout: STEP_TIMEOUT });
		},
		{ environment: "python" },
	);
});

test("closing a project with a job running asks first: Keep working stays, Cancel jobs and close goes to Welcome", async () => {
	await withStudio(async ({ app, page }) => {
		await expect(versionItem(page)).toHaveAccessibleName(/^OAK 0\.10\.2/, {
			timeout: OPEN_TIMEOUT,
		});
		// A job on the project that asks before it is stopped (the test hooks' project kind): P2's own project
		// jobs are read-only and stop without asking (the next test).
		const jobId = await startProjectJob(app);
		await answerDialogs(app, ["Keep working"]);
		await runFromPalette(page, "Close project");
		await expect.poll(() => dialogCalls(app)).toHaveLength(1);
		expect((await dialogCalls(app))[0]).toMatchObject({
			message: "Close the project and cancel 1 job?",
			buttons: ["Cancel jobs and close", "Keep working"],
			answer: "Keep working",
		});
		// Still open, the job still running.
		await page.waitForTimeout(500);
		await expect(shellTabs(page)).toBeVisible();
		expect(await jobState(app, jobId)).toBe("running");

		await answerDialogs(app, ["Cancel jobs and close"]);
		await runFromPalette(page, "Close project");
		await expect(page).toHaveURL(/#\/welcome$/, { timeout: STEP_TIMEOUT });
		await expect(
			page.getByRole("main").getByRole("heading", { name: "Open a project" }),
		).toBeVisible();
		expect((await dialogCalls(app)).map((call) => call.answer)).toEqual([
			"Keep working",
			"Cancel jobs and close",
		]);
		await expect.poll(() => jobState(app, jobId)).toBe("cancelled");
	});
});

test("closing a project while only a re-read of its version runs closes at once, with no question", async () => {
	await withStudio(
		async ({ app, page, projectsDir }) => {
			await checkInstalledVersion(page);
			const { probe } = await rereadWith(
				page,
				join(projectsDir, "support-triage"),
				"python-hang",
			);
			await expect(probe).toContainText("Running");
			await runFromPalette(page, "Close project");
			await expect(page).toHaveURL(/#\/welcome$/, { timeout: STEP_TIMEOUT });
			// No dialog came (withStudio also fails on one the test did not queue).
			expect(await dialogCalls(app)).toEqual([]);
		},
		{ environment: "python" },
	);
});
