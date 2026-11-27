// What the status bar's version popover and the below-floor banner need from the kernel catalog (P2 Task 15), here in
// shared/ because features import shared and ui only: the floor as people read it ("0.10", not "0.10.0"), the upgrade
// command for a `since` built from the project's own dependency line (kernel-catalog's upgradeCommand, as
// useKernelCatalog builds it for the version gates), and OAK's release notes page.
import type { KernelReading } from "@ak-studio/contract";
import {
	upgradeCommand as buildUpgradeCommand,
	RELEASE_NOTES_URL,
} from "@ak-studio/kernel-catalog";

export { RELEASE_NOTES_URL };

/** A version as people read it: a zero patch is left off ("0.10.0" is "0.10"); anything else as it is. */
export function shortVersion(version: string): string {
	return /^\d+\.\d+\.0$/.test(version) ? version.slice(0, -2) : version;
}

/**
 * `uv add "agentkernel[<the project's extras>]>=<since>"`, from the project's own dependency line (`dependency`,
 * already filtered for the shell); none when the project has no such line, or `since` is not a plain version.
 */
export function upgradeCommandFor(
	dependency: KernelReading["dependency"],
	since: string,
): string | undefined {
	if (dependency === undefined) return undefined;
	try {
		return buildUpgradeCommand(dependency, since);
	} catch {
		return undefined;
	}
}
