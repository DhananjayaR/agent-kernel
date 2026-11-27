// Unit tests for the catalog's own version comparison and requirement parsing (no package: plain X.Y.Z).
import { describe, expect, it } from "vitest";
import {
	compareVersions,
	lowerBound,
	parseVersion,
	type Version,
} from "./version";

function ver(text: string): Version {
	const v = parseVersion(text);
	if (v === undefined) throw new Error(`test bug: ${text}`);
	return v;
}

describe("compareVersions", () => {
	it.each([
		["0.9.3", "0.10.0", -1],
		["0.10.0", "0.10.2", -1],
		["0.10.2", "0.10.0", 1],
		["0.11.0rc1", "0.11.0", -1],
		["0.11.0", "0.11.0rc1", 1],
		["0.11.0.dev3", "0.11.0", -1],
		["0.11.0-rc.1", "0.11.0", -1],
		["0.10.2", "0.10.2+local", 0],
		["0.10.2.post1", "0.10.2", 0],
		["0.10.2", "0.10.2", 0],
		["1.0.0", "0.99.99", 1],
		["0.10.10", "0.10.9", 1],
		["v0.10.2", "0.10.2", 0],
	] as const)("%s vs %s is %i", (a, b, expected) => {
		expect(compareVersions(ver(a), ver(b))).toBe(expected);
	});
});

describe("parseVersion", () => {
	it("reads X.Y.Z and ignores local and post parts", () => {
		expect(parseVersion("0.10.2")).toMatchObject({
			major: 0,
			minor: 10,
			patch: 2,
		});
		expect(parseVersion("0.10.2+local.1")).toMatchObject({
			major: 0,
			minor: 10,
			patch: 2,
		});
	});
	it("answers undefined for text that is not a version", () => {
		for (const text of ["", "latest", "0.10", "1.2.3.4", "0.9.*", "a.b.c"]) {
			expect(parseVersion(text)).toBeUndefined();
		}
	});
});

describe("lowerBound", () => {
	it.each([
		[">=0.10.2,<0.11", "0.10.2"],
		[">=0.10.2, <0.11", "0.10.2"],
		["==0.9.3", "0.9.3"],
		["~=0.10.0", "0.10.0"],
		["<0.11", undefined],
		["", undefined],
		["!=0.10.1", undefined],
		["==0.9.*", undefined],
		// A release with two parts is its X.Y.0 (PEP 440: 0.10 == 0.10.0), as no-environment's `>=0.10` writes it.
		[">=0.10", "0.10.0"],
		["~=0.10", "0.10.0"],
		[">=0.10,<0.11", "0.10.0"],
		[">=0.9,>=0.10.2", "0.10.2"],
		[">=1", undefined],
	] as const)("%j gives %j", (specifier, expected) => {
		expect(lowerBound(specifier)).toBe(expected);
	});
});
