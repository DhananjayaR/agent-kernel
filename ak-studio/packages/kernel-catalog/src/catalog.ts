// createCatalog: the one API over the entries, and the version-support helpers. Pure; imports only the package's
// own files.

import { CAPABILITIES, FLOOR, KNOWN_UP_TO } from "./entries";
import type { Capability, CapabilityCatalog, CapabilityStatus } from "./index";
import { compareVersions, parseVersion, type Version } from "./version";

function mustParse(text: string): Version {
	const parsed = parseVersion(text);
	if (parsed === undefined) throw new Error(`not an OAK version: ${text}`);
	return parsed;
}

/** A catalog over `entries`: `status` answers available, needs-upgrade (below `since`) or removed (at or above `until`). */
export function createCatalog(
	entries: readonly Capability[],
): CapabilityCatalog {
	const byId = new Map<string, Capability>();
	for (const entry of entries) {
		if (byId.has(entry.id))
			throw new Error(`duplicate capability id ${entry.id}`);
		byId.set(entry.id, entry);
	}
	return Object.freeze({
		has: (id: string) => byId.has(id),
		get: (id: string) => byId.get(id),
		status: (id: string, version: string): CapabilityStatus => {
			const entry = byId.get(id);
			if (entry === undefined) {
				throw new Error(`the capability catalog has no entry for ${id}`);
			}
			const v = mustParse(version);
			if (
				entry.until !== undefined &&
				compareVersions(v, mustParse(entry.until)) >= 0
			) {
				return "removed";
			}
			return compareVersions(v, mustParse(entry.since)) < 0
				? "needs-upgrade"
				: "available";
		},
	});
}

/** The catalog over the in-tree entries. */
export const KERNEL_CATALOG: CapabilityCatalog = createCatalog(CAPABILITIES);

/** How a project's version sits against what Studio knows: below the floor, supported, or newer than KNOWN_UP_TO. */
export function supportOf(
	version: string,
): "supported" | "belowFloor" | "newer" {
	const v = mustParse(version);
	if (compareVersions(v, mustParse(FLOOR)) < 0) return "belowFloor";
	if (compareVersions(v, mustParse(KNOWN_UP_TO)) > 0) return "newer";
	return "supported";
}

/** The version to ask the catalog about: a newer version answers KNOWN_UP_TO, anything else itself. */
export function effectiveVersion(version: string): string {
	return supportOf(version) === "newer" ? KNOWN_UP_TO : version;
}
