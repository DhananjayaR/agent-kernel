// The root route (P2 ruling 20): Welcome or the shell, from the project open in this window (`project.current`, which
// the main process owns, so a reload comes back to the same place). While that is not known yet nothing shows and
// nothing redirects, so a reload at `#/about` stays there.
// - No project: the bare layout (a top bar with the window's controls, the bare route on screen) with Welcome at
//   `/welcome`; any shell path redirects there.
// - A project: the shell, under the project's CatalogProvider (useKernelCatalog: the version shown, the version gated
//   on, whether it is known and why not, the upgrade command and the docs opener); `/welcome` redirects to the first
//   tab.
// Root also follows the open project for the rest of the app: the recorded-command store drops a closed project's
// records and lists the new one's (useCommandStoreProject), and app commands see its id (useBindCurrentProject).
//
// The bare layout binds `shell.showCommands` (P2 Task 12): on Welcome it opens the Commands view in a wide dialog
// (Modal size "xl"), filtered to the job it names; the `commandsPanel` slot fills it (the commands feature's connected
// view), the Commands empty state when no feature does. Its top bar has the app's settings control (P2 Task 13: the
// header's settings control on Welcome opens P1a's settings dialog), as the shell's has.
import type { ProjectId } from "@ak-studio/contract";
import { InlineBanner, Modal, ProjectSwitcher, TopBar } from "@ak-studio/ui";
import { Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { isStudioFailure } from "../shared/bridge/client";
import { CatalogProvider } from "../shared/capability/capability";
import type { FeatureSlots } from "../shared/commands/feature";
import {
	setJobFilter,
	useCommandStoreProject,
} from "../shared/commands-log/commandStore";
import { useKernelCatalog } from "../shared/kernel/useKernelCatalog";
import {
	useBindCurrentProject,
	useCurrentProject,
} from "../shared/project/currentProject";
import { useAppInfo } from "../shared/queries";
import { registry } from "./registry";
import { AppSettings } from "./shell/AppSettings";
import { PanelEmptyState } from "./shell/PanelEmptyState";
import { Shell } from "./shell/Shell";
import { useBindShellActions } from "./shell/shellActions";
import { shellStrings } from "./shell/strings";
import { useWindowChrome } from "./windowChrome";

/** Where the app goes with no project open: the first bare route (Welcome's). */
export const NO_PROJECT_PATH: string = (() => {
	const path = registry.bareRoutes[0]?.path;
	if (path === undefined) throw new Error("no feature has a bare route");
	return path;
})();

export function Root() {
	const current = useCurrentProject();
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const projectId = current.project?.id;
	useCommandStoreProject(projectId);
	useBindCurrentProject(projectId);
	// Under 300 ms in practice (a local call): nothing shows, and nothing redirects, until it is known.
	if (current.isPending) return null;
	if (projectId === undefined) {
		if (!registry.isBarePath(pathname))
			return <Navigate to={NO_PROJECT_PATH} replace />;
		return <BareLayout error={current.error} />;
	}
	if (registry.isBarePath(pathname))
		return <Navigate to={registry.defaultTab.path} replace />;
	return <ProjectShell projectId={projectId} />;
}

/** The shell, under the open project's CatalogProvider. */
function ProjectShell({ projectId }: { projectId: ProjectId }) {
	return (
		<CatalogProvider {...useKernelCatalog(projectId)}>
			<Shell />
		</CatalogProvider>
	);
}

export interface BareLayoutProps {
	/** Why `project.current` could not be read, if it could not. */
	error: unknown;
	/** The features' slots (default: the registry's); a test passes its own. */
	slots?: Readonly<FeatureSlots>;
	/** The bare route's screen (default: the router's outlet); a story passes Welcome itself. */
	children?: ReactNode;
}

/** The layout of a bare route (Welcome): the window's top bar, the route, and the Commands dialog. */
export function BareLayout({
	error,
	slots = registry.slots,
	children,
}: BareLayoutProps) {
	const info = useAppInfo();
	const chrome = useWindowChrome(info.data?.platform);
	const [commandsOpen, setCommandsOpen] = useState(false);
	useBindShellActions({
		showCommands: (args) => {
			setJobFilter(args?.jobId);
			setCommandsOpen(true);
		},
	});
	// Leaving Welcome (a project opened) with the dialog open: its filter goes with it.
	useEffect(() => () => setJobFilter(undefined), []);
	const CommandsSlot = slots.commandsPanel;
	return (
		<div
			data-slot="bare-layout"
			className="flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-surface text-text"
		>
			<TopBar
				project={<ProjectSwitcher />}
				tabs={null}
				actions={<AppSettings theme={info.data?.theme ?? "system"} />}
				leadingInset={chrome.leadingInset}
				windowControls={chrome.windowControls}
			/>
			<main className="relative min-h-0 flex-1 overflow-auto">
				{error ? (
					<div className="p-4">
						<InlineBanner
							tone="danger"
							title={
								isStudioFailure(error) ? error.error.message : String(error)
							}
						>
							{shellStrings.bridgeError}
						</InlineBanner>
					</div>
				) : null}
				{children ?? <Outlet />}
			</main>
			<Modal
				isOpen={commandsOpen}
				onOpenChange={(open) => {
					setCommandsOpen(open);
					// The filter belongs to this dialog: the shell's Commands tab opens unfiltered after a project opens.
					if (!open) setJobFilter(undefined);
				}}
				title={shellStrings.commandsDialog}
				size="xl"
			>
				{CommandsSlot ? <CommandsSlot /> : <PanelEmptyState tab="commands" />}
			</Modal>
		</div>
	);
}
