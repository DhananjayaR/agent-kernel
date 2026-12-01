// ChokidarWatcher tests (P2-plan ruling 13). The ignore rule and the debounce are unit-tested (the debounce on fake
// timers); then real chokidar watches a temporary project: a change to pyproject.toml is reported once, after the
// debounce, relative to the root; nothing under .venv/, .git/ (except HEAD), node_modules/, .terraform/ or
// .akstudio/runs/ is reported, nor a ProjectFs write's temporary file; after stop nothing more is. "Nothing reported" is
// proved with a sentinel: the ignored files are written first, then a watched one, and its batch holds only it.
import {
	mkdirSync,
	mkdtempSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ChokidarWatcher,
	isIgnored,
	PathBatcher,
	WATCH_DEBOUNCE_MS,
	WATCH_MAX_WAIT_MS,
} from "./ChokidarWatcher";
import { TEMPORARY_FILE_SUFFIX } from "./NodeProjectFs";

describe("isIgnored", () => {
	it.each([
		".venv",
		".venv/lib/site.py",
		"node_modules/x/index.js",
		"web/node_modules/x.js",
		".terraform/providers/a",
		"infra/.terraform/state",
		".akstudio/runs",
		".akstudio/runs/r1/output.json",
		".git/index",
		".git/objects/ab/cdef",
		".git/HEAD.lock",
		".git/refs/heads/main",
		`.pyproject.toml.1234${TEMPORARY_FILE_SUFFIX}`,
		`src/.main.py.1234${TEMPORARY_FILE_SUFFIX}`,
	])("ignores %s", (path) => {
		expect(isIgnored(path)).toBe(true);
	});

	it.each([
		"pyproject.toml",
		"uv.lock",
		"src/app/main.py",
		".git",
		".git/HEAD",
		".akstudio",
		".akstudio/settings.json",
		"runs/a.txt",
		"my.venv/a.py",
	])("watches %s", (path) => {
		expect(isIgnored(path)).toBe(false);
	});
});

describe("PathBatcher", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("hands over the changed paths once, without repeats, 300 ms after the last change", () => {
		const flush = vi.fn();
		const batcher = new PathBatcher(flush);
		batcher.add("pyproject.toml");
		vi.advanceTimersByTime(200);
		batcher.add("uv.lock");
		batcher.add("pyproject.toml");
		vi.advanceTimersByTime(WATCH_DEBOUNCE_MS - 1);
		expect(flush).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(flush.mock.calls).toEqual([[["pyproject.toml", "uv.lock"]]]);
		vi.advanceTimersByTime(5000);
		expect(flush).toHaveBeenCalledTimes(1);
		expect(WATCH_DEBOUNCE_MS).toBe(300);
	});

	it("does not wait longer than the most while changes keep coming", () => {
		const flush = vi.fn();
		const batcher = new PathBatcher(flush);
		for (let t = 0; t < WATCH_MAX_WAIT_MS; t += 100) {
			batcher.add(`log-${t}.txt`);
			vi.advanceTimersByTime(100);
		}
		expect(flush).toHaveBeenCalledTimes(1);
		expect(flush.mock.calls[0]?.[0]).toHaveLength(WATCH_MAX_WAIT_MS / 100);
	});

	it("hands over nothing once stopped", () => {
		const flush = vi.fn();
		const batcher = new PathBatcher(flush);
		batcher.add("pyproject.toml");
		batcher.stop();
		batcher.add("uv.lock");
		vi.advanceTimersByTime(5000);
		expect(flush).not.toHaveBeenCalled();
	});
});

describe("ChokidarWatcher on a real folder", () => {
	let root: string;
	let stops: Array<() => void>;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "ak-studio-watch-"));
		stops = [];
		for (const dir of [
			".venv/lib",
			".git/objects",
			".git/refs/heads",
			"node_modules/x",
			".terraform",
			".akstudio/runs",
			"src",
		]) {
			mkdirSync(join(root, dir), { recursive: true });
		}
		writeFileSync(join(root, "pyproject.toml"), "[project]\n");
		writeFileSync(join(root, ".git/HEAD"), "ref: refs/heads/main\n");
	});
	afterEach(() => {
		for (const stop of stops) stop();
		rmSync(root, { recursive: true, force: true });
	});

	/** Starts watching; resolves once chokidar has read the folder, with the batches it hands over. */
	async function start(): Promise<{
		batches: string[][];
		next: () => Promise<string[]>;
		stop: () => void;
	}> {
		const batches: string[][] = [];
		let waiting: ((paths: string[]) => void) | undefined;
		let ready!: () => void;
		const isReady = new Promise<void>((resolve) => {
			ready = resolve;
		});
		const watcher = new ChokidarWatcher({ onReady: () => ready() });
		const stop = watcher.watch(root, (paths) => {
			batches.push(paths);
			waiting?.(paths);
			waiting = undefined;
		});
		stops.push(stop);
		await isReady;
		return {
			batches,
			stop,
			next: () =>
				new Promise((resolve) => {
					waiting = resolve;
				}),
		};
	}

	it("reports a change to pyproject.toml once, after the debounce, relative to the root", async () => {
		const { batches, next } = await start();
		const batch = next();
		// Timed on the monotonic clock: the wall clock can step back (seen on WSL2: an elapsed time of -300 ms).
		const written = performance.now();
		writeFileSync(join(root, "pyproject.toml"), "[project]\nname = 'a'\n");
		await new Promise((resolve) => setTimeout(resolve, 50));
		writeFileSync(join(root, "pyproject.toml"), "[project]\nname = 'b'\n");
		await expect(batch).resolves.toEqual(["pyproject.toml"]);
		expect(performance.now() - written).toBeGreaterThanOrEqual(
			WATCH_DEBOUNCE_MS,
		);
		await new Promise((resolve) => setTimeout(resolve, WATCH_DEBOUNCE_MS * 2));
		expect(batches).toEqual([["pyproject.toml"]]);
	}, 10_000);

	it("reports nothing under the ignored folders, nor a write's temporary file", async () => {
		const { batches, next } = await start();
		for (const file of [
			".venv/lib/site.py",
			".git/objects/ab",
			".git/index",
			"node_modules/x/index.js",
			".terraform/terraform.tfstate",
			".akstudio/runs/r1.json",
			`src/.main.py.1234${TEMPORARY_FILE_SUFFIX}`,
		]) {
			writeFileSync(join(root, file), "x");
		}
		mkdirSync(join(root, "src/node_modules/y"), { recursive: true });
		writeFileSync(join(root, "src/node_modules/y/a.js"), "x");
		const batch = next();
		writeFileSync(join(root, "src/sentinel.py"), "x");
		const paths = await batch;
		expect(paths).toContain("src/sentinel.py");
		expect(batches.flat()).toEqual(["src/sentinel.py"]);
	}, 10_000);

	it("reports .git/HEAD when git replaces it", async () => {
		const { next } = await start();
		const batch = next();
		writeFileSync(join(root, ".git/HEAD.lock"), "ref: refs/heads/other\n");
		renameSync(join(root, ".git/HEAD.lock"), join(root, ".git/HEAD"));
		await expect(batch).resolves.toEqual([".git/HEAD"]);
	}, 10_000);

	it("reports nothing after it is stopped", async () => {
		const { batches, stop } = await start();
		stop();
		writeFileSync(join(root, "pyproject.toml"), "[project]\nname = 'c'\n");
		await new Promise((resolve) => setTimeout(resolve, WATCH_DEBOUNCE_MS * 3));
		expect(batches).toEqual([]);
	}, 10_000);
});
