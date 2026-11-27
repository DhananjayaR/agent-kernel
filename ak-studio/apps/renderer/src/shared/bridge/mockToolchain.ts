// The mock's default answers for the toolchain check (P2 Task 7): every tool is found, with plausible versions and
// Python 3.12 (python3.13 is "not installed", so the search ends at python3.12). The fixture project's own
// interpreter answers the OAK version probe (P2 Task 9) as an installed 0.10.2 with the frameworks of its extras;
// any other project's has no environment. The mock's FakeProcessLauncher runs
// this script for every command; a command that is not a version check answers success and no output. A story or test
// replaces it with the `launcherScript` option of createMockBackend, for example to show a missing tool.
import type { FakeLaunchScript } from "@ak-studio/runtime";
import { MOCK_PROJECT_ROOT } from "./fixtures";

/** What each version command prints in the default script, by `program arguments`. Versions are made up. */
export const MOCK_TOOL_OUTPUT: Readonly<Record<string, string>> = {
	"python3.12 --version": "Python 3.12.8\n",
	"uv --version": "uv 0.8.4 (x86_64-unknown-linux-gnu)\n",
	"git --version": "git version 2.45.2\n",
	"claude --version": "2.1.5 (Claude Code)\n",
	"terraform version": "Terraform v1.9.8\non linux_amd64\n",
	"docker --version": "Docker version 27.3.1, build ce12230\n",
	"aws --version":
		"aws-cli/2.17.40 Python/3.12.6 Linux/6.8.0 exe/x86_64.ubuntu.24\n",
	"az --version":
		"azure-cli                         2.64.0\n\ncore                              2.64.0\n",
	"gcloud --version": "Google Cloud SDK 496.0.0\nbq 2.1.8\n",
};

/** Where the default script says each program was found (generic paths, as a launcher reports them). */
export const MOCK_TOOL_PATHS: Readonly<Record<string, string>> = {
	"python3.12": "/usr/bin/python3.12",
	uv: "/usr/local/bin/uv",
	git: "/usr/bin/git",
	claude: "/usr/local/bin/claude",
	terraform: "/usr/local/bin/terraform",
	docker: "/usr/bin/docker",
	aws: "/usr/local/bin/aws",
	az: "/usr/bin/az",
	gcloud: "/usr/bin/gcloud",
};

/** The fixture project's interpreter, as KernelService runs it (`<root>/.venv/bin/python -I -c <probe>`). */
export const MOCK_PROJECT_PYTHON = `${MOCK_PROJECT_ROOT}/.venv/bin/python`;

/** What the fixture project's environment answers to the version probe (made up, in step with its uv.lock). */
export const MOCK_PROBE_ANSWER = {
	version: "0.10.2",
	python: "3.12.8",
	frameworks: ["openai", "langgraph", "adk"],
} as const;

/** The default launcher script of the mock: every tool found. Replace it to script another machine. */
export const defaultMockLauncherScript = (request: {
	executable: string;
	args: readonly string[];
}): FakeLaunchScript => {
	if (/[\\/]\.venv[\\/]/.test(request.executable)) {
		return request.executable === MOCK_PROJECT_PYTHON &&
			request.args[0] === "-I"
			? { output: [["stdout", `${JSON.stringify(MOCK_PROBE_ANSWER)}\n`]] }
			: { notFound: true };
	}
	const key = [request.executable, ...request.args].join(" ");
	const output = MOCK_TOOL_OUTPUT[key];
	if (output !== undefined) {
		const executablePath = MOCK_TOOL_PATHS[request.executable];
		return {
			output: [["stdout", output]],
			...(executablePath === undefined ? {} : { executablePath }),
		};
	}
	// A Python version search for the other names, and anything else the mock is asked to run.
	if (/^python/.test(request.executable) && request.args[0] === "--version") {
		return { notFound: true };
	}
	return {};
};
