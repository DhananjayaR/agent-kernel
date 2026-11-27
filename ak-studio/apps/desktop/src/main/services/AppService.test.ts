import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	DEFAULT_SHELL_LAYOUT,
	ERROR_CODES,
	type OperationName,
	operations,
} from "@ak-studio/contract";
import {
	EventBus,
	InMemoryJobRecordStore,
	JobService,
	ProjectScopes,
	SecretMasker,
	ServiceRegistry,
	SessionService,
	StreamHub,
} from "@ak-studio/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	AppService,
	PREFERENCES_FILE,
	readPreferences,
	toPlatform,
} from "./AppService";
import { LinkService } from "./LinkService";
import { WindowService } from "./WindowService";

let dir: string;
let file: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ak-studio-app-"));
	file = join(dir, "data", PREFERENCES_FILE);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** For the operations no service here serves (the features'): AppService is what is under test. */
function notUnderTest(): never {
	throw new Error("not served in this test");
}

function serve(service: AppService) {
	// The window, link, event, stream, job and session services serve the rest, and the features' operations get a
	// handler that is never called, so the registry (which needs every handler) can start.
	const masker = new SecretMasker();
	const events = new EventBus({ masker });
	const streams = new StreamHub({ masker });
	const scopes = new ProjectScopes({ masker });
	const registry = new ServiceRegistry({ masker })
		.register(service)
		.register(new WindowService(() => null))
		.register(new LinkService({ openExternal: async () => {} }))
		.register(events)
		.register(streams)
		.register(
			new JobService({
				events,
				streams,
				scopes,
				records: new InMemoryJobRecordStore(),
				masker,
			}),
		)
		.register(new SessionService({ events, streams, scopes, masker }));
	for (const name of registry.missingHandlers())
		if (Object.hasOwn(operations, name) && !/^(app|window)\./.test(name))
			registry.handle(name as OperationName, notUnderTest);
	registry.start();
	return registry;
}

describe("AppService", () => {
	it("answers app.info with version, platform, the default theme and the default layout", async () => {
		const registry = serve(
			new AppService({
				version: "1.2.3",
				platform: "linux",
				preferencesFile: file,
			}),
		);
		await expect(registry.request("app.info", {})).resolves.toEqual({
			ok: true,
			value: {
				version: "1.2.3",
				platform: "linux",
				theme: "system",
				layout: DEFAULT_SHELL_LAYOUT,
			},
		});
		// Strict inputs: an unknown key is refused, not dropped.
		await expect(
			registry.request("app.info", { extra: 1 }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.invalidInput },
		});
	});

	it("stores the theme in the data folder, and a new service reads it back", async () => {
		const onThemeChange = vi.fn();
		const registry = serve(
			new AppService({
				version: "1",
				platform: "darwin",
				preferencesFile: file,
				onThemeChange,
			}),
		);
		await expect(
			registry.request("app.setTheme", { theme: "dark" }),
		).resolves.toEqual({ ok: true, value: { theme: "dark" } });
		expect(onThemeChange).toHaveBeenCalledExactlyOnceWith("dark");
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			theme: "dark",
			layout: DEFAULT_SHELL_LAYOUT,
		});

		const again = serve(
			new AppService({
				version: "1",
				platform: "darwin",
				preferencesFile: file,
			}),
		);
		await expect(again.request("app.info", {})).resolves.toMatchObject({
			value: { platform: "darwin", theme: "dark" },
		});
	});

	it("rejects an invalid theme without touching the file", async () => {
		const onThemeChange = vi.fn();
		const registry = serve(
			new AppService({
				version: "1",
				platform: "linux",
				preferencesFile: file,
				onThemeChange,
			}),
		);
		const result = await registry.request("app.setTheme", { theme: "blue" });
		expect(result).toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.invalidInput },
		});
		expect(onThemeChange).not.toHaveBeenCalled();
		expect(() => readFileSync(file)).toThrow();
	});

	it("answers preferencesNotSaved, and keeps the old theme, when the file cannot be written", async () => {
		// The data folder's parent is a file, so the folder cannot be created.
		writeFileSync(join(dir, "blocker"), "");
		const service = new AppService({
			version: "1",
			platform: "linux",
			preferencesFile: join(dir, "blocker", PREFERENCES_FILE),
		});
		const registry = serve(service);
		const result = await registry.request("app.setTheme", { theme: "light" });
		expect(result).toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.preferencesNotSaved },
		});
		expect(service.theme).toBe("system");
	});

	it("stores the layout beside the theme, and each setter keeps the other", async () => {
		const registry = serve(
			new AppService({
				version: "1",
				platform: "linux",
				preferencesFile: file,
			}),
		);
		const layout = { bottomPanel: { open: false, height: 312 } };
		await registry.request("app.setTheme", { theme: "light" });
		await expect(
			registry.request("app.setLayout", { layout }),
		).resolves.toEqual({ ok: true, value: { layout } });
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			theme: "light",
			layout,
		});
		await registry.request("app.setTheme", { theme: "dark" });
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			theme: "dark",
			layout,
		});

		const again = serve(
			new AppService({
				version: "1",
				platform: "linux",
				preferencesFile: file,
			}),
		);
		await expect(again.request("app.info", {})).resolves.toMatchObject({
			value: { theme: "dark", layout },
		});
	});

	it("rejects an invalid layout without touching the file", async () => {
		const registry = serve(
			new AppService({
				version: "1",
				platform: "linux",
				preferencesFile: file,
			}),
		);
		for (const layout of [
			{ bottomPanel: { open: true, height: 10 } },
			{ bottomPanel: { open: true, height: 240, extra: 1 } },
			{ bottomPanel: { open: "no", height: 240 } },
		]) {
			await expect(
				registry.request("app.setLayout", { layout }),
			).resolves.toMatchObject({
				ok: false,
				error: { code: ERROR_CODES.invalidInput },
			});
		}
		expect(() => readFileSync(file)).toThrow();
	});

	it("answers preferencesNotSaved, and keeps the old layout, when the file cannot be written", async () => {
		writeFileSync(join(dir, "blocker"), "");
		const service = new AppService({
			version: "1",
			platform: "linux",
			preferencesFile: join(dir, "blocker", PREFERENCES_FILE),
		});
		const result = await serve(service).request("app.setLayout", {
			layout: { bottomPanel: { open: false, height: 300 } },
		});
		expect(result).toMatchObject({
			ok: false,
			error: {
				code: ERROR_CODES.preferencesNotSaved,
				message: "The panel layout could not be saved.",
			},
		});
		expect(service.layout).toEqual(DEFAULT_SHELL_LAYOUT);
	});

	it("reads each preference on its own: a bad layout keeps the theme, a bad theme keeps the layout", () => {
		mkdirSync(join(dir, "data"), { recursive: true });
		const layout = { bottomPanel: { open: false, height: 400 } };
		writeFileSync(
			file,
			JSON.stringify({ theme: "light", layout: { bottomPanel: { open: 1 } } }),
		);
		expect(readPreferences(file)).toEqual({
			theme: "light",
			layout: DEFAULT_SHELL_LAYOUT,
		});
		writeFileSync(file, JSON.stringify({ theme: "blue", layout }));
		expect(readPreferences(file)).toEqual({ theme: "system", layout });
		// A file from before the layout existed (theme only) keeps its theme.
		writeFileSync(file, '{"theme":"dark"}');
		expect(readPreferences(file)).toEqual({
			theme: "dark",
			layout: DEFAULT_SHELL_LAYOUT,
		});
	});

	it("falls back to the default theme for a missing, malformed or unknown file", () => {
		expect(readPreferences(file)).toEqual({
			theme: "system",
			layout: DEFAULT_SHELL_LAYOUT,
		});
		mkdirSync(join(dir, "data"), { recursive: true });
		for (const text of ["not json", "null", '{"theme":"blue"}', "[]", "7"]) {
			writeFileSync(file, text);
			expect(readPreferences(file)).toEqual({
				theme: "system",
				layout: DEFAULT_SHELL_LAYOUT,
			});
		}
		writeFileSync(file, '{"theme":"light","other":1}');
		expect(readPreferences(file).theme).toBe("light");
	});

	it("keeps the unsaved list the renderer reports, in memory only, for the quit rule", async () => {
		const service = new AppService({
			version: "1",
			platform: "linux",
			preferencesFile: file,
		});
		const registry = serve(service);
		expect(service.unsaved).toEqual([]);
		await expect(
			registry.request("app.setUnsaved", {
				items: ["Config: session section", "Rules: refunds"],
			}),
		).resolves.toEqual({ ok: true, value: {} });
		expect(service.unsaved).toEqual([
			"Config: session section",
			"Rules: refunds",
		]);
		// Nothing is written: unsaved work is the window's state, not a preference.
		expect(() => readFileSync(file, "utf8")).toThrow();
		await registry.request("app.setUnsaved", { items: [] });
		expect(service.unsaved).toEqual([]);
		// Labels only, strict: content or an unknown key is refused and the list is kept.
		service.setUnsaved(["Config: session section"]);
		await expect(
			registry.request("app.setUnsaved", {
				items: ["Config"],
				content: "x",
			}),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.invalidInput },
		});
		expect(service.unsaved).toEqual(["Config: session section"]);
	});

	it("maps Node platforms onto the contract's", () => {
		expect(toPlatform("linux")).toBe("linux");
		expect(toPlatform("darwin")).toBe("darwin");
		expect(toPlatform("win32")).toBe("win32");
		expect(toPlatform("freebsd")).toBe("linux");
	});
});
