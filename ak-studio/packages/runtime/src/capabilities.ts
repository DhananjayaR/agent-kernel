// CatalogCapabilityChecker: whether an open project's OAK version has a kernel capability (P2-plan rulings 9 and
// 10). It holds each open project's KernelVersionState, which KernelService writes (P2 Task 9) and clears when the
// project closes, and answers the registry's check before a gated operation's handler runs. createCore builds one
// over the catalog the host passes (KERNEL_CATALOG in the app and the mock), so both have it before any operation
// names a capability.
//
// "unknown" is not "no project": a project whose version is still being read, cannot be read, or is known only as
// a constraint with no lower bound answers "unknown", and the registry refuses with `kernel.versionUnknown`. A
// gated operation asked with no `projectId` is a bug in its contract and answers "unknown" too (fails closed).
import type {
	KernelVersionState,
	Operation,
	ProjectId,
} from "@ak-studio/contract";
import {
	type CapabilityCatalog,
	effectiveVersion,
	parseVersion,
} from "@ak-studio/kernel-catalog";
import type { CapabilityChecker } from "./registry";

/** What a project's version has of a capability, or "unknown" when there is no version to compare. */
export type CapabilityAnswer = ReturnType<CapabilityChecker["status"]>;

export interface CatalogCapabilityCheckerOptions {
	catalog: CapabilityCatalog;
}

export class CatalogCapabilityChecker implements CapabilityChecker {
	readonly #catalog: CapabilityCatalog;
	readonly #states = new Map<ProjectId, KernelVersionState>();

	constructor(options: CatalogCapabilityCheckerOptions) {
		this.#catalog = options.catalog;
	}

	/** Records what is known of `projectId`'s OAK version, replacing what was there. */
	set(projectId: ProjectId, state: KernelVersionState): void {
		this.#states.set(projectId, state);
	}

	/** Forgets `projectId` (it closed): its gated operations answer "unknown" until it is set again. */
	clear(projectId: ProjectId): void {
		this.#states.delete(projectId);
	}

	/** The reason `projectId`'s version is unknown (its unknown state's `reason`); undefined in any other state. */
	unknownReason(projectId?: ProjectId): string | undefined {
		if (projectId === undefined) return undefined;
		const state = this.#states.get(projectId);
		return state?.state === "unknown" ? state.reason : undefined;
	}

	/**
	 * The status of `capability` for `projectId`'s gate version, a version above KNOWN_UP_TO compared as
	 * KNOWN_UP_TO. "unknown" with no project, a project never set, or a state with no gate version. An id the catalog
	 * lacks throws (the catalog's rule; capabilities.test.ts keeps the contract's ids in the catalog).
	 */
	status(capability: string, projectId?: ProjectId): CapabilityAnswer {
		if (projectId === undefined) return "unknown";
		const state = this.#states.get(projectId);
		if (state?.state !== "resolved" || state.gateVersion === undefined)
			return "unknown";
		if (parseVersion(state.gateVersion) === undefined) return "unknown";
		return this.#catalog.status(
			capability,
			effectiveVersion(state.gateVersion),
		);
	}
}

/** Each operation that names a capability `catalog` lacks, with that id: none is the contract's rule. */
export function capabilitiesNotInCatalog(
	operations: readonly Operation[],
	catalog: CapabilityCatalog,
): { operation: string; capability: string }[] {
	return operations.flatMap((op) =>
		op.capability === undefined || catalog.has(op.capability)
			? []
			: [{ operation: op.name, capability: op.capability }],
	);
}
