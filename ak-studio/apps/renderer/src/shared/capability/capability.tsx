// What the open project's OAK version can do (architecture.md, OAK versions in the code): `useCapability(id)`
// answers `available`, `needs-upgrade` or `removed` from the kernel capability catalog, for the version the
// CatalogProvider is given, or `unknown` when the provider says the project's version is not known (still being
// read, or it cannot be read: P2-plan ruling 10). No feature writes its own version check. P2's KernelService feeds
// the provider (the app's Root mounts it from useKernelCatalog): the version the project uses, for the notices to
// show (`version`), the version gates compare with (`gateVersion`: KNOWN_UP_TO for a newer project; a constraint's
// lower bound for one known only by its constraint), whether it is known, and why not when it is not.
//
// An id the catalog does not have is a bug (a typo, or an entry not yet added): in development and tests it
// throws, so it is found at once; in a production build it answers "available", so a slip never hides a working
// control, and logs once per id.
//
// Commands are gated outside React too: `runCommand` refuses a command whose capability the project lacks, and the
// command palette (mounted in the shell, perhaps above any provider) lists it with the reason. Both read the
// capability scope, a small store the mounted CatalogProvider writes its catalog and version into, through
// `capabilityGate`. With no provider (no project open) nothing is gated: there is no version to compare, and a
// command that makes no sense without a project hides itself with `when`. A project open whose version is not known
// is not that case: every gate closes with "OAK version unknown".
//
// The provider also takes P2's upgrade command builder and docs opener, which the version gate
// (patterns/CapabilityGate.tsx) reads with `useCapabilityNotice` to say why and what to do. The command is shown to
// copy, never run.
import {
	type Capability,
	type CapabilityCatalog,
	type CapabilityStatus,
	KERNEL_CATALOG,
} from "@ak-studio/kernel-catalog";
import {
	createContext,
	type ReactNode,
	useContext,
	useLayoutEffect,
	useMemo,
} from "react";
import { create } from "zustand";
import { capabilityStrings } from "./strings";

/**
 * The capability catalog the app uses: the kernel catalog. The one place it is chosen: the provider's default below,
 * and what the manifest test (app/registry.test.ts) checks every capability a manifest names against.
 */
export const APP_CATALOG: CapabilityCatalog = KERNEL_CATALOG;

/** What a project's version has of a capability, or `unknown` while a project is open and its version is not known. */
export type CapabilityState = CapabilityStatus | "unknown";

interface CatalogContextValue {
	catalog: CapabilityCatalog;
	/** The project's OAK version as the notices show it; undefined with no project. */
	version: string | undefined;
	/** `version` is the project's constraint (">=0.10"), nothing installed or locked. */
	versionIsConstraint?: boolean | undefined;
	/**
	 * The version gates compare with; undefined with no project, when no capability can be asked about. The
	 * provider defaults it to `version`.
	 */
	gateVersion?: string | undefined;
	/** Why the version is not known (the runtime's words, saying what to do), when it is not and the runtime said. */
	unknownReason?: string | undefined;
	/**
	 * Whether the project's version is known: false while a project is open and its version is still being read or
	 * cannot be read. Absent with no provider (no project), when nothing is gated.
	 */
	versionKnown?: boolean;
	/** The upgrade command for a lower bound (P2: from the project's own dependency line, keeping its extras). */
	upgradeCommand?: ((since: string) => string) | undefined;
	/** Opens a capability's docs page (P2: through the main process; the window opens no links itself). */
	openDocs?: ((url: string) => void) | undefined;
}

/** No provider mounted: the app's catalog and no version. */
const NO_PROJECT_SCOPE: CatalogContextValue = Object.freeze({
	catalog: APP_CATALOG,
	version: undefined,
});

const CatalogContext = createContext<CatalogContextValue>(NO_PROJECT_SCOPE);

/**
 * The catalog and version of the mounted CatalogProvider (or none), for what cannot read the context: runCommand,
 * and the command palette. The provider writes it; nothing else should.
 */
export const useCapabilityScope = create<CatalogContextValue>()(
	() => NO_PROJECT_SCOPE,
);

