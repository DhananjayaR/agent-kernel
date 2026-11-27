// The `agentkernel` entry in `uv.lock` (P2 spec 2.4, the second version source; ruling 12): the lock is TOML, parsed
// with smol-toml, and its `[[package]]` tables are searched for agentkernel's. A pure function over text; KernelService
// reads the file through the scope's ProjectFs.
import { parse } from "smol-toml";
import { normaliseName } from "./pyproject";

/** `uv.lock` is not valid TOML. */
export class LockUnreadableError extends Error {
	constructor(cause: unknown) {
		super(
			`not valid TOML: ${cause instanceof Error ? cause.message : String(cause)}`,
		);
		this.name = "LockUnreadableError";
	}
}

/** The version `uv.lock` locks agentkernel to, or undefined when it locks none. Throws LockUnreadableError for bad TOML. */
export function readLockedVersion(lockText: string): string | undefined {
	let lock: Record<string, unknown>;
	try {
		lock = parse(lockText) as Record<string, unknown>;
	} catch (err) {
		throw new LockUnreadableError(err);
	}
	const packages = lock.package;
	if (!Array.isArray(packages)) return undefined;
	for (const entry of packages) {
		if (typeof entry !== "object" || entry === null) continue;
		const { name, version } = entry as { name?: unknown; version?: unknown };
		if (
			typeof name === "string" &&
			normaliseName(name) === "agentkernel" &&
			typeof version === "string"
		) {
			return version;
		}
	}
	return undefined;
}
