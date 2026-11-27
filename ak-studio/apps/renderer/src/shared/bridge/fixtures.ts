// The support-triage fixture project as data, read at build time from ak-studio/fixtures/support-triage (Vite
// raw imports), so stories, the mock transport and end-to-end tests share one source. Only what the fixture
// holds is read here; app-level preferences (theme, layout) stay in the mock. The two version-test fixtures the mock
// can start with (P2 ruling 21; the mock's `project` option), older-minor and no-environment, are read the same way.
import noEnvironmentAppPy from "../../../../../fixtures/no-environment/app.py?raw";
import noEnvironmentPyproject from "../../../../../fixtures/no-environment/pyproject.toml?raw";
import olderMinorAppPy from "../../../../../fixtures/older-minor/app.py?raw";
import olderMinorPyproject from "../../../../../fixtures/older-minor/pyproject.toml?raw";
import olderMinorUvLock from "../../../../../fixtures/older-minor/uv.lock?raw";
import appPy from "../../../../../fixtures/support-triage/app.py?raw";
import configYaml from "../../../../../fixtures/support-triage/config.yaml?raw";
import hooksPy from "../../../../../fixtures/support-triage/hooks.py?raw";
import pyproject from "../../../../../fixtures/support-triage/pyproject.toml?raw";
import toolPy from "../../../../../fixtures/support-triage/tool.py?raw";
import uvLock from "../../../../../fixtures/support-triage/uv.lock?raw";

/**
 * The fixture project's folder in the mock: the mock's ProjectFs factory answers the fixture's files here (an
 * absolute path, as ProjectFs needs), and the mock's folder dialog (`project.chooseFolder`) answers it.
 */
export const MOCK_PROJECT_ROOT = "/projects/support-triage";

/** The raw text of the fixture's project files. */
export const FIXTURE_FILES = {
	"app.py": appPy,
	"config.yaml": configYaml,
	"hooks.py": hooksPy,
	"pyproject.toml": pyproject,
	"tool.py": toolPy,
	"uv.lock": uvLock,
} as const;

/** The fixtures the mock can start with open (its `project` option), by folder name. */
export type MockProjectName =
	| "support-triage"
	| "older-minor"
	| "no-environment";

/** Each mock fixture's folder and files: the mock's ProjectFs factory answers these files at that folder. */
export const MOCK_PROJECTS: Readonly<
	Record<
		MockProjectName,
		{ root: string; files: Readonly<Record<string, string>> }
	>
> = {
	"support-triage": { root: MOCK_PROJECT_ROOT, files: FIXTURE_FILES },
	"older-minor": {
		root: "/projects/older-minor",
		files: {
			"app.py": olderMinorAppPy,
			"pyproject.toml": olderMinorPyproject,
			"uv.lock": olderMinorUvLock,
		},
	},
	"no-environment": {
		root: "/projects/no-environment",
		files: {
			"app.py": noEnvironmentAppPy,
			"pyproject.toml": noEnvironmentPyproject,
		},
	},
};

const AGENTKERNEL_FLOOR = /"agentkernel\[[^\]]*\]>=(\d+\.\d+\.\d+)"/;

/** The fixture project's identity, derived from its files (the brief's "Fixture data" gives the rest). */
export const FIXTURE_PROJECT = {
	name: /^name = "([^"]+)"/m.exec(pyproject)?.[1] ?? "support-triage",
	path: "~/code/support-triage",
	branch: "main",
	/** The OAK version the project requires (the floor in `pyproject.toml`). */
	oakVersion: AGENTKERNEL_FLOOR.exec(pyproject)?.[1] ?? "",
	agents: ["triage", "billing", "kb-researcher"],
	tools: [...toolPy.matchAll(/^def (\w+)\(/gm)].map((m) => m[1]),
} as const;
