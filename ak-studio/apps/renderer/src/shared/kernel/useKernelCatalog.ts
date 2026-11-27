// useKernelCatalog: the CatalogProvider's props for the open project (P2 Task 12), read from `kernel.version`, so the
// app's Root mounts `<CatalogProvider {...useKernelCatalog(projectId)}>` above the shell. Two versions, never
// collapsed (KernelVersionState): `version` is what the notices show (the version the project uses; for a project
// known only by its constraint, the constraint itself, ">=0.10", never its padded lower bound) and `gateVersion` is
// what gates compare (KNOWN_UP_TO for a newer project). While the version is being read, or cannot be read, it is
// not known: every gate says "OAK version unknown", with the version state's reason when it has one.
//
// The upgrade command is built from the project's own dependency line (`kernel.version`'s `dependency`, already
// filtered for the shell) by kernel-catalog's `upgradeCommand`, for any `since` a gate needs; with no such line there
// is none, and the gate says to upgrade without one. A newer project needs no upgrade, so it gets none either. Docs
// links open through `app.openExternal` (the window opens no link itself). Both callbacks are stable while their
// inputs are, since the provider's value and the capability scope key on them.
import type { KernelVersionState, ProjectId } from "@ak-studio/contract";
import {
	upgradeCommand as buildUpgradeCommand,
	type CapabilityCatalog,
} from "@ak-studio/kernel-catalog";
import { useCallback, useMemo } from "react";
import { useAppOpenExternal } from "../app/api/useAppOpenExternal";
import { APP_CATALOG } from "../capability/capability";
import { useKernelVersion } from "./api/useKernelVersion";

/** What the CatalogProvider takes for the open project. */
export interface KernelCatalog {
	catalog: CapabilityCatalog;
	/** The version the project uses, as notices show it; undefined while not known. */
	version: string | undefined;
	/** `version` is the project's constraint (">=0.10"): known only from pyproject.toml, nothing installed or locked. */
	versionIsConstraint: boolean;
	/** The version gates compare with; undefined while not known. */
	gateVersion: string | undefined;
	versionKnown: boolean;
	/** Why the version is not known (the runtime's words), when it cannot be read. */
	unknownReason: string | undefined;
	upgradeCommand?: (since: string) => string;
	openDocs: (url: string) => void;
}

/** The version notices show: a constraint-only project's constraint, otherwise the version itself. */
export function displayVersion(
	state: KernelVersionState | undefined,
): string | undefined {
	if (state?.state !== "resolved") return undefined;
	return state.source === "constraint" && state.constraint !== undefined
		? state.constraint
		: state.version;
}

/** Whether the version notices show is the project's constraint (`displayVersion` answers it), not a version. */
export function isConstraintOnly(
	state: KernelVersionState | undefined,
): boolean {
	return (
		state?.state === "resolved" &&
		state.source === "constraint" &&
		state.constraint !== undefined
	);
}

/** The CatalogProvider's props for `projectId`, from `kernel.version`. */
export function useKernelCatalog(projectId: ProjectId): KernelCatalog {
	const reading = useKernelVersion(projectId).data;
	const state = reading?.version;
	const dependency = reading?.dependency;
	const newer = state?.state === "resolved" && state.support === "newer";
	const upgradeCommand = useMemo(
		() =>
			dependency === undefined || newer
				? undefined
				: (since: string) => buildUpgradeCommand(dependency, since),
		[dependency, newer],
	);
	const { mutate } = useAppOpenExternal();
	const openDocs = useCallback((url: string) => mutate({ url }), [mutate]);
	const gateVersion =
		state?.state === "resolved" ? state.gateVersion : undefined;
	return {
		catalog: APP_CATALOG,
		version: displayVersion(state),
		versionIsConstraint: isConstraintOnly(state),
		gateVersion,
		versionKnown: gateVersion !== undefined,
		unknownReason: state?.state === "unknown" ? state.reason : undefined,
		...(upgradeCommand === undefined ? {} : { upgradeCommand }),
		openDocs,
	};
}
