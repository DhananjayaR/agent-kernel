// RecentProjectRow's five forms (P2 design gate row (a), section 1 question 3): the version as text, "OAK 0.10.2";
// "OAK 0.9.3 · read-only" with the warning icon; "OAK 0.12.0 · newer" with the info icon; "OAK >=0.10 · not
// installed" with the not-set-up icon; and "Folder not found" with "Remove from list". Then no version on record,
// the list as Welcome shows it in a narrow column, and the keyboard.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	expectFocusRing,
	expectNoOverflow,
	expectTokenColour,
	tabTo,
} from "../lib/story-checks";
import { RecentProjectRow } from "./recent-project-row";

const onOpen = fn();
const onRemove = fn();

const meta = {
	title: "Patterns/Recent project row",
	component: RecentProjectRow,
	args: {
		name: "support-triage",
		path: "~/code/support-triage",
		frameworks: ["OpenAI Agents SDK", "LangGraph", "Google ADK"],
		version: { version: "0.10.2" },
		lastOpened: "today",
		onOpen,
		onRemove,
	},
	beforeEach: () => {
		onOpen.mockClear();
		onRemove.mockClear();
	},
	decorators: [
		(Story) => (
			<div className="w-dialog-m">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof RecentProjectRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (root: HTMLElement) =>
	root.querySelector("[data-slot=recent-project-row]") as HTMLElement;
const versionText = (root: HTMLElement) =>
	root.querySelector("[data-slot=version-text]") as HTMLElement;

/** Supported: name, version, last opened; then the path chip and the framework marks. Pressing the name opens it. */
export const Supported: Story = {
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(versionText(el)).toHaveTextContent(/^OAK 0\.10\.2$/);
		await expect(versionText(el).querySelector("svg")).toBeNull();
		await expect(within(el).getByText("0.10.2")).toHaveClass("mono-literal");
		await expect(el).toHaveTextContent("Last opened today");
		await expect(el.querySelector("[data-slot=path-chip]")).toHaveTextContent(
			"~/code/support-triage",
		);
		await expect(
			within(el).getByRole("list", { name: "Frameworks" }),
		).toHaveTextContent("OpenAI Agents SDKLangGraphGoogle ADK");
		await userEvent.click(
			within(el).getByRole("button", { name: "Open support-triage" }),
		);
		await expect(onOpen).toHaveBeenCalledOnce();
	},
};

/** Below the floor: "OAK 0.9.3 · read-only" with the warning icon. It still opens (read-only). */
export const ReadOnly: Story = {
	args: {
		name: "research-crew",
		path: "~/code/research-crew",
		frameworks: ["CrewAI"],
		version: { version: "0.9.3", note: "readOnly" },
		lastOpened: "3 days ago",
	},
	play: async ({ canvasElement }) => {
		const text = versionText(row(canvasElement));
		await expect(text).toHaveTextContent("OAK 0.9.3 · read-only");
		await expectTokenColour(
			text.querySelector("svg") as Element,
			"color",
			"text-text-status-warning",
		);
	},
};

/** Newer than this Studio knows: "OAK 0.12.0 · newer" with the info icon. */
export const Newer: Story = {
	args: { version: { version: "0.12.0", note: "newer" } },
	play: async ({ canvasElement }) => {
		const text = versionText(row(canvasElement));
		await expect(text).toHaveTextContent("OAK 0.12.0 · newer");
		await expect(text).toHaveAttribute("data-note", "newer");
		await expect(text.querySelector("svg")).not.toBeNull();
	},
};

/** Not installed when last opened: the constraint, "OAK >=0.10 · not installed", the not-set-up icon. */
export const NotInstalled: Story = {
	args: {
		name: "research-crew",
		path: "~/code/research-crew",
		frameworks: ["CrewAI"],
		version: { constraint: ">=0.10", note: "notInstalled" },
		lastOpened: "3 days ago",
	},
	play: async ({ canvasElement }) => {
		const text = versionText(row(canvasElement));
		await expect(text).toHaveTextContent("OAK >=0.10 · not installed");
		const constraint = within(text).getByText(">=0.10");
		await expect(getComputedStyle(constraint).fontVariantLigatures).toBe(
			"none",
		);
		await expectTokenColour(
			text.querySelector("svg") as Element,
			"color",
			"text-text-muted",
		);
	},
};

/** The folder is gone: the row keeps its place with the error banner, "Folder not found" and "Remove from list". */
export const FolderMissing: Story = {
	args: {
		name: "research-crew",
		path: "~/code/research-crew",
		frameworks: ["CrewAI"],
		version: { version: "0.9.3", note: "readOnly" },
		lastOpened: "3 days ago",
		missing: true,
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(el).toHaveAttribute("data-missing");
		// A static banner: there on load, so not announced (no alert or status role).
		const banner = el.querySelector("[data-slot=inline-banner]") as HTMLElement;
		await expect(banner).toHaveTextContent("Folder not found");
		await expect(banner).not.toHaveAttribute("role");
		await expect(banner).toHaveAttribute("data-tone", "danger");
		// The name no longer opens anything.
		await expect(
			within(el).queryByRole("button", { name: /^Open / }),
		).toBeNull();
		await expect(versionText(el)).toBeNull();
		await userEvent.click(
			within(el).getByRole("button", { name: "Remove from list" }),
		);
		await expect(onRemove).toHaveBeenCalledOnce();
	},
};

/** No version on record ("" counts as none) and no frameworks: nothing is shown in their place. */
export const NoVersion: Story = {
	args: {
		version: { version: "", constraint: "" },
		frameworks: [],
		lastOpened: "",
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(versionText(el)).toBeNull();
		await expect(within(el).queryByRole("list")).toBeNull();
		await expect(el).not.toHaveTextContent("Last opened");
	},
};

/** The recent list in a 320 px column with a long name and path: everything wraps; nothing goes past the edge. */
export const Narrow: Story = {
	args: {
		name: "customer-support-triage-with-escalations",
		path: "~/code/clients/acme/customer-support-triage-with-escalations",
		version: { constraint: ">=0.10", note: "notInstalled" },
		lastOpened: "3 days ago",
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		await expectNoOverflow(row(canvasElement));
	},
};

/** The keyboard: Tab reaches the name (Enter opens the project), then the path's actions. */
export const Keyboard: Story = {
	args: { onRevealPath: fn(), onCopyPath: fn() },
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		const open = within(el).getByRole("button", {
			name: "Open support-triage",
		});
		await tabTo(open);
		await expectFocusRing(open);
		await userEvent.keyboard("{Enter}");
		await expect(onOpen).toHaveBeenCalledOnce();
		await userEvent.tab();
		await expect(
			within(el).getByRole("button", { name: "Reveal in file manager" }),
		).toHaveFocus();
	},
};