export interface CatalogProviderProps {
	catalog: CapabilityCatalog;
	/**
	 * The project's OAK version as the notices show it ("This project uses OAK 0.12.0"; a constraint-only project's
	 * constraint, ">=0.10"); undefined when it is not known. Gates compare `gateVersion` when given, else this.
	 */
	version: string | undefined;
	/**
	 * Whether `version` is the project's constraint (">=0.10": known only from pyproject.toml, nothing installed or
	 * locked), so the notices say the project asks for it rather than uses it.
	 */
	versionIsConstraint?: boolean | undefined;
	/**
	 * The version capability gates compare with (P2: KernelVersionState's `gateVersion`, from KernelService: KNOWN_UP_TO
	 * for a newer project). Never shown. Defaults to `version`.
	 */
	gateVersion?: string | undefined;
	/** Why the version is not known, saying what to do (KernelVersionState's `reason`): every unknown gate shows it. */
	unknownReason?: string | undefined;
	/**
	 * Whether the project's version is known. False (or no `version`): every capability answers `unknown`, and every
	 * gate says "OAK version unknown".
	 */
	versionKnown: boolean;
	/**
	 * Builds the upgrade command for a lower bound ("0.12.0" to `uv add "agentkernel[openai]>=0.12"`). P2's
	 * KernelService builds it from the project's own dependency line, keeping its extras. The version gate shows it
	 * to copy and never runs it; without it, the gate says to upgrade with no command.
	 */
	upgradeCommand?: (since: string) => string;
	/** Opens a capability's docs page. Without it, the version gate shows no docs link. */
	openDocs?: (url: string) => void;
	children?: ReactNode;
}

/** Gives the views below it the catalog and the project's version, and writes both into the capability scope. */
export function CatalogProvider({
	catalog,
	version,
	versionIsConstraint,
	gateVersion = version,
	unknownReason,
	versionKnown,
	upgradeCommand,
	openDocs,
	children,
}: CatalogProviderProps) {
	const value = useMemo(
		() => ({
			catalog,
			version,
			versionIsConstraint,
			gateVersion,
			unknownReason,
			versionKnown,
			upgradeCommand,
			openDocs,
		}),
		[
			catalog,
			version,
			versionIsConstraint,
			gateVersion,
			unknownReason,
			versionKnown,
			upgradeCommand,
			openDocs,
		],
	);
	useLayoutEffect(() => {
		useCapabilityScope.setState(value, true);
		return () => {
			// A later provider may have taken over: only the scope this one wrote is reset.
			if (useCapabilityScope.getState() === value)
				useCapabilityScope.setState(NO_PROJECT_SCOPE, true);
		};
	}, [value]);
	return (
		<CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
	);
}

export interface CapabilityCheckOptions {
	/** Throw on an id the catalog lacks (development and tests), rather than answer "available" and log. */
	strict: boolean;
	log: (message: string) => void;
}

/** The ids already logged as unknown in a production build: each is logged once. */
const loggedUnknown = new Set<string>();

/** For tests: log unknown ids again. */
export function resetCapabilityLog(): void {
	loggedUnknown.clear();
}

/** The status of `id` for `version`, by the rules above. Pure apart from the log, so both builds' rules are tested. */
export function capabilityStatus(
	catalog: CapabilityCatalog,
	id: string,
	version: string | undefined,
	options: CapabilityCheckOptions,
): CapabilityStatus {
	if (catalog.has(id) && version !== undefined)
		return catalog.status(id, version);
	const problem = catalog.has(id)
		? `capability ${id} was asked about with no project version (no CatalogProvider above the view)`
		: `capability ${id} is not in the kernel capability catalog`;
	if (options.strict) throw new Error(problem);
	if (!loggedUnknown.has(id)) {
		loggedUnknown.add(id);
		options.log(`${problem}; treated as available`);
	}
	return "available";
}

const consoleLog = (message: string) => console.error(`[studio] ${message}`);

/** The version a scope's gates compare with (`gateVersion`, else `version`). */
function gateVersionOf(scope: CatalogContextValue): string | undefined {
	return scope.gateVersion ?? scope.version;
}

/** Whether a provider is mounted (a project is open) whose version is not known. */
function versionUnknown(scope: CatalogContextValue): boolean {
	return (
		scope.versionKnown !== undefined &&
		(!scope.versionKnown || gateVersionOf(scope) === undefined)
	);
}

/**
 * The state of `id` in `scope`: `unknown` while a project is open and its version is not known, else
 * `capabilityStatus`. An id the catalog lacks follows `capabilityStatus`'s rules first, so a typo is found whatever
 * the version.
 */
