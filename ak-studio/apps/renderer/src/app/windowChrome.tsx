// The window's own controls, for both layouts (the shell's top bar and Welcome's; P2 ruling 20). The window has no
// system title bar: the top bar is its drag region. Linux and Windows (and the browser) get our WindowControls; macOS
// keeps its own traffic lights, so only room is kept for them.
import { WindowControls } from "@ak-studio/ui";
import type { ReactNode } from "react";
import { getTransport, isStudioFailure } from "../shared/bridge/client";
import { useWindowMaximized } from "./useWindowMaximized";

/** Room kept at the top bar's left for the macOS traffic lights (px): the three lights and their margin. */
const MAC_TRAFFIC_LIGHTS_INSET = 76;

/** A window control press. A failure is not shown: the window simply does not change, and the next press tries again. */
function requestWindow(
	name: "window.minimize" | "window.toggleMaximize" | "window.close",
): void {
	getTransport()
		.request(name, {})
		.catch((error: unknown) => {
			console.error(
				`[studio] ${name} failed: ${isStudioFailure(error) ? error.error.message : String(error)}`,
			);
		});
}

/** What a top bar needs for the window on `platform` (app.info's): its controls, or room for macOS's own. */
export function useWindowChrome(platform: string | undefined): {
	leadingInset: number | undefined;
	windowControls: ReactNode;
} {
	const maximized = useWindowMaximized();
	const mac = platform === "darwin";
	return {
		leadingInset: mac ? MAC_TRAFFIC_LIGHTS_INSET : undefined,
		windowControls: mac ? undefined : (
			<WindowControls
				maximized={maximized}
				onMinimize={() => requestWindow("window.minimize")}
				onToggleMaximize={() => requestWindow("window.toggleMaximize")}
				onClose={() => requestWindow("window.close")}
			/>
		),
	};
}
