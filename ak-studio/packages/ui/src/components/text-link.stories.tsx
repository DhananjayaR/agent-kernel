// Storybook stories for TextLink, one per state (axe and both themes run on each): at rest, hovered, focused from the
// keyboard (and followed with Enter).
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import {
	expectFocusRing,
	expectTokenColour,
	hover,
	tabTo,
} from "../lib/story-checks";
import { TextLink } from "./text-link";

const meta = {
	title: "Controls/Text link",
	component: TextLink,
	args: { children: "How to install uv", onPress: fn() },
} satisfies Meta<typeof TextLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At rest: a link (not a button), in the primary accent text colour, underlined, with the external-link icon. */
export const Default: Story = {
	play: async ({ canvas }) => {
		const link = canvas.getByRole("link", { name: "How to install uv" });
		await expect(link).toHaveAttribute("data-slot", "text-link");
		await expectTokenColour(link, "color", "text-text-accent-primary");
		await expect(getComputedStyle(link).textDecorationLine).toBe("underline");
		await expect(link.querySelector("svg")).toHaveAttribute(
			"aria-hidden",
			"true",
		);
	},
};

/** Hovered: the underline thickens. */
export const Hover: Story = {
	play: async ({ canvas }) => {
		const link = canvas.getByRole("link", { name: "How to install uv" });
		await hover(link);
		await expect(link).toHaveAttribute("data-hovered");
	},
};

/** Focused from the keyboard: the focus ring, and Enter follows the link. */
export const Keyboard: Story = {
	play: async ({ canvas, args }) => {
		const link = canvas.getByRole("link", { name: "How to install uv" });
		await tabTo(link);
		await expectFocusRing(link);
		await userEvent.keyboard("{Enter}");
		await expect(args.onPress).toHaveBeenCalledTimes(1);
	},
};

/** A name for out of context: the words stay, the accessible name says which tool. */
export const Named: Story = {
	args: {
		children: "How to install",
		"aria-label": "How to install Terraform",
	},
	play: async ({ canvas }) => {
		await canvas.findByRole("link", { name: "How to install Terraform" });
	},
};
