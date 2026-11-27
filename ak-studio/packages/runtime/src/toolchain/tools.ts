// The tools the Studio looks for (P2 ruling 16): for each, the command that asks its version, the pattern that
// reads the answer, its tier and the page that tells a person how to install it. ToolchainService runs the commands
// and applies the patterns; nothing here starts a process. Every command is a program and an argument list, run
// without a shell, and each has ten seconds.
//
// Install pages (ruling 16): a page the repository's own docs name where one exists, else the vendor's install page.
//   python     https://www.python.org/downloads/                                  ak-py/README.md
//   uv         https://docs.astral.sh/uv/getting-started/installation/            docs/docs/quick-start.md
//   git        https://git-scm.com/downloads                                      vendor's download page
//   claude     https://code.claude.com/docs/en/setup                              vendor's setup page
//   terraform  https://developer.hashicorp.com/terraform/install                  vendor's install page
//   docker     https://docs.docker.com/get-started/get-docker/                    vendor's install page
//   aws        https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html   vendor's install page
//   az         https://learn.microsoft.com/en-us/cli/azure/install-azure-cli      vendor's install page
//   gcloud     https://cloud.google.com/sdk/docs/install                          vendor's install page
import type { ToolId, ToolTier } from "@ak-studio/contract";

/** How long each version command may run, in milliseconds (on the injected clock). */
export const TOOL_TIMEOUT_MS = 10_000;

/** How many version commands run at once. */
export const TOOL_CONCURRENCY = 4;

export interface ToolSpec {
	readonly id: ToolId;
	readonly tier: ToolTier;
	/** The programs tried, in order, as the person's path finds them; every other tool has one. */
	readonly executables: readonly string[];
	/** The arguments that make the tool print its version. */
	readonly args: readonly string[];
	/** Reads the version from stdout: group 1 is the version. */
	readonly pattern: RegExp;
	/** Where to install it (https, on INSTALL_HOSTS); shown only when the tool is not found. */
	readonly installUrl: string;
	readonly timeoutMs: number;
	/** Extra variables for its command (recorded by name; none of these is a secret). */
	readonly env?: Readonly<Record<string, string>>;
}

/** The Python versions the Studio supports (owner decision D): `major.minor`. */
export const PYTHON_SUPPORTED: readonly string[] = ["3.12", "3.13"];

/** The programs searched for Python, in order (owner decision D). */
export const PYTHON_EXECUTABLES: readonly string[] = [
	"python3.13",
	"python3.12",
	"python3",
	"python",
];

/**
 * The arguments of the last resort, `uv python find`: it only looks, never downloads. The request limits the answer
 * to the supported versions (a request is a version range, `uv python find` accepts one).
 */
export const UV_PYTHON_FIND_ARGS: readonly string[] = [
	"python",
	"find",
	">=3.12,<3.14",
];

// The patterns read the line each tool prints for its version; the rest of the output (a platform line, an update
// notice, the components) is ignored. A tool whose command runs but prints nothing a pattern reads is found with no
// version, not missing.
const spec = (
	id: ToolId,
	tier: ToolTier,
	executables: readonly string[],
	args: readonly string[],
	pattern: RegExp,
	installUrl: string,
	env?: Readonly<Record<string, string>>,
): ToolSpec => ({
	id,
	tier,
	executables,
	args,
	pattern,
	installUrl,
	timeoutMs: TOOL_TIMEOUT_MS,
	...(env === undefined ? {} : { env }),
});

export const TOOLS: readonly ToolSpec[] = [
	spec(
		"python",
		"required",
		PYTHON_EXECUTABLES,
		["--version"],
		/^Python (\d+\.\d+(?:\.\d+)?\S*)/m,
		"https://www.python.org/downloads/",
	),
	spec(
		"uv",
		"required",
		["uv"],
		["--version"],
		/^uv (\d+\.\d+\.\d+\S*)/m,
		"https://docs.astral.sh/uv/getting-started/installation/",
	),
	spec(
		"git",
		"optional",
		["git"],
		["--version"],
		/^git version (\S+)/m,
		"https://git-scm.com/downloads",
	),
	// `claude --version` prints "<version> (Claude Code)".
	spec(
		"claude",
		"feature",
		["claude"],
		["--version"],
		/^(\d+\.\d+\.\d+\S*)(?: \(Claude Code\))?\s*$/m,
		"https://code.claude.com/docs/en/setup",
	),
	// `terraform version` rather than `-version`: both print the same, `version` is the documented command. Its first
	// line is "Terraform v<version>"; later lines (platform, update notice) are ignored.
	spec(
		"terraform",
		"feature",
		["terraform"],
		["version"],
		/^Terraform v(\S+)/m,
		"https://developer.hashicorp.com/terraform/install",
		// `terraform version` asks HashiCorp's update checker; the Studio makes no network calls of its own.
		{ CHECKPOINT_DISABLE: "1" },
	),
	spec(
		"docker",
		"feature",
		["docker"],
		["--version"],
		/^Docker version ([^\s,]+)/m,
		"https://docs.docker.com/get-started/get-docker/",
	),
	spec(
		"aws",
		"feature",
		["aws"],
		["--version"],
		/^aws-cli\/(\S+)/m,
		"https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html",
	),
	// `az --version` rather than `az version` (JSON): a line like the other tools', and the same start-up cost.
	spec(
		"az",
		"feature",
		["az"],
		["--version"],
		/^azure-cli\s+(\S+)/m,
		"https://learn.microsoft.com/en-us/cli/azure/install-azure-cli",
	),
	spec(
		"gcloud",
		"feature",
		["gcloud"],
		["--version"],
		/^Google Cloud SDK (\S+)/m,
		"https://cloud.google.com/sdk/docs/install",
	),
];

/**
 * The hosts an install link may point at: every host in TOOLS. The renderer's link opener (Task 9) opens only an
 * https address whose host is listed here.
 */
export const INSTALL_HOSTS: readonly string[] = [
	"www.python.org",
	"docs.astral.sh",
	"git-scm.com",
	"code.claude.com",
	"developer.hashicorp.com",
	"docs.docker.com",
	"docs.aws.amazon.com",
	"learn.microsoft.com",
	"cloud.google.com",
];

/** The version `spec`'s pattern reads from `stdout`, or undefined when it reads none. */
export function parseVersion(
	toolSpec: Pick<ToolSpec, "pattern">,
	stdout: string,
): string | undefined {
	const version = toolSpec.pattern.exec(stdout)?.[1];
	return version === undefined || version.length > 100 ? undefined : version;
}

/** Whether a Python version string (`3.12.3`) is one the Studio supports. */
export function isSupportedPython(version: string): boolean {
	const [major, minor] = version.split(".");
	return PYTHON_SUPPORTED.includes(`${major}.${minor}`);
}
