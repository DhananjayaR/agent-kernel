// `pnpm check-kernel-probe [python]`: runs KernelService's environment probe (PROBE_SCRIPT, from
// packages/runtime/src/kernel/probe.ts) with a real interpreter, as the Studio runs it (`-I -c <script>`, 15
// seconds at most), and checks the answer: one line of JSON that parseProbe reads, naming agentkernel's own version
// (the `version` in the pyproject.toml of the ak-py the environment belongs to). The interpreter is
// ak-py/.venv/bin/python (`.venv\Scripts\python.exe` on Windows) unless one is given; when there is none it says so
// and passes. Not part of `pnpm lint` (P2-plan ruling 21): the unit tests and the end-to-end tests use stub
// interpreters, and this is the check that the stubs and the real thing agree.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// probe.ts imports nothing and uses only erasable types, so Node loads it as it is.
import {
	FRAMEWORK_MODULES,
	PROBE_SCRIPT,
	parseProbe,
} from "../packages/runtime/src/kernel/probe.ts";

const STUDIO = fileURLToPath(new URL("../", import.meta.url));
const windows = process.platform === "win32";
const python = resolve(
	process.argv[2] ??
		join(
			STUDIO,
			"..",
			"ak-py",
			windows ? ".venv\\Scripts\\python.exe" : ".venv/bin/python",
		),
);

if (!existsSync(python)) {
	console.log(
		`check-kernel-probe: no environment at ${python}: nothing to check (create one with \`uv sync\` in ak-py/)`,
	);
	process.exit(0);
}

// <ak-py>/.venv/bin/python (or .venv\Scripts\python.exe): the ak-py folder is three levels up.
const akPy = dirname(dirname(dirname(python)));
const pyproject = join(akPy, "pyproject.toml");
const expected = existsSync(pyproject)
	? /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(pyproject, "utf8"))?.[1]
	: undefined;

let stdout;
try {
	stdout = execFileSync(python, ["-I", "-c", PROBE_SCRIPT], {
		cwd: akPy,
		encoding: "utf8",
		timeout: 15_000,
	});
} catch (err) {
	console.error(
		`check-kernel-probe: ${python} failed to run the probe: ${err instanceof Error ? err.message : String(err)}`,
	);
	process.exit(1);
}

const answer = parseProbe(stdout);
const failures = [];
if (answer === undefined) {
	failures.push(
		`the answer is not the probe's JSON: ${JSON.stringify(stdout)}`,
	);
} else {
	if (answer.version === undefined)
		failures.push("the answer names no agentkernel version");
	else if (expected !== undefined && answer.version !== expected)
		failures.push(
			`the answer names agentkernel ${answer.version}, but ${pyproject} says ${expected}`,
		);
	if (!/^3\.\d+\.\d+$/.test(answer.python))
		failures.push(`the Python version reads ${JSON.stringify(answer.python)}`);
}

if (failures.length > 0) {
	for (const failure of failures)
		console.error(`check-kernel-probe: ${failure}`);
	process.exit(1);
}
console.log(
	`check-kernel-probe OK: agentkernel ${answer.version} on Python ${answer.python}; frameworks found: ${
		answer.frameworks.length > 0 ? answer.frameworks.join(", ") : "none"
	} (of ${Object.keys(FRAMEWORK_MODULES).join(", ")})`,
);
