// What the status feature's tests and stories script on the mock (imported by them only, never by the app): the
// mock's own launcher with a git that answers a branch, and the fixture project's interpreter answering the version
// probe another way (a newer OAK, output that is not the probe's, or no answer at all until stopped). Each wraps
// `defaultMockLauncherScript`, so every other tool still answers as on the default machine.
import {
	defaultMockLauncherScript,
	MOCK_PROBE_ANSWER,
	MOCK_PROJECT_PYTHON,
} from "../../../shared/bridge/mockToolchain";
import {
	MOCK_PROJECT_ROOT,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";

/** What a scripted process does (the runtime's FakeLaunchScript, reached through the mock's options). */
type FakeLaunchScript = Awaited<
	ReturnType<NonNullable<MockTransportOptions["launcherScript"]>>
>;

type Request = { executable: string; args: readonly string[] };
type Script = (request: Request) => FakeLaunchScript;

/** The branch the scripted git answers. */
export const STORY_BRANCH = "main";

/** A git repository's HEAD, for the fixture folder (`backend.projectFs(root).setFile(".git/HEAD", ...)`). */
export const GIT_HEAD = `ref: refs/heads/${STORY_BRANCH}\n`;

/** The fixture project's folder in the mock. */
export const PROJECT_ROOT = MOCK_PROJECT_ROOT;

const isProbe = (request: Request) =>
	request.executable === MOCK_PROJECT_PYTHON && request.args[0] === "-I";

/** The default machine, with `git rev-parse --abbrev-ref HEAD` answering `branch` and the probe as `probe` says. */
export function statusScript(
	options: {
		branch?: string;
		probe?: (request: Request) => FakeLaunchScript;
	} = {},
): Script {
	return (request) => {
		if (request.args.includes("rev-parse"))
			return { output: [["stdout", `${options.branch ?? STORY_BRANCH}\n`]] };
		if (options.probe && isProbe(request)) return options.probe(request);
		return defaultMockLauncherScript(request);
	};
}

/** The fixture's environment as the default machine has it: OAK 0.10.2 installed. */
export const installedProbe = (): FakeLaunchScript => ({
	output: [["stdout", `${JSON.stringify(MOCK_PROBE_ANSWER)}\n`]],
});

/** The environment has an OAK newer than this Studio knows. */
export const newerProbe = (): FakeLaunchScript => ({
	output: [
		[
			"stdout",
			`${JSON.stringify({ ...MOCK_PROBE_ANSWER, version: "0.12.0" })}\n`,
		],
	],
});

/** The interpreter prints something that is not the probe's answer: the environment cannot be read. */
export const garbledProbe = (): FakeLaunchScript => ({
	output: [["stderr", "Fatal Python error: init_fs_encoding\n"]],
	exitCode: 1,
});

/** The interpreter never answers (until the resolve is stopped). */
export const hangingProbe = (): FakeLaunchScript => ({ hang: true });
