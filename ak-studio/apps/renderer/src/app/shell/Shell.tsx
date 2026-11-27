// The desktop shell in the app: the design system's DesktopShell wired to the bridge, shown while a project is open
// (Root chooses it, under the project's CatalogProvider; P2 ruling 20). Real data where it exists: the window
// controls (Linux, Windows and the browser; macOS keeps its own), the open project in the project switcher, the
// Studio's version (status bar), the theme preference (settings) and the remembered panel layout (an app
// preference, stored by main through `app.setLayout`). Features reach the shell's fixed places through the
// registry's slots (P2 Task 12): `statusBar` replaces the shell's own status bar, `commandsPanel` the Commands view's
// empty state, and `shellBanner` shows full width under the top bar on every tab (DesktopShell's `banner`); an empty slot keeps the shell's not-yet state. The
// rest shows its not-yet state: the run control "No project to run" (no start control), the deploy status "Not
// deployed", the coding agent "not set up" (P6), and each tab and panel view the empty state that names the phase
// that fills it. Its tabs come from the feature manifests (the registry), and it
// mounts the app's one shortcut listener, for the platform app.info reports; it binds the shell's actions for its
// app commands (shellActions.ts), so Mod+J (shell.toggleBottomPanel) goes through the same layout save as the
// panel's own toggle, and `shell.showCommands { jobId }` opens the panel on Commands with that job's filter. It also binds its navigate for features' commands (shared/commands/navigation.ts) and shows
// the background job notices (shared/patterns/BackgroundJobNotice.tsx): a state icon on the owning tab and a toast,
// and the command palette (shared/patterns/CommandPalette.tsx), opened by shell.openCommandPalette (Mod+K). It binds
// the failure notice (shared/patterns/failureNotice.ts): a command that fails from the palette or a shortcut, or a
// refused Copy, shows as a danger toast, with the error's next action when it has one.
import {
	DEFAULT_SHELL_LAYOUT,
	type OutputOf,
	type ShellLayout,
	type ThemePreference,
} from "@ak-studio/contract";
import {
	BottomPanel,
	type BottomPanelLayout,
	type BottomPanelTabId,
	BuildWithAIButton,
	createToastQueue,
	DeployStatus,
	DesktopShell,
	InlineBanner,
	notifyBackgroundResult,
	Popover,
	ProjectSwitcher,
	RunControl,
	SettingsButton,
	SettingsModal,
	StatusBar,
	ToastRegion,
} from "@ak-studio/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { isStudioFailure } from "../../shared/bridge/client";
import type { FeatureSlots } from "../../shared/commands/feature";
import { bindNavigate } from "../../shared/commands/navigation";
import {
	bindCommandFailureReporter,
	runReported,
} from "../../shared/commands/runReported";
import {
	describeShortcut,
	shortcutPlatform,
} from "../../shared/commands/shortcuts";
import { useAppShortcuts } from "../../shared/commands/useAppShortcuts";
import { setJobFilter } from "../../shared/commands-log/commandStore";
import { useBackgroundJobNotice } from "../../shared/patterns/BackgroundJobNotice";
import { CommandPalette } from "../../shared/patterns/CommandPalette";
import {
	bindFailureNotice,
	reportCommandFailure,
} from "../../shared/patterns/failureNotice";
import { useCurrentProject } from "../../shared/project/currentProject";
import {
	cacheStoredLayout,
	cacheStoredTheme,
	useAppInfo,
} from "../../shared/queries";
import { useStudioMutation } from "../../shared/query/hooks";
import { registry } from "../registry";
import { useWindowChrome } from "../windowChrome";
import { OPEN_COMMAND_PALETTE, OPEN_FOLDER } from "./manifest";
import { PanelEmptyState } from "./PanelEmptyState";
import { pathOfTab, tabFromPath } from "./routes";
import { useBindShellActions } from "./shellActions";
import { shellStrings } from "./strings";

/** The top bar's tabs, from the feature manifests. */
const SHELL_TABS = registry.tabs.map(({ id, label }) => ({ id, label }));

