// The Kernel operations (P2 spec 2.4; P2-plan Task 9), collected into `operations` in operations.ts: what an open
// project's OAK version is and where it came from (`kernel.version`), and the job that reads it again after a change
// (`kernel.resolve`, owned by the `status` feature). Named by domain, not by screen (ruling 4): the app, Welcome's
// recent list and the status bar all read them. Builders come from ./shapes, never ./operations (that would be an
// import cycle). Inputs are strict objects; outputs are plain objects, so undeclared fields are stripped before they
// cross the bridge.
import "./zodConfig";
import { z } from "zod";
import { kernelVersionStateSchema, ProjectId } from "./domain";
import { ERROR_CODES } from "./errors";
import { job, query } from "./shapes";

/**
 * Whether the project's own environment (`.venv`) answered: it did (`ready`), there is no interpreter there (`none`),
 * or one is there but gave no usable answer in time (`unreadable`).
 */
export const PythonEnvironment = z.enum(["ready", "none", "unreadable"]);
export type PythonEnvironment = z.infer<typeof PythonEnvironment>;

/**
 * An open project's OAK version (`version`: show `version.version`, gate on `version.gateVersion`), its Python
 * version and environment, the frameworks installed in it (of the eight; empty with no environment), the extras on
 * its own `agentkernel` line, the command that upgrades it to the newest version this Studio knows (keeping those
 * extras), and the Studio's own bounds: `knownUpTo` (KNOWN_UP_TO) and `floor` (FLOOR). Before the first answer the
 * version is `resolving`.
 */
export const kernelReadingSchema = z.object({
	version: kernelVersionStateSchema,
	pythonVersion: z.string().optional(),
	pythonEnvironment: PythonEnvironment,
	frameworks: z.array(z.string()),
	extras: z.array(z.string()),
	upgradeCommand: z.string().optional(),
	knownUpTo: z.string(),
	floor: z.string(),
});
export type KernelReading = z.infer<typeof kernelReadingSchema>;

/** What the Studio knows of an open project's OAK version now (it never runs anything; `kernel.resolve` does). */
export const kernelVersion = query({
	name: "kernel.version",
	input: z.strictObject({ projectId: ProjectId }),
	output: kernelReadingSchema,
	errors: [ERROR_CODES.projectNotOpen],
});

/**
 * Reads the project's OAK version again (after `pyproject.toml` or `uv.lock` changed): `uv.lock` and the constraint
 * first, then the project's own interpreter, each answer announced as `domain.changed` for `kernel`. Its result is
 * the last answer.
 */
export const kernelResolve = job({
	name: "kernel.resolve",
	input: z.strictObject({ projectId: ProjectId }),
	result: z.object({ version: kernelVersionStateSchema }),
	errors: [ERROR_CODES.projectNotOpen],
	title: "Find the OAK version",
	cancellable: true,
	survivesQuit: false,
});
