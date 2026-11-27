// VersionNotice's states (P1b gate step 4, design gate row (d); P2 row (c) for one control): a whole tab (the empty
// state frame with the version needed and the upgrade command to copy), the same without a command yet, a removed
// feature, a form section (the "Needs {since}" tag in the section list; opened, a banner over read-only fields), one
// control (it keeps its place with the tag; pressing it opens a popover with the version, the command and the docs
// link), a removed control, the keyboard, a project known only by its constraint ("asks for", P2 Task 15), and a project whose OAK version is not known (P2-plan ruling 10) at each
// size: "OAK version unknown" with what to do, and no upgrade command.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { expectFocusRing, expectSolidLayer, tabTo } from "../lib/story-checks";
import { Input } from "./input";
import { VersionNotice, VersionTag } from "./version-notice";

const COMMAND = 'uv add "agentkernel[openai,langgraph]>=0.12"';

const meta = {
	title: "Patterns/Version notice",
	component: VersionNotice,
	args: {
		size: "tab",
		feature: "Azure Functions deploy",
		status: "needs-upgrade",
		since: "0.12.0",
		version: "0.10.2",
		upgradeCommand: COMMAND,
		onCopyCommand: fn(),
		onOpenDocs: fn(),
	},
	render: (args) => (
		<div className="max-w-dialog-l">
			<VersionNotice {...args} />
		</div>
	),
} satisfies Meta<typeof VersionNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const notice = (root: HTMLElement) =>
	root.querySelector("[data-slot=version-notice]") as HTMLElement;

/** A whole tab: the tab stays; its content says the version needed, the project's version and the command to copy. */
export const Tab: Story = {
	play: async ({ canvasElement, args }) => {
		const el = notice(canvasElement);
		await expect(
			within(el).getByRole("heading", {
				name: "Azure Functions deploy needs OAK 0.12.0 or later",
			}),
		).toBeVisible();
		await expect(el).toHaveTextContent(
			"This project uses OAK 0.10.2. Upgrade OAK in this project to use it.",
		);
		const code = within(el).getByText(COMMAND);
		await expect(code).toBeVisible();
		// Ligatures off: ">=" is drawn as typed, never as one glyph.
		await expect(getComputedStyle(code).fontVariantLigatures).toBe("none");
		await expect(el).toHaveTextContent("The Studio does not run it for you.");
		await userEvent.click(
			within(el).getByRole("button", { name: "Copy code" }),
		);
		await expect(args.onCopyCommand).toHaveBeenCalledWith(COMMAND);
		await userEvent.click(
			within(el).getByRole("button", { name: "Open the docs" }),
		);
		await expect(args.onOpenDocs).toHaveBeenCalledOnce();
	},
};

/**
 * A project known only by its constraint (">=0.10", nothing installed or locked; P2 Task 15): the notice says the
 * project asks for that version, never that it uses it.
 */
export const TabConstraintOnly: Story = {
	args: { version: ">=0.10", versionIsConstraint: true },
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(el).toHaveTextContent(
			"This project asks for OAK >=0.10 and it is not installed yet. Upgrade OAK in this project to use it.",
		);
		await expect(el).not.toHaveTextContent("uses OAK");
	},
};

/** No command known yet (P2 builds it) and no docs opener: the words still say what is needed and what to do. */
export const TabWithoutCommand: Story = {
	args: { upgradeCommand: undefined, onOpenDocs: undefined },
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(el).toHaveTextContent(
			"Upgrade OAK in this project to use it.",
		);
		await expect(el.querySelector("[data-slot=code-block]")).toBeNull();
		await expect(within(el).queryByRole("button")).toBeNull();
	},
};

