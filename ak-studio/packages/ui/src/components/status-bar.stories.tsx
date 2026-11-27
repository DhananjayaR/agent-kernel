// The status bar's states, and its drop order (P2 design gate row (b), section 2 question 2) at the gate's widths:
// at 1440 px everything shows; at 1100 px, with the longest P2 labels, the path has shrunk and the Studio's version
// hides; at 1000 px (the window's minimum today) the file sync and coding agent chips go icon-only, with a tooltip.
// The OAK version item never hides.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { atViewport, supportTriageStatus } from "../lib/shell-fixtures";
import {
	expectHeight,
	expectNoOverflow,
	expectTokenColour,
	tabTo,
} from "../lib/story-checks";
import { Button } from "./button";
import { StatusBar, type StatusBarProps } from "./status-bar";
import { VersionItem } from "./version-item";

const onCopy = fn();

const meta = {
	title: "Shell/Status bar",
	component: StatusBar,
	args: supportTriageStatus,
	beforeEach: () => {
		onCopy.mockClear();
	},
	parameters: { fullBleed: true },
} satisfies Meta<typeof StatusBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * support-triage: the working directory and git branch at the start; the Python environment, file sync and the
 * coding agent (StatusChips), the project's OAK version (P2's slot) and the Studio's version at the end.
 */
export const Default: Story = {
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole("contentinfo");
		await expectHeight(bar, 32);
		await expect(bar).toHaveTextContent("~/code/support-triage");
		await expect(bar).toHaveTextContent("Git branchmain");
		const chips = [...bar.querySelectorAll('[data-slot="status-chip"]')];
		await expect(chips.map((c) => c.textContent)).toEqual([
			"Python 3.12 (.venv)",
			"Files in sync",
			"Claude Agent connected",
		]);
		// The coding agent's sparkle is the AI colour (the coding agent only).
		const sparkle = bar.querySelector(
			'[data-slot="coding-agent"] > svg',
		) as Element;
		await expectTokenColour(sparkle, "color", "text-text-accent-ai");
		await expect(bar).toHaveTextContent("OAK 0.10.2");
		const version = bar.querySelector(
			'[data-slot="app-version-number"]',
		) as HTMLElement;
		await expect(version).toHaveTextContent("0.1.0");
		await expect(getComputedStyle(version).fontVariantNumeric).toBe(
			"tabular-nums",
		);
	},
};

/** States other than ready: the environment missing, a change on disk being read, the agent not set up. */
export const NotReady: Story = {
	args: {
		python: { status: "not-set-up", label: "No Python environment" },
		fileSync: { status: "running", label: "Reading changes" },
		codingAgent: { status: "waiting", label: "Claude Agent signed out" },
	},
	play: async ({ canvasElement }) => {
		const statuses = [
			...canvasElement.querySelectorAll('[data-slot="status-chip"]'),
		].map((c) => c.getAttribute("data-status"));
		await expect(statuses).toEqual(["not-set-up", "running", "waiting"]);
	},
};

/** No project open (the app in P1a): only the Studio's version. */
export const NoProject: Story = {
	args: {
		workingDirectory: undefined,
		gitBranch: undefined,
		python: undefined,
		fileSync: undefined,
		codingAgent: undefined,
		kernelVersion: undefined,
	},
	play: async ({ canvasElement }) => {
		const bar = within(canvasElement).getByRole("contentinfo");
		await expect(bar).toHaveTextContent(/^Studio 0\.1\.0$/);
	},
};

/** The working directory's copy action (the feature passes the clipboard call). */
export const CopyPath: Story = {
	args: { onCopyWorkingDirectory: onCopy },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Copy path" }),
		);
		await expect(onCopy).toHaveBeenCalledWith("~/code/support-triage");
	},
};

/** A folder under the home folder, shown as `~`: Copy copies the full path (PathChip's `fullPath`). */
export const CopyFullPath: Story = {
	args: {
		workingDirectoryFullPath: "/home/studio/code/support-triage",
		onCopyWorkingDirectory: onCopy,
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Copy path" }),
		);
		await expect(onCopy).toHaveBeenCalledWith(
			"/home/studio/code/support-triage",
		);
	},
};

