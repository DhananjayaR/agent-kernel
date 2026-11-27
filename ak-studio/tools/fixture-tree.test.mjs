// Checks that ak-studio/fixtures/support-triage holds exactly the files of the brief's project tree, no more
// and no fewer. EXPECTED mirrors the "Project files" tree in
// docs/specs/950-agent-kernel-studio-phase-1/00-project-brief.md ("Fixture data"); update both together.
// Two deliberate differences: the empty folders `.claude/commands/` and `.akstudio/` hold a `.gitkeep` (git does
// not keep empty folders), and `.akstudio/runs/` is git-ignored in a real project and so absent.
// The three version-test fixtures (P2-plan ruling 21; fixtures/README.md) are not in the brief: VERSION_FIXTURES
// lists each one's files, so none grows unnoticed.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const FIXTURES = fileURLToPath(new URL("../fixtures/", import.meta.url));
const ROOT = join(FIXTURES, "support-triage/");
const EXPECTED = [
	".akstudio/.gitkeep",
	".claude/commands/.gitkeep",
	".env",
	"README.md",
	"app.py",
	"app_test.py",
	"build.sh",
	"config.yaml",
	"deploy/Dockerfile",
	"deploy/deploy.sh",
	"deploy/main.tf",
	"deploy/outputs.tf",
	"deploy/providers.tf",
	"deploy/terraform.tfvars",
	"deploy/variables.tf",
	"hooks.py",
	"pyproject.toml",
	"test-config.yaml",
	"tool.py",
	"uv.lock",
];

/** The version-test fixtures, each with its files. */
const VERSION_FIXTURES = {
	"older-minor": ["app.py", "pyproject.toml", "uv.lock"],
	"no-environment": ["app.py", "pyproject.toml"],
	"not-oak": ["main.py", "pyproject.toml"],
};

/** Every file under `dir`, relative to it, sorted; Python's bytecode cache (git-ignored) is left out. */
function filesIn(dir) {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => relative(dir, join(e.parentPath, e.name)))
		.filter((path) => !path.split(/[\\/]/).includes("__pycache__"))
		.sort();
}

test("the fixture's files match the brief's tree", () => {
	expect(filesIn(ROOT)).toEqual([...EXPECTED].sort());
});

test("the fixtures folder holds support-triage, the three version-test fixtures and the README only", () => {
	expect(readdirSync(FIXTURES).sort()).toEqual(
		["README.md", "support-triage", ...Object.keys(VERSION_FIXTURES)].sort(),
	);
});

test.each(Object.entries(VERSION_FIXTURES))(
	"the version-test fixture %s holds exactly its files",
	(name, files) => {
		expect(filesIn(join(FIXTURES, name))).toEqual([...files].sort());
	},
);

test("support-triage's uv.lock locks agentkernel 0.10.2 with the pyproject's extras", () => {
	const lock = readFileSync(join(ROOT, "uv.lock"), "utf8");
	expect(lock).toMatch(
		/\[\[package\]\]\nname = "agentkernel"\nversion = "0\.10\.2"\n/,
	);
	const pyproject = readFileSync(join(ROOT, "pyproject.toml"), "utf8");
	const extras = /"agentkernel\[([^\]]+)\]>=0\.10\.2"/.exec(pyproject)?.[1];
	expect(extras).toBeDefined();
	const locked = /\{ name = "agentkernel", extra = \[([^\]]+)\] \}/.exec(
		lock,
	)?.[1];
	const names = (list) =>
		list
			.split(",")
			.map((s) => s.trim().replaceAll('"', ""))
			.sort();
	expect(names(locked ?? "")).toEqual(names(extras ?? ""));
});

test("the fixture's .env holds placeholders only", () => {
	const lines = readFileSync(`${ROOT}.env`, "utf8")
		.split("\n")
		.filter((l) => l && !l.startsWith("#"));
	expect(lines).toHaveLength(7);
	for (const l of lines) expect(l).toMatch(/=\[YOUR [A-Z]+\]$/);
});
