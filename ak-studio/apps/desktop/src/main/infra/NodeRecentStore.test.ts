// NodeRecentStore's tests, on a temporary folder: the list round-trips, survives a new store on the same file (a
// restart), is capped at 20 entries on write, is written atomically (a temporary file beside it, renamed over it,
// never left behind) and one write at a time; an absent, corrupt or damaged file reads as the entries it can use.
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RecentEntry } from "@ak-studio/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NodeRecentStore, RECENT_PROJECTS_FILE } from "./NodeRecentStore";

const folders: string[] = [];
afterEach(() => {
	for (const dir of folders.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

function dataFolder(): string {
	const dir = mkdtempSync(join(tmpdir(), "ak-studio-recent-"));
	folders.push(dir);
	return dir;
}

function entry(i: number, extra: Partial<RecentEntry> = {}): RecentEntry {
	return {
		root: `/work/p${i}`,
		name: `p${i}`,
		lastOpenedAt: 1000 - i,
		frameworks: [],
		...extra,
	};
}

describe("NodeRecentStore", () => {
	it("is named recent-projects.json in the app's data folder", () => {
		expect(RECENT_PROJECTS_FILE).toBe("recent-projects.json");
	});

	it("reads an absent file as an empty list", async () => {
		const store = new NodeRecentStore(join(dataFolder(), RECENT_PROJECTS_FILE));
		await expect(store.read()).resolves.toEqual([]);
	});

	it("writes the list and reads it back, also from a new store on the same file", async () => {
		const file = join(dataFolder(), RECENT_PROJECTS_FILE);
		const entries = [
			entry(1, {
				version: "0.10.2",
				versionNote: "notInstalled",
				frameworks: ["openai"],
			}),
			entry(2),
		];
		await new NodeRecentStore(file).write(entries);
		await expect(new NodeRecentStore(file).read()).resolves.toEqual(entries);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			version: 1,
			projects: entries,
		});
	});

	it("writes 20 entries at most, the first 20", async () => {
		const file = join(dataFolder(), RECENT_PROJECTS_FILE);
		const store = new NodeRecentStore(file);
		await store.write(Array.from({ length: 25 }, (_, i) => entry(i + 1)));
		const read = await store.read();
		expect(read).toHaveLength(20);
		expect(read[0]?.root).toBe("/work/p1");
		expect(read.at(-1)?.root).toBe("/work/p20");
	});

	it("writes through a temporary file renamed over the list, and leaves none behind", async () => {
		const dir = dataFolder();
		const file = join(dir, RECENT_PROJECTS_FILE);
		writeFileSync(file, "old");
		const store = new NodeRecentStore(file, {
			onTemporaryFile: (temporary) => {
				// Written and flushed, not yet renamed: the list is still the old one.
				expect(readFileSync(file, "utf8")).toBe("old");
				expect(JSON.parse(readFileSync(temporary, "utf8")).projects).toEqual([
					entry(1),
				]);
			},
		});
		await store.write([entry(1)]);
		expect(readdirSync(dir)).toEqual([RECENT_PROJECTS_FILE]);
	});

	it("takes writes one at a time, so the last one wins", async () => {
		const file = join(dataFolder(), RECENT_PROJECTS_FILE);
		const store = new NodeRecentStore(file);
		await Promise.all([
			store.write([entry(1)]),
			store.write([entry(2)]),
			store.write([entry(3)]),
		]);
		await expect(store.read()).resolves.toEqual([entry(3)]);
	});

	it("reads a corrupt file as an empty list, and logs it", async () => {
		const file = join(dataFolder(), RECENT_PROJECTS_FILE);
		writeFileSync(file, "{ not json");
		const log = vi.fn();
		await expect(new NodeRecentStore(file, { log }).read()).resolves.toEqual(
			[],
		);
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining("recent-projects.json"),
		);
	});

	it("keeps the entries it can use from a damaged file", async () => {
		const file = join(dataFolder(), RECENT_PROJECTS_FILE);
		writeFileSync(
			file,
			JSON.stringify({
				version: 1,
				projects: [entry(1), { root: "relative" }, 7, entry(2)],
			}),
		);
		await expect(new NodeRecentStore(file).read()).resolves.toEqual([
			entry(1),
			entry(2),
		]);
	});
});
