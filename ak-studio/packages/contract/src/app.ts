// The App domain's operations declared outside operations.ts (P2-plan Task 9; the older `app.*` operations, the
// app's identity and preferences, are declared in operations.ts itself): `app.openExternal`, the one way the window
// opens a link, since the window itself opens none (security.ts denies window-open and navigation). Desktop-only:
// the shell's opener lives in the main process. Builders come from ./shapes, never ./operations (that would be an
// import cycle). Inputs are strict objects; outputs are plain objects.
import "./zodConfig";
import { z } from "zod";
import { ERROR_CODES } from "./errors";
import { command } from "./shapes";

/** The longest address `app.openExternal` takes. */
export const MAX_EXTERNAL_URL = 2048;

/**
 * Opens an https page in the person's browser. Only a page on the fixed list of hosts (the OAK docs and release
 * notes, the toolchain's install pages) is opened; any other address answers `app.linkNotAllowed`. The address is
 * only bounded here: whether it is allowed is the main process's decision, so `http:` or `javascript:` answers that
 * code rather than invalid input.
 */
export const appOpenExternal = command({
	name: "app.openExternal",
	input: z.strictObject({ url: z.string().min(1).max(MAX_EXTERNAL_URL) }),
	output: z.object({}),
	errors: [ERROR_CODES.linkNotAllowed],
});
