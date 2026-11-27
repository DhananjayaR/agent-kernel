// Unit tests for createCatalog, supportOf and effectiveVersion, and shape checks on the real entries.
import { describe, expect, it } from "vitest";
import {
	CAPABILITIES,
	createCatalog,
	effectiveVersion,
	FLOOR,
	KERNEL_CATALOG,
	KNOWN_UP_TO,
	supportOf,
	UNRELEASED,
} from "./index";
import { compareVersions, parseVersion, type Version } from "./version";

function ver(text: string | undefined): Version {
	const v = text === undefined ? undefined : parseVersion(text);
	if (v === undefined) throw new Error(`test bug: ${text}`);
	return v;
}

const entries = [
	{ id: "a", title: "A", since: "0.10.0" },
	{
		id: "b",
		title: "B",
		since: "0.10.0",
		until: "0.10.2",
		replacedBy: "a",
		note: "gone",
	},
];

describe("createCatalog", () => {
	const catalog = createCatalog(entries);
	it("answers available, needs-upgrade and removed", () => {
		expect(catalog.status("a", "0.10.0")).toBe("available");
		expect(catalog.status("a", "0.10.2")).toBe("available");
		expect(catalog.status("a", "0.9.3")).toBe("needs-upgrade");
		expect(catalog.status("b", "0.10.1")).toBe("available");
		expect(catalog.status("b", "0.10.2")).toBe("removed");
		expect(catalog.status("b", "0.11.0")).toBe("removed");
		expect(catalog.status("b", "0.10.2+local")).toBe("removed");
	});
	it("has and get", () => {
		expect(catalog.has("a")).toBe(true);
		expect(catalog.has("zzz")).toBe(false);
		expect(catalog.get("b")?.replacedBy).toBe("a");
		expect(catalog.get("zzz")).toBeUndefined();
	});
	it("throws for an unknown id, a bad version and a duplicate id", () => {
		expect(() => catalog.status("zzz", "0.10.2")).toThrow(/no entry for zzz/);
		expect(() => catalog.status("a", "latest")).toThrow(/version/);
		expect(() => createCatalog([...entries, ...entries])).toThrow(/duplicate/);
	});
});

describe("supportOf and effectiveVersion", () => {
	it("pins the floor and the known top", () => {
		expect(FLOOR).toBe("0.10.0");
		expect(KNOWN_UP_TO).toBe("0.10.2");
	});
	it("is supported from the floor to KNOWN_UP_TO inclusive", () => {
		expect(supportOf(FLOOR)).toBe("supported");
		expect(supportOf("0.10.1")).toBe("supported");
		expect(supportOf(KNOWN_UP_TO)).toBe("supported");
		expect(supportOf("0.10.2+local")).toBe("supported");
	});
	it("is belowFloor under the floor and newer over KNOWN_UP_TO", () => {
		expect(supportOf("0.9.5")).toBe("belowFloor");
		expect(supportOf("0.10.0rc1")).toBe("belowFloor");
		expect(supportOf("0.10.3")).toBe("newer");
		expect(supportOf("1.0.0")).toBe("newer");
	});
	it("throws for text that is not a version", () => {
		expect(() => supportOf("latest")).toThrow(/version/);
	});
	it("answers KNOWN_UP_TO for a newer version and the version itself otherwise", () => {
		expect(effectiveVersion("0.11.0")).toBe(KNOWN_UP_TO);
		expect(effectiveVersion("0.10.1")).toBe("0.10.1");
		expect(effectiveVersion("0.9.0")).toBe("0.9.0");
	});
});

describe("CAPABILITIES", () => {
	it("has unique ids and parseable since and until, and until is after since", () => {
		const ids = new Set<string>();
		for (const c of CAPABILITIES) {
			expect(ids.has(c.id)).toBe(false);
			ids.add(c.id);
			const since = ver(c.since);
			if (c.until !== undefined) {
				expect(compareVersions(since, ver(c.until)), c.id).toBe(-1);
			}
		}
	});
	it("holds the entries the spec names", () => {
		const azure = KERNEL_CATALOG.get("deploy.azure.serverless");
		expect(azure?.until).toBe("0.10.2");
		expect(azure?.replacedBy).toBe("deploy.azure.containerized");
		expect(azure?.note).toBeTruthy();
		expect(KERNEL_CATALOG.has(azure?.replacedBy ?? "")).toBe(true);
		expect(KERNEL_CATALOG.get("config.registry")?.since).toBe("0.10.2");
		expect(KERNEL_CATALOG.status("config.registry", "0.10.1")).toBe(
			"needs-upgrade",
		);
		expect(KERNEL_CATALOG.status("deploy.azure.serverless", "0.10.2")).toBe(
			"removed",
		);
		expect(KERNEL_CATALOG.has("config.library_version")).toBe(false);
	});
	it("only points replacedBy at an entry that exists", () => {
		for (const c of CAPABILITIES) {
			if (c.replacedBy !== undefined)
				expect(KERNEL_CATALOG.has(c.replacedBy)).toBe(true);
		}
	});
});

describe("UNRELEASED", () => {
	it("lists exactly the entries whose since is above KNOWN_UP_TO", () => {
		const above = CAPABILITIES.filter(
			(c) => compareVersions(ver(c.since), ver(KNOWN_UP_TO)) > 0,
		).map((c) => c.id);
		expect([...UNRELEASED].sort()).toEqual(above.sort());
	});
	it("names only entries the catalog has", () => {
		for (const id of UNRELEASED) expect(KERNEL_CATALOG.has(id)).toBe(true);
		expect(UNRELEASED).toContain("config.authorization");
	});
});