/** The features with a tab: the background job notice's icons go on these. */
const TAB_FEATURES = registry.tabs.map(({ id }) => id);

/** The feature whose route is on screen. */
function featureAt(pathname: string): string | undefined {
	return registry.routes.find((route) => route.path === pathname)?.featureId;
}

/** "Show" on a background job notice: the owning feature's declared `show` command, if it has one. */
function showCommand(featureId: string): (() => void) | undefined {
	const id = registry.showCommand(featureId);
	if (id === undefined) return undefined;
	// A failure is reported (a toast), as from the palette.
	return () => runReported(id);
}

/** The bottom panel's show/hide shortcut, as the registry has it; a command renamed or left without a shortcut throws. */
const PANEL_SHORTCUT = (() => {
	const { id, shortcut } = registry.command("shell.toggleBottomPanel");
	if (shortcut === undefined) throw new Error(`command ${id} has no shortcut`);
	return shortcut;
})();

function describeError(error: unknown): string {
	return isStudioFailure(error) ? error.error.message : String(error);
}

export interface ShellProps {
	/** The features' slots (default: the registry's); a test passes its own. */
	slots?: Readonly<FeatureSlots>;
}

/** The shell, shown by Root with a project open. Waits for `app.info` (the stored layout sizes the panels when they mount). */
export function Shell({ slots = registry.slots }: ShellProps) {
	const info = useAppInfo();
	// Under 300 ms in practice (a local call): no indicator, the themed page shows meanwhile.
	if (info.isPending) return null;
	return <LoadedShell info={info.data} error={info.error} slots={slots} />;
}

