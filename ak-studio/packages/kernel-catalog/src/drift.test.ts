// The drift test: the catalog must name every framework, config section and deploy target in the in-tree ak-py
// and ak-deployment, and KNOWN_UP_TO must equal ak-py's version. File access is injected into checkDrift; this
// test supplies node:fs reads rooted at the repository root, found relative to this file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { akConfigFields, checkDrift, type DriftIo } from "./drift";
import { CAPABILITIES, createCatalog, KERNEL_CATALOG } from "./index";

// ak-studio/packages/kernel-catalog/src -> repository root.
const REPO_ROOT = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../../..",
);

const io: DriftIo = {
	read: (path) => {
		const full = join(REPO_ROOT, path);
		return existsSync(full) ? readFileSync(full, "utf8") : undefined;
	},
	list: (dir) => {
		const full = join(REPO_ROOT, dir);
		return existsSync(full) ? readdirSync(full) : undefined;
	},
};

const without = (id: string) =>
	createCatalog(CAPABILITIES.filter((c) => c.id !== id));

describe("checkDrift against the real tree", () => {
	it("reports nothing for the real catalog", () => {
		expect(checkDrift({ ...io, catalog: KERNEL_CATALOG })).toEqual([]);
	});

	it.each([
		"framework.maf",
		"config.registry",
		"deploy.gcp.containerized",
		"deploy.k8s",
	])("reports %s when its entry is removed", (id) => {
		const found = checkDrift({ ...io, catalog: without(id) });
		expect(found).toHaveLength(1);
		expect(found[0]).toContain(id);
	});

	it("reports a KNOWN_UP_TO that differs from pyproject.toml", () => {
		const found = checkDrift({
			...io,
			read: (p) =>
				p === "ak-py/pyproject.toml"
					? 'name = "x"\nversion = "9.9.9"\n'
					: io.read(p),
			catalog: KERNEL_CATALOG,
		});
		expect(found).toHaveLength(1);
		expect(found[0]).toContain("9.9.9");
	});

	it("does not pass when a source cannot be read", () => {
		const found = checkDrift({
			read: () => undefined,
			list: () => undefined,
			catalog: KERNEL_CATALOG,
		});
		expect(found.length).toBeGreaterThanOrEqual(4);
	});
});

describe("checkDrift and UNRELEASED", () => {
	it("says nothing while an unreleased entry's release is not reached", () => {
		expect(checkDrift({ ...io, catalog: KERNEL_CATALOG })).toEqual([]);
	});
	it("reports each unreleased id once KNOWN_UP_TO reaches its since", () => {
		const found = checkDrift({
			...io,
			read: (p) =>
				p === "ak-py/pyproject.toml" ? 'version = "0.10.3"\n' : io.read(p),
			catalog: KERNEL_CATALOG,
			knownUpTo: "0.10.3",
		});
		expect(found).toEqual([
			"config.authorization was marked unreleased; its release has been reached: confirm its since against CHANGELOG.md and remove it from UNRELEASED",
		]);
	});
	it("uses an injected unreleased list", () => {
		const found = checkDrift({
			...io,
			catalog: KERNEL_CATALOG,
			unreleased: ["config.registry"],
		});
		expect(found).toHaveLength(1);
		expect(found[0]).toContain("config.registry");
	});
});

describe("akConfigFields", () => {
	const source = io.read("ak-py/src/agentkernel/core/config.py") ?? "";
	it("finds the AKConfig sections and skips library_version and private members", () => {
		const fields = akConfigFields(source);
		expect(fields).toContain("session");
		expect(fields).toContain("registry");
		expect(fields).toContain("a2a");
		expect(fields).toContain("a2ui");
		expect(fields).not.toContain("library_version");
		expect(fields.some((f) => f.startsWith("_"))).toBe(false);
		expect(fields.length).toBeGreaterThan(20);
	});
	it("reads only the AKConfig body, not other classes or method bodies", () => {
		const text = [
			"class _Other(BaseModel):",
			"    stray: int = 1",
			"class AKConfig(Base):",
			'    """Doc."""',
			"    alpha: _A = Field(",
			"        beta: int = 2,",
			"    )",
			"    gamma: str | None = None",
			"    library_version: str = 'x'",
			"    _instance: ClassVar[int] = 0",
			"    def method(self):",
			"        inner: int = 1",
			"class After:",
			"    later: int = 1",
		].join("\n");
		expect(akConfigFields(text)).toEqual(["alpha", "gamma"]);
	});
});
