// VersionItem's four states (P2 design gate row (b)), each with its popover open: supported (source, Python,
// frameworks, extras), not installed (the constraint and the not-set-up icon; no command), below the floor
// ("read-only" with the warning icon, the reason, the upgrade command to copy and the release notes), and newer
// ("Studio update available" with the info icon, and what this Studio knows). Then a project with no safe
// dependency line (the reason and no command), the empty values, and the keyboard.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInsetFocusRing,
	expectSolidLayer,
	expectTokenColour,
	tabTo,
} from "../lib/story-checks";
import { VersionItem } from "./version-item";

const COMMAND = 'uv add "agentkernel[openai,langgraph,adk]>=0.10"';

const meta = {
	title: "Shell/Version item",
	component: VersionItem,
	args: {
		version: "0.10.2",
		source: "installed",
		python: "3.12 (.venv)",
		frameworks: ["OpenAI Agents SDK", "LangGraph", "Google ADK"],
		extras: ["openai", "langgraph", "adk"],
		floor: "0.10",
		knownUpTo: "0.10.2",
		onCopyCommand: fn(),
		onOpenReleaseNotes: fn(),
	},
	// The item lives at the bottom of the window: its popover opens upwards, with room for the longest one (720 px).
	render: (args) => (
		<div className="flex h-180 items-end">
			<div className="flex h-control-m items-center border-t border-border-default bg-surface-raised px-3">
				<VersionItem {...args} />
			</div>
		</div>
	),
} satisfies Meta<typeof VersionItem>;

export default meta;
type Story = StoryObj<typeof meta>;

const item = (root: HTMLElement) =>
	root.querySelector("[data-slot=version-item]") as HTMLElement;

async function open(root: HTMLElement) {
	await userEvent.click(item(root));
	return within(document.body).findByRole("dialog");
}