/** Removed: the version that dropped it and what replaces it; no upgrade command. */
export const TabRemoved: Story = {
	args: {
		feature: "Legacy session store",
		status: "removed",
		since: undefined,
		until: "0.14.0",
		replacedBy: "Redis session store",
		version: "0.14.1",
	} as Story["args"],
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(
			within(el).getByRole("heading", {
				name: "Legacy session store was removed in OAK 0.14.0",
			}),
		).toBeVisible();
		await expect(el).toHaveTextContent("Use Redis session store instead.");
		await expect(el.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** A form section, opened: the banner with the version and the command over its fields, which are read-only. */
export const Section: Story = {
	args: { size: "section" },
	render: (args) => (
		<div className="flex max-w-dialog-l flex-col gap-4">
			<VersionNotice {...args} />
			<Input label="Function app name" value="support-triage" isReadOnly />
			<Input label="Region" value="westeurope" isReadOnly />
		</div>
	),
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(el).toHaveAttribute("data-tone", "info");
		await expect(el).toHaveTextContent(
			"Azure Functions deploy needs OAK 0.12.0 or later",
		);
		await expect(el).toHaveTextContent(
			"The fields below are read-only until then.",
		);
		const field = within(canvasElement).getByRole("textbox", {
			name: "Function app name",
		});
		await expect(field).toHaveAttribute("readonly");
	},
};

/** A removed section with nothing named to replace it: what to do instead, and its fields read-only. */
export const SectionRemoved: Story = {
	args: {
		size: "section",
		feature: "Legacy session store",
		status: "removed",
		since: undefined,
		until: "0.14.0",
		version: "0.14.1",
	} as Story["args"],
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(el).toHaveTextContent(
			"Legacy session store was removed in OAK 0.14.0",
		);
		await expect(el).toHaveTextContent(
			"Check the OAK release notes for what replaces it.",
		);
		await expect(el).toHaveTextContent("The fields below are read-only.");
		await expect(el.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** The section list: a gated section stays, with the "Needs {since}" tag in text (not dimmed). */
export const SectionTag: Story = {
	render: () => (
		<ul className="flex max-w-dialog-m flex-col gap-1 text-ui text-text">
			<li className="flex h-row items-center justify-between px-edge">
				Session store
			</li>
			<li className="flex h-row items-center justify-between px-edge">
				Azure Functions deploy
				<VersionTag status="needs-upgrade" since="0.12.0" />
			</li>
			<li className="flex h-row items-center justify-between px-edge">
				Legacy session store
				<VersionTag status="removed" until="0.14.0" />
			</li>
		</ul>
	),
	play: async ({ canvasElement }) => {
		const tags = canvasElement.querySelectorAll("[data-slot=version-tag]");
		await expect([...tags].map((tag) => tag.textContent)).toEqual([
			"Needs 0.12.0",
			"Removed in 0.14.0",
		]);
	},
};

/** One control (P2's palette tile): it keeps its place with the tag; pressing it opens the popover. */
export const Control: Story = {
	args: { size: "control", label: "Azure Functions" },
	render: (args) => (
		<div className="flex h-96 items-start gap-2">
			<VersionNotice {...args} />
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const control = within(canvasElement).getByRole("button", {
			name: /Azure Functions/,
		});
		await expect(control).toHaveTextContent("Needs 0.12.0");
		await userEvent.click(control);
		const popover = await within(document.body).findByRole("dialog", {
			name: "Azure Functions deploy needs OAK 0.12.0 or later",
		});
		await expectSolidLayer(
			popover.closest("[data-slot=popover]") as HTMLElement,
		);
		await expect(popover).toHaveTextContent("This project uses OAK 0.10.2.");
		await expect(within(popover).getByText(COMMAND)).toBeVisible();
		await userEvent.click(
			within(popover).getByRole("button", { name: "Open the docs" }),
		);
		await expect(args.onOpenDocs).toHaveBeenCalledOnce();
	},
};

/** A removed control: "Removed in {until}", and the popover names its replacement. */
export const ControlRemoved: Story = {
	args: {
		size: "control",
		label: "Legacy store",
		feature: "Legacy session store",
		status: "removed",
		since: undefined,
		until: "0.14.0",
		replacedBy: "Redis session store",
	} as Story["args"],
	render: (args) => (
		<div className="flex h-96 items-start gap-2">
			<VersionNotice {...args} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const control = within(canvasElement).getByRole("button", {
			name: /Legacy store/,
		});
		await expect(control).toHaveTextContent("Removed in 0.14.0");
		await userEvent.click(control);
		const popover = await within(document.body).findByRole("dialog");
		await expect(popover).toHaveTextContent("Use Redis session store instead.");
	},
};

/**
 * A removed control whose replacement the caller can show (P2 gate row (c): the popover links the `replacedBy`
 * tile): "Show {replacement}" beside the docs link.
 */
export const ControlRemovedWithLink: Story = {
	args: {
		size: "control",
		label: "Azure Functions",
		feature: "Azure Functions deploy",
		status: "removed",
		since: undefined,
		until: "0.10.2",
		replacedBy: "Azure Container Apps",
		version: "0.10.2",
		upgradeCommand: undefined,
		onShowReplacement: fn(),
	} as Story["args"],
	render: (args) => (
		<div className="flex h-96 items-start gap-2">
			<VersionNotice {...args} />
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const control = within(canvasElement).getByRole("button", {
			name: /Azure Functions/,
		});
		await expect(control).toHaveTextContent("Removed in 0.10.2");
		await userEvent.click(control);
		const popover = await within(document.body).findByRole("dialog", {
			name: "Azure Functions deploy was removed in OAK 0.10.2",
		});
		await expect(popover).toHaveTextContent(
			"Use Azure Container Apps instead.",
		);
		await userEvent.click(
			within(popover).getByRole("button", {
				name: "Show Azure Container Apps",
			}),
		);
		await expect(
			(args as { onShowReplacement: () => void }).onShowReplacement,
		).toHaveBeenCalledOnce();
	},
};

/** The keyboard: Tab to the control, Enter opens the popover with focus in it, Escape closes it and focus returns. */
export const Keyboard: Story = {
	args: { size: "control", label: "Azure Functions" },
	render: (args) => (
		<div className="flex h-96 items-start gap-2">
			<VersionNotice {...args} />
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const control = within(canvasElement).getByRole("button", {
			name: /Azure Functions/,
		});
		await tabTo(control);
		await expectFocusRing(control);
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
		await waitFor(() => expect(control).toHaveFocus());
		// For the screenshot: open again from the keyboard.
		await userEvent.keyboard("{Enter}");
		await within(document.body).findByRole("dialog");
	},
};

const UNKNOWN_DETAIL =
	"The Studio cannot tell which OAK version this project uses yet, so it cannot check that Azure Functions deploy is supported. Wait while it reads the version, or check that the project lists agentkernel in its dependencies.";

/** The project's version is not known: the tab says so and what to do; there is no version to upgrade from. */
export const TabUnknown: Story = {
	args: {
		status: "unknown",
		since: undefined,
		version: undefined,
		upgradeCommand: undefined,
	} as Story["args"],
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(
			within(el).getByRole("heading", { name: "OAK version unknown" }),
		).toBeVisible();
		await expect(el).toHaveTextContent(UNKNOWN_DETAIL);
		await expect(el.querySelector("[data-slot=code-block]")).toBeNull();
		await expect(
			within(el).getByRole("button", { name: "Open the docs" }),
		).toBeVisible();
	},
};

/** A form section while the version is not known: the banner over its fields, which stay read-only until then. */
export const SectionUnknown: Story = {
	args: {
		size: "section",
		status: "unknown",
		since: undefined,
		version: undefined,
		upgradeCommand: undefined,
		onOpenDocs: undefined,
	} as Story["args"],
	render: (args) => (
		<div className="flex max-w-dialog-l flex-col gap-4">
			<VersionNotice {...args} />
			<Input label="Function app name" value="support-triage" isReadOnly />
		</div>
	),
	play: async ({ canvasElement }) => {
		const el = notice(canvasElement);
		await expect(el).toHaveAttribute("data-tone", "info");
		await expect(el).toHaveTextContent("OAK version unknown");
		await expect(el).toHaveTextContent(
			`${UNKNOWN_DETAIL} The fields below are read-only until then.`,
		);
		await expect(el.querySelector("[data-slot=code-block]")).toBeNull();
	},
};

/** One control while the version is not known: it keeps its place with "Version unknown"; the popover says why. */
export const ControlUnknown: Story = {
	args: {
		size: "control",
		label: "Azure Functions",
		status: "unknown",
		since: undefined,
		version: undefined,
		upgradeCommand: undefined,
	} as Story["args"],
	render: (args) => (
		<div className="flex h-96 items-start gap-2">
			<VersionNotice {...args} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const control = within(canvasElement).getByRole("button", {
			name: /Azure Functions/,
		});
		await expect(control).toHaveTextContent("Version unknown");
		await userEvent.click(control);
		const popover = await within(document.body).findByRole("dialog", {
			name: "OAK version unknown",
		});
		await expect(popover).toHaveTextContent(UNKNOWN_DETAIL);
		await expect(popover.querySelector("[data-slot=code-block]")).toBeNull();
	},
};
