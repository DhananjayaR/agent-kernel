// Proves check-renderer-bundle can fail: a planted built file that holds About's words is reported, and the command
// exits non-zero; a clean one passes. It reads temporary folders, never apps/desktop/out (an e2e build there keeps
// About on purpose); the real check runs at the end of `pnpm build`. Run by `pnpm test` (root).
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { aboutPhrases, checkRendererBundle } from "./check-renderer-bundle.mjs";

const script = fileURLToPath(
	new URL("./check-renderer-bundle.mjs", import.meta.url),
);
const folders = [];

/** A temporary folder laid out as a built renderer, with `files` (path to text) in it. */
function built(files) {
	const dir = mkdtempSync(join(tmpdir(), "check-renderer-bundle-"));
	folders.push(dir);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(dir, path, ".."), { recursive: true });
		writeFileSync(join(dir, path), text);
	}
	return dir;
}

const run = (dir) =>
	spawnSync(process.execPath, [script, dir], { encoding: "utf8" });

afterEach(() => {
	for (const dir of folders.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

describe("check-renderer-bundle", () => {
	it("takes About's distinctive phrases from its strings module, not its short words", () => {
		const phrases = aboutPhrases();
		expect(phrases).toContain("Run the demo job");
		expect(phrases).toContain(
			"Write 10,000 lines at once after the first tick",
		);
		expect(phrases).not.toContain("About");
		expect(phrases).not.toContain("Note");
	});

	it("reports a planted bundle that holds About's screen, and exits non-zero", () => {
		const dir = built({
			"index.html": "<!doctype html><title>Studio</title>",
			"assets/index-abc.js": 'const a={run:"Run the demo job"};',
			"assets/other.css": "body{}",
		});
		expect(checkRendererBundle(dir).found).toEqual([
			{ file: join("assets", "index-abc.js"), phrase: "Run the demo job" },
		]);
		const result = run(dir);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('"Run the demo job"');
	});

	it("passes a bundle without About, and reads every text file in it", () => {
		const dir = built({
			"index.html": "<!doctype html><title>Studio</title>",
			"assets/index-abc.js": 'const t={tab:"About",note:"Note"};',
			"assets/font.woff2": "Run the demo job",
		});
		expect(checkRendererBundle(dir)).toEqual({ files: 2, found: [] });
		const result = run(dir);
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("2 files, none holds");
	});

	it("fails on a folder with no built file: an empty build proves nothing", () => {
		const dir = built({});
		expect(() => checkRendererBundle(dir)).toThrow(/no built file/);
		expect(run(dir).status).toBe(1);
		expect(run(join(dir, "missing")).status).toBe(1);
	});
});