function capabilityState(
	scope: CatalogContextValue,
	id: string,
): CapabilityState {
	const options = {
		// Read on each call (not once at load), so a test can stub the build mode.
		strict: !import.meta.env.PROD,
		log: consoleLog,
	};
	if (scope.catalog.has(id) && versionUnknown(scope)) return "unknown";
	return capabilityStatus(scope.catalog, id, gateVersionOf(scope), options);
}

/**
 * Whether the project's OAK version has capability `id`, or `unknown` while its version is not known. Throws in
 * development and tests for an id the catalog lacks, and for a known id with no provider above the view.
 */
export function useCapability(id: string): CapabilityState {
	return capabilityState(useContext(CatalogContext), id);
}

/** What a version gate shows for a capability: its status, its catalog entry, and the project's version and tools. */
export interface CapabilityNotice {
	status: CapabilityState;
	/** The catalog's entry (its title, `since`, `until`, `replacedBy`, `docs`); none only for an unknown id in a build. */
	entry: Capability | undefined;
	/** The title of the capability that replaces it, when the entry names one the catalog knows. */
	replacement: string | undefined;
	/** The version the project uses, as the notice shows it (never the gate version). */
	version: string | undefined;
	/** `version` is the project's constraint, not a version it uses. */
	versionIsConstraint: boolean;
	/** Why the version is not known, when the status is `unknown` and the runtime said why. */
	unknownReason: string | undefined;
	upgradeCommand: string | undefined;
	openDocs: (() => void) | undefined;
}

/** `useCapability` with what the version gate needs to say why (CapabilityGate). */
export function useCapabilityNotice(id: string): CapabilityNotice {
	const status = useCapability(id);
	const {
		catalog,
		version,
		versionIsConstraint,
		unknownReason,
		upgradeCommand,
		openDocs,
	} = useContext(CatalogContext);
	const entry = catalog.get(id);
	const docs = entry?.docs;
	return {
		status,
		entry,
		replacement:
			entry?.replacedBy === undefined
				? undefined
				: (catalog.get(entry.replacedBy)?.title ?? entry.replacedBy),
		version,
		versionIsConstraint: versionIsConstraint === true,
		unknownReason: status === "unknown" ? unknownReason : undefined,
		upgradeCommand:
			status === "needs-upgrade" && entry && upgradeCommand
				? upgradeCommand(entry.since)
				: undefined,
		openDocs: docs !== undefined && openDocs ? () => openDocs(docs) : undefined,
	};
}

/** Whether something that needs a capability can run, and if not, why (the version gate's reason, in one line). */
export type CapabilityGateResult =
	| { readonly available: true }
	| {
			readonly available: false;
			readonly status: Exclude<CapabilityState, "available">;
			/** "Needs OAK 0.12.0", "Removed in OAK 0.14.0", "OAK version unknown". */
			readonly reason: string;
	  };

const AVAILABLE: CapabilityGateResult = Object.freeze({ available: true });

/**
 * The gate for capability `id` (none: available) in `scope` (default: the capability scope). With no provider (no
 * project) nothing is gated; with a project whose version is not known, it is closed with "OAK version unknown"
 * (see the header). An id the catalog lacks follows `capabilityStatus`'s rules: it throws in development and tests,
 * and is available in a production build.
 */
export function capabilityGate(
	id: string | undefined,
	scope: CatalogContextValue = useCapabilityScope.getState(),
): CapabilityGateResult {
	if (id === undefined) return AVAILABLE;
	const { catalog } = scope;
	const noProject = scope.versionKnown === undefined;
	if (noProject && gateVersionOf(scope) === undefined && catalog.has(id))
		return AVAILABLE;
	const status = capabilityState(scope, id);
	if (status === "available") return AVAILABLE;
	if (status === "unknown")
		return {
			available: false,
			status,
			// With the version state's reason when there is one (what to do), as the React gates say it.
			reason:
				scope.unknownReason === undefined
					? capabilityStrings.versionUnknown
					: capabilityStrings.versionUnknownBecause.replace(
							"{reason}",
							scope.unknownReason,
						),
		};
	const entry = catalog.get(id);
	const reason =
		status === "needs-upgrade"
			? entry?.since
				? capabilityStrings.needsUpgrade.replace("{since}", entry.since)
				: capabilityStrings.needsUpgradeUnknown
			: entry?.until
				? capabilityStrings.removed.replace("{until}", entry.until)
				: capabilityStrings.removedUnknown;
	return { available: false, status, reason };
}