/** Supported: "OAK 0.10.2" as quiet text; the popover says where it came from, Python, frameworks and extras. */
export const Supported: Story = {
	play: async ({ canvasElement }) => {
		const el = item(canvasElement);
		await expect(el).toHaveAccessibleName("OAK 0.10.2");
		await expect(el.querySelector("svg")).toBeNull();
		await expect(el.querySelector(".mono-literal")).toHaveTextContent("0.10.2");
		const popover = await open(canvasElement);
		await expect(popover).toHaveAccessibleName("OAK 0.10.2");
		await expectSolidLayer(
			popover.closest("[data-slot=popover]") as HTMLElement,
		);
		await expect(popover).toHaveTextContent("SourceInstalled in .venv");
		await expect(within(popover).getByText(".venv")).toHaveClass(
			"mono-literal",
		);
		await expect(popover).toHaveTextContent("Python3.12 (.venv)");
		await expect(popover).toHaveTextContent(
			"FrameworksOpenAI Agents SDKLangGraphGoogle ADK",
		);
		await expect(popover).toHaveTextContent("Extrasopenailanggraphadk");
		// Supported: no reason and no command.
		await expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** Not installed: the constraint, "not installed" and the not-set-up icon; the popover says so, with no command. */
export const NotInstalled: Story = {
	args: {
		version: undefined,
		constraint: ">=0.10",
		note: "notInstalled",
		source: "constraint",
		python: undefined,
		frameworks: undefined,
		upgradeCommand: COMMAND,
	},
	play: async ({ canvasElement }) => {
		const el = item(canvasElement);
		await expect(el).toHaveAccessibleName("OAK >=0.10 · not installed");
		// `>=` is literal text: ligatures off, never one glyph.
		const version = within(el).getByText(">=0.10");
		await expect(version).toHaveClass("mono-literal");
		await expect(getComputedStyle(version).fontVariantLigatures).toBe("none");
		await expectTokenColour(
			el.querySelector("svg") as Element,
			"color",
			"text-text-muted",
		);
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent(
			"This project asks for OAK >=0.10, which is not installed in its Python environment yet.",
		);
		await expect(popover).toHaveTextContent(
			"SourceFrom pyproject.toml, not installed yet",
		);
		await expect(popover).toHaveTextContent("PythonNo Python environment");
		await expect(popover).toHaveTextContent("Extrasopenailanggraphadk");
		// No frameworks row: none were read.
		await expect(popover).not.toHaveTextContent("Frameworks");
		// The command shows only in an off state with one given: here it is given.
		await waitFor(() =>
			expect(within(popover).getByText(COMMAND)).toBeVisible(),
		);
	},
};

/**
 * Below the floor: "read-only" and the warning icon; the popover gives the reason, the upgrade command to copy and
 * the release notes.
 */
export const BelowFloor: Story = {
	args: {
		version: "0.9.3",
		note: "readOnly",
		source: "lock",
		upgradeCommand: COMMAND,
	},
	play: async ({ canvasElement, args }) => {
		const el = item(canvasElement);
		await expect(el).toHaveAccessibleName("OAK 0.9.3 · read-only");
		await expectTokenColour(
			el.querySelector("svg") as Element,
			"color",
			"text-text-status-warning",
		);
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent(
			"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		await expect(popover).toHaveTextContent("SourceFrom uv.lock");
		await expect(popover).toHaveTextContent(
			"To change it here, upgrade OAK in this project:",
		);
		const code = within(popover).getByText(COMMAND);
		await expect(getComputedStyle(code).fontVariantLigatures).toBe("none");
		// Popover M (440 px): the whole command shows, ">=0.10" included; nothing to scroll sideways.
		await expect(
			(
				popover.closest("[data-slot=popover]") as HTMLElement
			).getBoundingClientRect().width,
		).toBe(440);
		const scroller = code.closest(".overflow-x-auto") as HTMLElement;
		await expect(scroller.scrollWidth).toBeLessThanOrEqual(
			scroller.clientWidth,
		);
		await expect(popover).toHaveTextContent(
			"The Studio does not run it for you.",
		);
		await userEvent.click(
			within(popover).getByRole("button", { name: "Copy code" }),
		);
		await expect(args.onCopyCommand).toHaveBeenCalledWith(COMMAND);
		await userEvent.click(
			within(popover).getByRole("button", { name: "Release notes" }),
		);
		await expect(args.onOpenReleaseNotes).toHaveBeenCalledOnce();
	},
};

/** Below the floor, known only by its constraint (">=0.9", nothing installed or locked): worded for a constraint. */
export const BelowFloorConstraint: Story = {
	args: {
		version: undefined,
		constraint: ">=0.9",
		note: "readOnly",
		source: "constraint",
		upgradeCommand: COMMAND,
	},
	play: async ({ canvasElement }) => {
		await expect(item(canvasElement)).toHaveAccessibleName(
			"OAK >=0.9 · read-only",
		);
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent(
			"This project asks for OAK >=0.9 and it is not installed yet. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		await expect(popover).not.toHaveTextContent("uses OAK");
	},
};

/** Below the floor with no safe dependency line to build a command from: the reason, and no command. */
export const BelowFloorNoCommand: Story = {
	args: { version: "0.9.3", note: "readOnly", source: "lock" },
	play: async ({ canvasElement }) => {
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent("so it opens read-only.");
		await expect(popover).not.toHaveTextContent("To change it here");
		await expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** Newer than this Studio knows: "Studio update available" with the info icon; the popover says what it knows. */
export const Newer: Story = {
	args: { version: "0.12.0", note: "newer", upgradeCommand: COMMAND },
	play: async ({ canvasElement }) => {
		const el = item(canvasElement);
		await expect(el).toHaveAccessibleName(
			"OAK 0.12.0 · Studio update available",
		);
		await expectTokenColour(
			el.querySelector("svg") as Element,
			"color",
			"text-text",
		);
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent(
			"This Studio knows OAK up to 0.10.2. Features show as in 0.10.2.",
		);
		// A newer project needs a newer Studio, not a different OAK: no command, even with one given.
		await expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** Empty values: no Python ("" reads as none), no frameworks or extras ("None"); no version at all draws nothing. */
export const EmptyValues: Story = {
	args: { python: "", frameworks: [], extras: [] },
	render: (args) => (
		<div className="flex h-180 items-end gap-4">
			<div
				data-testid="no-version"
				className="flex h-control-m items-center px-3"
			>
				<VersionItem version="" constraint="" />
			</div>
			<div className="flex h-control-m items-center border-t border-border-default bg-surface-raised px-3">
				<VersionItem {...args} />
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByTestId("no-version"),
		).toBeEmptyDOMElement();
		const popover = await open(canvasElement);
		await expect(popover).toHaveTextContent("PythonNo Python environment");
		await expect(popover).toHaveTextContent("FrameworksNone");
		await expect(popover).toHaveTextContent("ExtrasNone");
	},
};

/** The keyboard: Tab to the item (the ring drawn inside, as the bar clips), Enter opens, Escape returns focus. */
export const Keyboard: Story = {
	args: { version: "0.9.3", note: "readOnly", upgradeCommand: COMMAND },
	play: async ({ canvasElement, args }) => {
		const el = item(canvasElement);
		await tabTo(el);
		await expectInsetFocusRing(el);
		await userEvent.keyboard("{Enter}");
		const popover = await within(document.body).findByRole("dialog");
		await waitFor(() =>
			expect(popover.contains(document.activeElement)).toBe(true),
		);
		const copy = within(popover).getByRole("button", { name: "Copy code" });
		await tabTo(copy);
		await userEvent.keyboard("{Enter}");
		await expect(args.onCopyCommand).toHaveBeenCalledWith(COMMAND);
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		await waitFor(() => expect(el).toHaveFocus());
	},
};

/** Resolving: "Reading the OAK version" with a spinner, in its place; not pressable. */
export const Resolving: Story = {
	args: { status: "resolving" },
	play: async ({ canvasElement }) => {
		const el = item(canvasElement);
		await expect(el).toHaveTextContent("Reading the OAK version");
		await expect(el).toHaveAttribute("data-status", "resolving");
		await expect(el.tagName).toBe("SPAN");
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};

/** Unknown: the warning icon and "OAK version unknown"; the popover gives the reason and what to do, no command. */
export const Unknown: Story = {
	args: {
		status: "unknown",
		unknownReason: "pyproject.toml cannot be read.",
		upgradeCommand: COMMAND,
	},
	play: async ({ canvasElement }) => {
		const el = item(canvasElement);
		await expect(el).toHaveAccessibleName("OAK version unknown");
		await expectTokenColour(
			el.querySelector("svg") as Element,
			"color",
			"text-text-status-warning",
		);
		const popover = await open(canvasElement);
		await expect(popover).toHaveAccessibleName("OAK version unknown");
		await expect(popover).toHaveTextContent("pyproject.toml cannot be read.");
		await expect(popover).toHaveTextContent(
			"Check that pyproject.toml lists agentkernel in its dependencies.",
		);
		await expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	},
};
