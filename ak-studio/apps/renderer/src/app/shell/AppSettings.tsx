// The app's settings control (P1a: the theme only) and its dialog, in one piece, for both top bars: the shell's and
// the bare layout's on Welcome (P2 design gate row (a): "the header's settings control opens P1a's settings dialog";
// P2-plan Task 13). The control opens SettingsModal; a theme chosen is saved with `app.setTheme` and the stored answer
// put in the `app.info` cache (cacheStoredTheme), which the app's theme follows. A failed save is said inside the
// dialog, and is not shown again on the next visit. The modal is in a portal, so the control's place in the bar is
// all this takes.
import type { ThemePreference } from "@ak-studio/contract";
import { SettingsButton, SettingsModal } from "@ak-studio/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isStudioFailure } from "../../shared/bridge/client";
import { cacheStoredTheme } from "../../shared/queries";
import { useStudioMutation } from "../../shared/query/hooks";
import { shellStrings } from "./strings";

export interface AppSettingsProps {
	/** The stored theme preference (`app.info`); "system" until it is known. */
	theme: ThemePreference;
}

export function AppSettings({ theme }: AppSettingsProps) {
	const queryClient = useQueryClient();
	const [open, setOpen] = useState(false);
	const saveTheme = useStudioMutation("app.setTheme", {
		onSuccess: (stored) => cacheStoredTheme(queryClient, stored),
	});
	return (
		<>
			<SettingsButton
				onPress={() => {
					// A failure from an earlier visit is not shown again.
					saveTheme.reset();
					setOpen(true);
				}}
			/>
			<SettingsModal
				isOpen={open}
				onOpenChange={setOpen}
				theme={theme}
				onThemeChange={(next) => saveTheme.mutate({ theme: next })}
				error={
					saveTheme.isError
						? {
								title: isStudioFailure(saveTheme.error)
									? saveTheme.error.error.message
									: String(saveTheme.error),
								description: shellStrings.themeNotSaved,
							}
						: undefined
				}
			/>
		</>
	);
}
