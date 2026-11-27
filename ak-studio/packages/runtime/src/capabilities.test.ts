// CatalogCapabilityChecker's tests (P2-plan rulings 9 and 10): it answers each open project's capability status
// from the version state KernelService writes, "unknown" for every state that has no version to compare, and a
// version above KNOWN_UP_TO as KNOWN_UP_TO. Also the contract rule moved here from packages/contract: every
// capability an operation names is in the kernel catalog.
import {
	command,
	type KernelVersionState,
	operations,
} from "@ak-studio/contract";
import {
	CAPABILITIES,
	type CapabilityCatalog,
	createCatalog,
	KERNEL_CATALOG,
	KNOWN_UP_TO,
} from "@ak-studio/kernel-catalog";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
	CatalogCapabilityChecker,
	capabilitiesNotInCatalog,
} from "./capabilities";

/** A small catalog: one capability from 0.9.0, one from 0.10.0, one removed in 0.10.2. */
const catalog: CapabilityCatalog = createCatalog([
	{ id: "t.old", title: "Old", since: "0.9.0" },
	{ id: "t.new", title: "New", since: "0.10.0" },
	{ id: "t.gone", title: "Gone", since: "0.9.0", until: "0.10.2" },
]);

function resolved(
	gateVersion: string | undefined,
	version = gateVersion ?? ">=0",
): KernelVersionState {
	return {
		state: "resolved",
		version,
		source: "lock",
		installed: false,
		support: "supported",
		...(gateVersion === undefined ? {} : { gateVersion }),
	};
}

describe("CatalogCapabilityChecker", () => {
	it("answers the catalog's status for the project's gate version: available, needs-upgrade or removed", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		checker.set("p1", resolved("0.9.5"));
		expect(checker.status("t.old", "p1")).toBe("available");
		expect(checker.status("t.new", "p1")).toBe("needs-upgrade");
		expect(checker.status("t.gone", "p1")).toBe("available");
		checker.set("p1", resolved("0.10.2"));
		expect(checker.status("t.new", "p1")).toBe("available");
		expect(checker.status("t.gone", "p1")).toBe("removed");
	});

	it("keeps each project's state apart", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		checker.set("p1", resolved("0.9.5"));
		checker.set("p2", resolved("0.10.0"));
		expect(checker.status("t.new", "p1")).toBe("needs-upgrade");
		expect(checker.status("t.new", "p2")).toBe("available");
	});

	it("answers unknown for every state with no version to compare", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		// Never written: KernelService has not answered yet.
		expect(checker.status("t.old", "p1")).toBe("unknown");
		const states: [string, KernelVersionState][] = [
			["resolving", { state: "resolving" }],
			["unknown", { state: "unknown", reason: "No pyproject.toml." }],
			["a constraint with no lower bound", resolved(undefined, "<0.11")],
			["a gate version that is not a version", resolved("latest")],
		];
		for (const [name, state] of states) {
			checker.set("p1", state);
			expect(checker.status("t.old", "p1"), name).toBe("unknown");
		}
	});

	it("says why a project's version is unknown, from its state: the reason only for an unknown state", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		expect(checker.unknownReason("p1")).toBeUndefined();
		checker.set("p1", { state: "resolving" });
		expect(checker.unknownReason("p1")).toBeUndefined();
		checker.set("p1", {
			state: "unknown",
			reason: "pyproject.toml has no lower bound for agentkernel.",
			cause: "noLowerBound",
		});
		expect(checker.unknownReason("p1")).toBe(
			"pyproject.toml has no lower bound for agentkernel.",
		);
		checker.set("p1", resolved("0.10.2"));
		expect(checker.unknownReason("p1")).toBeUndefined();
		expect(checker.unknownReason()).toBeUndefined();
	});

	it("answers unknown with no project: a gated operation without a projectId is a bug, and fails closed", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		checker.set("p1", resolved("0.10.2"));
		expect(checker.status("t.old")).toBe("unknown");
	});

	it("forgets a project when it is cleared", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		checker.set("p1", resolved("0.10.2"));
		checker.clear("p1");
		expect(checker.status("t.old", "p1")).toBe("unknown");
		// Clearing a project it never had is harmless.
		expect(() => checker.clear("p2")).not.toThrow();
	});

	it("gates a version above KNOWN_UP_TO as KNOWN_UP_TO, for every capability in the kernel catalog", () => {
		const checker = new CatalogCapabilityChecker({ catalog: KERNEL_CATALOG });
		checker.set("newer", resolved("99.0.0"));
		checker.set("known", resolved(KNOWN_UP_TO));
		for (const { id } of CAPABILITIES) {
			expect(checker.status(id, "newer"), id).toBe(checker.status(id, "known"));
		}
	});

	it("throws for an id the catalog lacks (a bug the contract test below catches first)", () => {
		const checker = new CatalogCapabilityChecker({ catalog });
		checker.set("p1", resolved("0.10.2"));
		expect(() => checker.status("t.typo", "p1")).toThrow(
			/no entry for t\.typo/,
		);
	});
});

describe("capabilities in the contract", () => {
	it("names only capabilities in the kernel catalog", () => {
		expect(
			capabilitiesNotInCatalog(Object.values(operations), KERNEL_CATALOG),
		).toEqual([]);
	});

	it("reports an operation naming an id the catalog lacks", () => {
		const planted = command({
			name: "t.planted",
			input: z.strictObject({ projectId: z.string() }),
			output: z.object({}),
			capability: "framework.typo",
		});
		const fine = command({
			name: "t.fine",
			input: z.strictObject({ projectId: z.string() }),
			output: z.object({}),
			capability: "framework.maf",
		});
		expect(
			capabilitiesNotInCatalog(
				[...Object.values(operations), planted, fine],
				KERNEL_CATALOG,
			),
		).toEqual([{ operation: "t.planted", capability: "framework.typo" }]);
	});
});
