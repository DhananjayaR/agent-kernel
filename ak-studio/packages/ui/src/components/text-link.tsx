// TextLink: a link in running text or under a row ("How to install uv"), with link semantics (role "link": Enter
// follows it, a screen reader names it a link), not a button styled as one. It opens a page outside the app, so it
// shows the external-link icon after its words. It takes a press callback, never an `href` the window would follow:
// the app opens the page (`app.openExternal`); this package opens nothing. React Aria's Link, so it is focusable,
// shows the focus ring from the keyboard only and is pressed with Enter (P2 Task 13: the install links on Welcome).
//
// Style: the primary accent text colour (4.5:1 in both themes) and an underline, so it is never colour alone; the
// underline thickens on hover. 14 px by default; a caller in smaller text passes `text-ui-sm`.
import { IconExternalLink } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link as AriaLink } from "react-aria-components";
import { motion } from "../lib/styles";
import { cn } from "../lib/utils";

export type TextLinkProps = {
	/** The link's words: what it opens ("How to install uv"). */
	children: ReactNode;
	/** Opens the page (the app's link opener). */
	onPress: () => void;
	/** The accessible name, when the words alone are not enough out of context. */
	"aria-label"?: string;
	className?: string;
};

export function TextLink({
	children,
	onPress,
	"aria-label": ariaLabel,
	className,
}: TextLinkProps) {
	return (
		<AriaLink
			data-slot="text-link"
			aria-label={ariaLabel}
			onPress={onPress}
			className={cn(
				"focus-ring inline-flex cursor-pointer items-center gap-1 rounded-sm text-ui text-text-accent-primary underline underline-offset-2 outline-none",
				"data-hovered:decoration-2",
				motion,
				className,
			)}
		>
			{children}
			<IconExternalLink aria-hidden="true" className="size-4 shrink-0" />
		</AriaLink>
	);
}