function LoadedShell({
	info,
	error,
	slots,
}: {
	info: OutputOf<"app.info"> | undefined;
	error: unknown;
	slots: Readonly<FeatureSlots>;
}) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const tab = tabFromPath(pathname);

	const [layout, setLayout] = useState<ShellLayout>(
		info?.layout ?? DEFAULT_SHELL_LAYOUT,
	);
	const [panelTab, setPanelTab] = useState<BottomPanelTabId>("problems");
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [toasts] = useState(createToastQueue);

	const saveLayout = useStudioMutation("app.setLayout", {
		onSuccess: (stored) => cacheStoredLayout(queryClient, stored),
		// Saved in the background as the person works: a failure is a background notice, not a blocking error.
		onError: () =>
			notifyBackgroundResult(toasts, {
				tone: "danger",
				title: shellStrings.layoutNotSaved.title,
				description: shellStrings.layoutNotSaved.description,
			}),
	});
	const saveTheme = useStudioMutation("app.setTheme", {
		onSuccess: (stored) => cacheStoredTheme(queryClient, stored),
	});

	const rememberPanel = (bottomPanel: BottomPanelLayout) => {
		const next = { bottomPanel };
		setLayout(next);
		saveLayout.mutate({ layout: next });
	};

	useBindShellActions({
		toggleBottomPanel: () =>
			rememberPanel({ ...layout.bottomPanel, open: !layout.bottomPanel.open }),
		showCommands: (args) => {
			setJobFilter(args?.jobId);
			setPanelTab("commands");
			if (!layout.bottomPanel.open)
				rememberPanel({ ...layout.bottomPanel, open: true });
		},
		openCommandPalette: () => setPaletteOpen(true),
	});
	// Feature commands navigate through this (shared/commands/navigation.ts): `about.show`, say.
	useEffect(
		() =>
			bindNavigate((to) => {
				void navigate({ to });
			}),
		[navigate],
	);
	// A command that fails from the palette or a shortcut, or a refused Copy: no view shows it, so a toast does.
	useEffect(() => {
		const unbindNotice = bindFailureNotice(({ title, description, action }) => {
			notifyBackgroundResult(toasts, {
				tone: "danger",
				title,
				...(description === undefined ? {} : { description }),
				...(action === undefined ? {} : { action }),
			});
		});
		const unbindReporter = bindCommandFailureReporter(reportCommandFailure);
		return () => {
			unbindReporter();
			unbindNotice();
		};
	}, [toasts]);
	const onScreen = useMemo(() => featureAt(pathname), [pathname]);
	const tabBadges = useBackgroundJobNotice({
		toasts,
		onScreen,
		tabs: TAB_FEATURES,
		ownerOf: registry.ownerOfJob,
		showCommand,
	});
	const platform = shortcutPlatform(info?.platform);
	useAppShortcuts(registry.commands, platform);
	const panelShortcut = describeShortcut(PANEL_SHORTCUT, platform);

	const theme: ThemePreference = info?.theme ?? "system";
	const chrome = useWindowChrome(info?.platform);
	const { project } = useCurrentProject();
	const StatusBarSlot = slots.statusBar;
	const CommandsSlot = slots.commandsPanel;
	const BannerSlot = slots.shellBanner;

	return (
		<>
			<DesktopShell
				tabs={SHELL_TABS}
				selectedTab={tab}
				onTabChange={(next) => {
					void navigate({ to: pathOfTab(next) });
				}}
				tabBadges={tabBadges}
				leadingInset={chrome.leadingInset}
				windowControls={chrome.windowControls}
				project={
					<ProjectSwitcher
						project={
							project === undefined
								? undefined
								: { name: project.name, path: project.root }
						}
						// "Open folder…" opens another project (shell.openFolder); New project (P4) and Reveal (P2
						// Task 15's path actions) are not wired yet.
						onOpenFolder={() => runReported(OPEN_FOLDER)}
					/>
				}
				actions={
					<>
						<RunControl state="no-project" />
						<DeployStatus state="not-deployed" />
						<Popover
							title={shellStrings.buildWithAI.title}
							placement="bottom end"
							trigger={<BuildWithAIButton />}
						>
							<p className="text-ui text-text">
								{shellStrings.buildWithAI.description}
							</p>
						</Popover>
						<SettingsButton
							onPress={() => {
								// A failure from an earlier visit is not shown again.
								saveTheme.reset();
								setSettingsOpen(true);
							}}
						/>
					</>
				}
				bottomPanel={
					<BottomPanel
						isOpen={layout.bottomPanel.open}
						onOpenChange={(open) =>
							rememberPanel({ ...layout.bottomPanel, open })
						}
						selectedTab={panelTab}
						onTabChange={setPanelTab}
						problems={<PanelEmptyState tab="problems" />}
						runLog={<PanelEmptyState tab="run-log" />}
						commands={
							CommandsSlot ? (
								<CommandsSlot />
							) : (
								<PanelEmptyState tab="commands" />
							)
						}
						strings={{ shortcut: panelShortcut.label }}
						keyShortcuts={panelShortcut.aria}
					/>
				}
				banner={BannerSlot ? <BannerSlot /> : undefined}
				bottomPanelLayout={layout.bottomPanel}
				onBottomPanelLayoutChange={rememberPanel}
				statusBar={
					StatusBarSlot ? (
						<StatusBarSlot />
					) : (
						<StatusBar
							codingAgent={shellStrings.codingAgentNotSetUp}
							appVersion={info?.version}
						/>
					)
				}
			>
				{error ? (
					<div className="p-4">
						<InlineBanner tone="danger" title={describeError(error)}>
							{shellStrings.bridgeError}
						</InlineBanner>
					</div>
				) : null}
				<Outlet />
			</DesktopShell>
			<SettingsModal
				isOpen={settingsOpen}
				onOpenChange={setSettingsOpen}
				theme={theme}
				onThemeChange={(next) => saveTheme.mutate({ theme: next })}
				error={
					saveTheme.isError
						? {
								title: describeError(saveTheme.error),
								description: shellStrings.themeNotSaved,
							}
						: undefined
				}
			/>
			<CommandPalette
				isOpen={paletteOpen}
				onOpenChange={setPaletteOpen}
				commands={registry.paletteCommands}
				platform={platform}
				exclude={OPEN_COMMAND_PALETTE}
			/>
			<ToastRegion queue={toasts} />
		</>
	);
}