/** The longest labels P2 shows: a long path, a file that cannot be read, and the newer version. */
const NARROW: StatusBarProps = {
	...supportTriageStatus,
	workingDirectory:
		"~/code/clients/acme/customer-support-triage-with-escalations",
	gitBranch: "feature/escalation-routing",
	fileSync: { status: "failed", label: "pyproject.toml cannot be read" },
	kernelVersion: (
		<VersionItem
			version="0.12.0"
			note="newer"
			source="installed"
			python="3.12 (.venv)"
			knownUpTo="0.10.2"
		/>
	),
};

const bar = (root: HTMLElement) => within(root).getByRole("contentinfo");

/** The bar holds: one row, 32 px, its ends apart, the start at least 128 px, nothing past the edge. */
async function expectBarHolds(root: HTMLElement) {
	await document.fonts.ready;
	const el = bar(root);
	await expectHeight(el, 32);
	const start = el.querySelector(
		'[data-slot="status-bar-start"]',
	) as HTMLElement;
	const end = el.querySelector('[data-slot="status-bar-end"]') as HTMLElement;
	await expect(start.getBoundingClientRect().right).toBeLessThanOrEqual(
		end.getBoundingClientRect().left,
	);
	await expect(start.getBoundingClientRect().width).toBeGreaterThanOrEqual(128);
	// The path cuts in the middle by design (PathChip); everything at the end is whole.
	await expectNoOverflow(end);
	await expect(within(el).getByRole("button", { name: /^OAK / })).toBeVisible();
}

/** 1440 px: every item in full, the Studio's version included. */
export const At1440: Story = {
	...atViewport("studio1440"),
	args: NARROW,
	play: async ({ canvasElement }) => {
		await expect(window.innerWidth).toBe(1440);
		await expectBarHolds(canvasElement);
		const el = bar(canvasElement);
		await expect(el).not.toHaveAttribute("data-drop");
		await expect(el).toHaveTextContent("Studio 0.1.0");
		await expect(el.querySelector("[data-icon-only]")).toBeNull();
	},
};

/** 1100 px (the layout floor): the path has shrunk to its minimum, then the Studio's version hides. */
export const At1100: Story = {
	...atViewport("studio1100"),
	args: NARROW,
	play: async ({ canvasElement }) => {
		await expect(window.innerWidth).toBe(1100);
		await expectBarHolds(canvasElement);
		const el = bar(canvasElement);
		await expect(el).toHaveAttribute("data-drop", "1");
		await expect(el).not.toHaveTextContent("Studio 0.1.0");
		await expect(el).toHaveTextContent("pyproject.toml cannot be read");
		await expect(el).toHaveTextContent("Claude Agent connected");
		await expect(el).toHaveTextContent("OAK 0.12.0 · Studio update available");
	},
};

/**
 * 1000 px (the window's minimum today): the file sync and coding agent chips show their icon only, named by their
 * label, which a tooltip shows on focus or hover. The Python chip and the version item stay in full.
 */
export const At1000: Story = {
	...atViewport("studio1000"),
	args: NARROW,
	play: async ({ canvasElement }) => {
		await expect(window.innerWidth).toBe(1000);
		await expectBarHolds(canvasElement);
		const el = bar(canvasElement);
		await expect(el).toHaveAttribute("data-drop", "2");
		await expect(el).not.toHaveTextContent("Studio 0.1.0");
		const sync = within(el).getByRole("img", {
			name: "pyproject.toml cannot be read",
		});
		await expect(sync).toHaveAttribute("data-icon-only");
		await expect(sync).toHaveAttribute("data-status", "failed");
		await expect(
			within(el).getByRole("img", { name: "Claude Agent connected" }),
		).toHaveAttribute("data-icon-only");
		await expect(el).toHaveTextContent("Python 3.12 (.venv)");
		await expect(el).toHaveTextContent("OAK 0.12.0 · Studio update available");
		// The tooltip: Tab to the icon-only chip; its label shows.
		await tabTo(
			within(el).getByRole("img", { name: "pyproject.toml cannot be read" }),
		);
		const focused = document.activeElement as HTMLElement;
		await expect(focused).toHaveAttribute("data-icon-only");
		await expect(getComputedStyle(focused).outlineStyle).toBe("solid");
		const tip = await within(document.body).findByRole("tooltip");
		await expect(tip).toHaveTextContent("pyproject.toml cannot be read");
	},
};

