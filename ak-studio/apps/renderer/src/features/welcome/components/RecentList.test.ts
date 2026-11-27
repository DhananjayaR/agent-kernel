// What a recent row shows as its version, and how many calendar days back it was opened.
import { describe, expect, it } from "vitest";
import { daysBefore, recentVersion } from "./RecentList";

const base = {
	root: "/p/a",
	name: "a",
	lastOpenedAt: 0,
	frameworks: [],
	missing: false,
};

describe("recentVersion", () => {
	it("shows the constraint's text for one not installed, else the version and its note", () => {
		expect(
			recentVersion({
				...base,
				version: "0.10.0",
				versionNote: "notInstalled",
				constraint: ">=0.10",
			}),
		).toEqual({ constraint: ">=0.10", note: "notInstalled" });
		// An entry written before the constraint was kept: the version.
		expect(
			recentVersion({
				...base,
				version: "0.10.0",
				versionNote: "notInstalled",
			}),
		).toEqual({
			version: "0.10.0",
			note: "notInstalled",
		});
		expect(recentVersion({ ...base, version: "0.10.2" })).toEqual({
			version: "0.10.2",
		});
		expect(recentVersion(base)).toBeUndefined();
	});
});

describe("daysBefore", () => {
	it("counts calendar days, not 24-hour spans", () => {
		const evening = new Date(2026, 10, 26, 23, 0).getTime();
		const morning = new Date(2026, 10, 27, 8, 0).getTime();
		expect(daysBefore(evening, morning)).toBe(1);
		expect(daysBefore(morning, morning)).toBe(0);
	});
});
