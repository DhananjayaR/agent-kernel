// The app registry: everything the shell and the router need from the feature manifests (features.ts), built once.
// The tabs (by their `order`), the routes, the command list (handed to runCommand, shared/commands/runCommand.ts,
// so any feature can run any command without importing it), the same list with each feature's title (what the
// command palette shows), the capabilities the manifests name, and the shortcut map per platform, and which
// feature owns each job kind and which command shows it (the background job notice), which routes are in the shell
// and which are bare (Welcome; P2 ruling 20), and the shell's slots, each from the one feature that fills it.
// The shell and the router import this module, never a feature. A manifest list it cannot accept (two features with
// one id, two commands with one id, a command outside its feature's namespace, two routes at one path, two owners
// of one job kind, two features filling one slot) throws as the app loads.
import type { AppCommand } from "../shared/commands/command";
import type {
	FeatureManifest,
	FeatureRoute,
	FeatureSlots,
	SlotName,
} from "../shared/commands/feature";
import { setCommands } from "../shared/commands/runCommand";
import {
	buildShortcutMap,
	type ShortcutPlatform,
} from "../shared/commands/shortcuts";
import type { PaletteCommand } from "../shared/patterns/CommandPalette";
import { features } from "./features";

/** A tab in the shell's top bar: its feature's id, label and route path. */
export interface AppTab {
	id: string;
	label: string;
	path: string;
	order: number;
}

/** A route the router mounts, with the feature it belongs to. */
export interface AppRoute extends FeatureRoute {
	featureId: string;
}

export interface AppRegistry {
	/** The tabs, by ascending `order`. */
	tabs: readonly AppTab[];
	/** The tab `#/` and unknown paths open: the first tab. */
	defaultTab: AppTab;
	routes: readonly AppRoute[];
	/** The routes shown in the shell, while a project is open. */
	shellRoutes: readonly AppRoute[];
	/** The routes shown outside the shell, with no project open (Welcome). */
	bareRoutes: readonly AppRoute[];
	/** Whether `pathname` is a bare route's path. */
	isBarePath(pathname: string): boolean;
	/** The shell's slots, each from the one feature that fills it; an empty one is absent. */
	slots: Readonly<FeatureSlots>;
	/** Every app command, in manifest order. */
	commands: readonly AppCommand[];
	/** Every app command with its feature's title, in manifest order: what the command palette lists. */
	paletteCommands: readonly PaletteCommand[];
	/** The command with `id`; throws if no manifest declares it (a renamed id fails at once, not silently). */
	command(id: string): AppCommand;
	/** Every capability a manifest or one of its commands names, once each. */
	capabilities: readonly string[];
	/** The feature that owns the job kind `kind` (its manifest's `jobs`), if any. */
	ownerOfJob(kind: string): string | undefined;
	/** The command that brings feature `featureId` on screen (its manifest's `show`), if it declares one. */
	showCommand(featureId: string): string | undefined;
	/** Each resolved shortcut on `platform` ("Control+J") and its command: what the app's keydown listener looks up. */
	shortcutMap(platform: ShortcutPlatform): ReadonlyMap<string, AppCommand>;
}

/**
 * Builds the registry from `manifests`; throws for repeated feature ids, command ids or route paths, and for a
 * command whose id does not start with its feature's id and a dot (the palette's prefix and namespace ownership
 * rest on it).
 */
export function buildRegistry(
	manifests: readonly FeatureManifest[],
): AppRegistry {
	const featureIds = new Set<string>();
	const commandIds = new Set<string>();
	const paths = new Map<string, string>();
	const routes: AppRoute[] = [];
	const tabs: AppTab[] = [];
	const commands: AppCommand[] = [];
	const paletteCommands: PaletteCommand[] = [];
	const capabilities = new Set<string>();
	const jobOwners = new Map<string, string>();
	const shows = new Map<string, string>();
	const slots: FeatureSlots = {};
	const slotOwners = new Map<SlotName, string>();
	for (const manifest of manifests) {
		if (featureIds.has(manifest.id))
			throw new Error(`feature ${manifest.id} is listed twice`);
		featureIds.add(manifest.id);
		for (const route of manifest.routes ?? []) {
			const owner = paths.get(route.path);
			if (owner !== undefined)
				throw new Error(
					`features ${owner} and ${manifest.id} both have a route at ${route.path}`,
				);
			paths.set(route.path, manifest.id);
			routes.push({ ...route, featureId: manifest.id });
		}
		if (manifest.tab) tabs.push({ id: manifest.id, ...manifest.tab });
		for (const command of manifest.commands) {
			if (!command.id.startsWith(`${manifest.id}.`))
				throw new Error(
					`command ${command.id} is declared by feature ${manifest.id}: its id must start with "${manifest.id}."`,
				);
			if (commandIds.has(command.id))
				throw new Error(`command ${command.id} is declared twice`);
			commandIds.add(command.id);
			commands.push(command);
			paletteCommands.push({ command, featureTitle: manifest.title });
			if (command.capability !== undefined)
				capabilities.add(command.capability);
		}
		for (const capability of manifest.capabilities)
			capabilities.add(capability);
		for (const kind of manifest.jobs ?? []) {
			const owner = jobOwners.get(kind);
			if (owner !== undefined)
				throw new Error(
					`features ${owner} and ${manifest.id} both own job kind ${kind}`,
				);
			jobOwners.set(kind, manifest.id);
		}
		if (manifest.show !== undefined) shows.set(manifest.id, manifest.show);
		for (const [name, slot] of Object.entries(manifest.slots ?? {}) as [
			SlotName,
			FeatureSlots[SlotName],
		][]) {
			if (slot === undefined) continue;
			const owner = slotOwners.get(name);
			if (owner !== undefined)
				throw new Error(
					`features ${owner} and ${manifest.id} both fill the ${name} slot`,
				);
			slotOwners.set(name, manifest.id);
			slots[name] = slot;
		}
	}
	// A show command may be another feature's (a feature with no screen), so it is checked once all are known.
	for (const [featureId, show] of shows)
		if (!commandIds.has(show))
			throw new Error(
				`feature ${featureId}'s show command ${show} is not a command any feature declares`,
			);
	tabs.sort((a, b) => a.order - b.order);
	const defaultTab = tabs[0];
	if (!defaultTab) throw new Error("no feature has a tab");
	const bareRoutes = routes.filter((route) => route.layout === "bare");
	const barePaths = new Set(bareRoutes.map((route) => route.path));
	return {
		tabs,
		defaultTab,
		routes,
		shellRoutes: routes.filter((route) => route.layout !== "bare"),
		bareRoutes,
		isBarePath: (pathname) => barePaths.has(pathname),
		slots,
		commands,
		paletteCommands,
		command: (id) => {
			const found = commands.find((command) => command.id === id);
			if (!found) throw new Error(`no feature declares command ${id}`);
			return found;
		},
		capabilities: [...capabilities],
		ownerOfJob: (kind) => jobOwners.get(kind),
		showCommand: (featureId) => shows.get(featureId),
		shortcutMap: (platform) => buildShortcutMap(commands, platform),
	};
}

/** The app's registry, from features.ts. Its commands are what runCommand runs. */
export const registry: AppRegistry = buildRegistry(features);
setCommands(registry.commands);