/** The bar in a frame the story narrows and widens with its buttons. */
function Resizable(args: StatusBarProps) {
	const [narrow, setNarrow] = useState(false);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex gap-2 px-3">
				<Button onPress={() => setNarrow(true)}>Narrow</Button>
				<Button onPress={() => setNarrow(false)}>Widen</Button>
			</div>
			<div className={narrow ? "w-dialog-l" : "w-full"}>
				<StatusBar {...args} />
			</div>
		</div>
	);
}

/** Widening the window again brings every item back in full (the bar measures from the full form each time). */
export const DropsAndReturns: Story = {
	args: NARROW,
	render: (args) => <Resizable {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const el = bar(canvasElement);
		await expect(el).not.toHaveAttribute("data-drop");
		await userEvent.click(canvas.getByRole("button", { name: "Narrow" }));
		await waitFor(() => expect(el).toHaveAttribute("data-drop", "2"));
		await userEvent.click(canvas.getByRole("button", { name: "Widen" }));
		await waitFor(() => expect(el).not.toHaveAttribute("data-drop"));
		await expect(el).toHaveTextContent("Studio 0.1.0");
	},
};

/**
 * 1100 px with the path's reveal and copy actions: the folder name is cut at its start with an ellipsis (its end
 * kept), and every action stays whole and in view.
 */
export const At1100WithActions: Story = {
	...atViewport("studio1100"),
	args: {
		...NARROW,
		onRevealWorkingDirectory: fn(),
		onCopyWorkingDirectory: fn(),
	},
	play: async ({ canvasElement }) => {
		await expectBarHolds(canvasElement);
		const el = bar(canvasElement);
		const start = el.querySelector(
			'[data-slot="status-bar-start"]',
		) as HTMLElement;
		const name = el.querySelector('[data-slot="path-name"]') as HTMLElement;
		await expect(name).toHaveAttribute("dir", "rtl");
		await expect(getComputedStyle(name).textOverflow).toBe("ellipsis");
		// Cut: its text is wider than its box, so the ellipsis shows.
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		const box = start.getBoundingClientRect();
		for (const label of ["Reveal in file manager", "Copy path"]) {
			const action = within(el).getByRole("button", { name: label });
			const r = action.getBoundingClientRect();
			await expect(r.left).toBeGreaterThanOrEqual(box.left);
			await expect(r.right).toBeLessThanOrEqual(box.right);
			await expect(r.width).toBeGreaterThan(0);
		}
	},
};

/** The version reader answers after the bar mounted (the shell mounts first): the bar measures again and drops. */
function VersionArrives(args: StatusBarProps) {
	const [read, setRead] = useState(false);
	return (
		<div className="flex h-full flex-col justify-between">
			<div className="px-3 pt-3">
				<Button onPress={() => setRead(true)}>Read the version</Button>
			</div>
			<StatusBar
				{...args}
				kernelVersion={read ? args.kernelVersion : undefined}
			/>
		</div>
	);
}

export const VersionArrivesAfterMount: Story = {
	...atViewport("studio1000"),
	args: NARROW,
	render: (args) => <VersionArrives {...args} />,
	play: async ({ canvasElement }) => {
		const el = bar(canvasElement);
		await expect(el.querySelector('[data-slot="kernel-version"]')).toBeNull();
		const before = el.getAttribute("data-drop");
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Read the version" }),
		);
		await waitFor(() => expect(el).toHaveAttribute("data-drop", "2"));
		await expect(before).not.toBe("2");
		await expectBarHolds(canvasElement);
	},
};
