// The Toolchain operations (architecture.md, The contract), collected into `operations` in operations.ts: the
// tools a person needs (P2 ruling 16), each found, missing or (Python only) on the wrong version, with the path,
// version and install page that go with it. `toolchain.detect` is the job that checks them, one visible command per
// tool; `toolchain.status` answers what the last check found. Builders come from ./shapes, never ./operations (that
// would be an import cycle). Inputs are strict objects; outputs are plain objects, so undeclared fields are
// stripped before they cross the bridge.
import "./zodConfig";
import { z } from "zod";
import { job, query } from "./shapes";

/** The tools the Studio looks for, in the order the Welcome screen lists them. */
export const TOOL_IDS = [
	"python",
	"uv",
	"git",
	"claude",
	"terraform",
	"docker",
	"aws",
	"az",
	"gcloud",
] as const;

export const ToolId = z.enum(TOOL_IDS);
export type ToolId = z.infer<typeof ToolId>;

/** How much the Studio needs a tool: `required` (Python, uv), `feature` (what one feature needs), `optional` (git). */
export const ToolTier = z.enum(["required", "feature", "optional"]);
export type ToolTier = z.infer<typeof ToolTier>;

/**
 * One tool's state. `wrongVersion` exists only for Python (not 3.12 or 3.13). `version` is absent when the tool ran
 * but printed nothing the Studio can read. `path` is the program that answered: its name when found on the path, the
 * full path when `uv python find` found it. `installUrl` (an https page) is present only when the state is not `found`.
 */
export const toolStateSchema = z.object({
	id: ToolId,
	tier: ToolTier,
	state: z.enum(["found", "missing", "wrongVersion"]),
	version: z.string().max(100).optional(),
	path: z.string().max(1000).optional(),
	/** `path` with the home folder as `~` ("~/.local/bin/uv"), present only when the path is under it. */
	displayPath: z.string().max(1000).optional(),
	via: z.enum(["path", "uv"]).optional(),
	installUrl: z.string().max(500).optional(),
});
export type ToolState = z.infer<typeof toolStateSchema>;

/** The most tools one answer lists (there is one entry per ToolId). */
const MAX_TOOLS = 20;

/** What the last check found, in memory only: `tools` is empty and `checkedAt` absent before the first check. */
export const toolchainStatus = query({
	name: "toolchain.status",
	input: z.strictObject({}),
	output: z.object({
		tools: z.array(toolStateSchema).max(MAX_TOOLS),
		/** Milliseconds since the epoch when the last check ended. */
		checkedAt: z.number().int().nonnegative().optional(),
	}),
});

/** Checks every tool with one visible command each (at most four at once, ten seconds each). */
export const toolchainDetect = job({
	name: "toolchain.detect",
	input: z.strictObject({}),
	result: z.object({ tools: z.array(toolStateSchema).max(MAX_TOOLS) }),
	title: "Check the toolchain",
	cancellable: true,
	survivesQuit: false,
	// Read-only: quitting or closing the project stops it without asking.
	askBeforeStopping: false,
});
