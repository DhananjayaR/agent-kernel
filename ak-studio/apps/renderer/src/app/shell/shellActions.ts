// What the shell's app commands act on. The shell's state (the bottom panel's open state and its saving through
// `app.setLayout`) lives in the mounted Shell, so a command's `run` cannot reach it directly: the layout on screen
// binds its actions here while it is mounted (useBindShellActions), and the commands call them. The Shell binds all
// three; the bare layout (Welcome, no project open; P2 ruling 20) binds only `showCommands`, which opens the
// Commands view in a dialog there. A command whose action is unbound (before app.info has answered, or on Welcome
// for the panel and the palette) has `when` false: hidden, and its shortcut does nothing.
import { useEffect, useLayoutEffect, useRef } from "react";

/** `shell.showCommands`' arguments: the job whose commands to list (the Commands view's filter), if any. */
export interface ShowCommandsArgs {
	jobId?: string;
}

export interface ShellActions {
	toggleBottomPanel(): void;
	/**
	 * Shows the Commands view (in the shell, the bottom panel on Commands; on Welcome, the Commands dialog), filtered
	 * to `jobId`'s commands when given and unfiltered otherwise (the job progress pattern's "Show commands").
	 */
	showCommands(args?: ShowCommandsArgs): void;
	/** Opens the command palette (Mod+K). */
	openCommandPalette(): void;
}

export type ShellActionName = keyof ShellActions;

let bound: Partial<ShellActions> = {};

/** True while a layout is mounted that has bound `action`. */
export function shellActionBound(action: ShellActionName): boolean {
	return bound[action] !== undefined;
}

/** The bound action `name`; throws if none is bound (a command's `when` keeps that from happening). */
export function shellAction<N extends ShellActionName>(
	name: N,
): ShellActions[N] {
	const action = bound[name];
	if (!action) throw new Error(`no layout has bound ${name}`);
	return action as ShellActions[N];
}

/** Binds a layout's actions while it is mounted; each call reads the latest render's `actions`. */
export function useBindShellActions(actions: Partial<ShellActions>): void {
	const latest = useRef(actions);
	useLayoutEffect(() => {
		latest.current = actions;
	});
	const names = (Object.keys(actions) as ShellActionName[]).sort().join(" ");
	useEffect(() => {
		const mine: Partial<ShellActions> = {};
		for (const name of names.split(" ") as ShellActionName[]) {
			if (name === "showCommands")
				mine.showCommands = (args) => latest.current.showCommands?.(args);
			else mine[name] = () => latest.current[name]?.();
		}
		bound = mine;
		return () => {
			if (bound === mine) bound = {};
		};
	}, [names]);
}
