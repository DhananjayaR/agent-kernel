// Feature manifests (architecture.md, Features): how a feature joins the app. A feature's manifest.ts declares its
// title (the command palette's prefix), its tab, its routes, its app commands, the job kinds it owns and the command that shows it (the background job
// notice), and the kernel capabilities it uses; app/features.ts lists the manifests and
// app/registry.ts builds the shell's tabs, the router's routes, the command list and the shortcut map from them.
// Adding a feature never edits the shell. A manifest is checked when it is defined.
//
// P2 (ruling 20): a route is in the shell (the default) or `bare`, outside it (Welcome, shown when no project is
// open). A feature reaches the shell's fixed places through three slots, each filled by exactly one feature (the
// registry refuses a second): `statusBar` (the status bar), `commandsPanel` (the Commands view in the bottom panel,
// and on Welcome in a dialog) and `shellBanner` (a full-width banner under the top bar). An empty slot leaves the
// shell's own not-yet state in its place.
import type { JobKindName } from "@ak-studio/contract";
import type { ReactNode } from "react";
import type { AppCommand } from "./command";

/** A tab in the shell's top bar: its label (from the feature's strings), its route path and its place. */
export interface FeatureTab {
	label: string;
	/** The path of one of the feature's routes, which the tab shows: `/canvas`. */
	path: string;
	/** Tabs are shown by ascending order. */
	order: number;
}

/** A screen the router mounts at `path` (hash history: `#/canvas`). */
export interface FeatureRoute {
	path: string;
	component: () => ReactNode;
	/** In the shell (the default: shown while a project is open), or bare, outside it (shown with no project). */
	layout?: "shell" | "bare";
}

/** The shell's places a feature may fill: each a component, rendered by the shell (Root) where the place is. */
export interface FeatureSlots {
	/** The status bar, in place of the shell's own. */
	statusBar?: () => ReactNode;
	/** The Commands view: the bottom panel's Commands tab, and the Commands dialog on Welcome. */
	commandsPanel?: () => ReactNode;
	/** A full-width banner under the top bar. */
	shellBanner?: () => ReactNode;
}

export type SlotName = keyof FeatureSlots;

export interface FeatureManifest {
	/** The feature's folder name under features/ (kebab-case); its tab's id. */
	id: string;
	/**
	 * The feature's name as people read it, from its strings module ("Deploy", "About"): the command palette shows
	 * it before each of its commands ("About: Run the demo job").
	 */
	title: string;
	tab?: FeatureTab;
	routes?: readonly FeatureRoute[];
	commands: readonly AppCommand[];
	/**
	 * The job kinds (job operation names, `about.demoJob`; a name that is not one fails the typecheck) the feature
	 * owns: their background job notices go on its tab, and "Show" focuses it. Each contract job kind is owned by
	 * exactly one feature (a registry test).
	 */
	jobs?: readonly JobKindName[];
	/**
	 * The id of the command that brings the feature on screen (the background job notice's "Show"): one of its own
	 * commands, or another feature's when it has no screen of its own (the Commands feature's is the shell's
	 * `shell.showCommands`). The registry checks that some feature declares it.
	 */
	show?: string;
	/** Every kernel capability (catalog id) the feature uses; a test checks each is in the catalog. */
	capabilities: readonly string[];
	/** The shell's places this feature fills; no two features fill one (the registry refuses it). */
	slots?: FeatureSlots;
}

const FEATURE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const ROUTE_PATH = /^\/[a-z0-9-]+(?:\/[a-z0-9-]+|\/\$[a-zA-Z]+)*$/;

/** Defines a feature's manifest; throws for an id, path or tab it cannot accept (a bug in the manifest). */
export function defineFeature(manifest: FeatureManifest): FeatureManifest {
	const fail = (why: string): never => {
		throw new Error(`feature ${manifest.id}: ${why}`);
	};
	if (!FEATURE_ID.test(manifest.id)) fail("its id is not kebab-case");
	if (manifest.title.trim() === "") fail("it has no title");
	const paths = (manifest.routes ?? []).map((route) => route.path);
	for (const path of paths)
		if (!ROUTE_PATH.test(path)) fail(`route path ${path} is not /kebab-case`);
	if (new Set(paths).size !== paths.length) fail("a route path is repeated");
	if (new Set(manifest.jobs ?? []).size !== (manifest.jobs ?? []).length)
		fail("a job kind is listed twice");
	if (manifest.tab) {
		if (manifest.tab.label.trim() === "") fail("its tab has no label");
		if (!paths.includes(manifest.tab.path))
			fail(`its tab's path ${manifest.tab.path} is not one of its routes`);
		if (
			manifest.routes?.some(
				(route) => route.path === manifest.tab?.path && route.layout === "bare",
			)
		)
			fail(`its tab's path ${manifest.tab.path} is a bare route`);
	}
	return Object.freeze({ ...manifest });
}
