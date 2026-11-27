// ToolchainRow and ToolchainCard (P2 design gate row (a), section 1 question 2): the three tiers, each with every
// state (found; missing and the wrong version, failed for a required tool and not set up for the others; checking),
// the install link only where action is needed, the card as Welcome shows it (returning, checking, nothing
// installed), a long path in a narrow card, and the keyboard.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { expectFocusRing, expectNoOverflow, tabTo } from "../lib/story-checks";
import { JobProgressView } from "./job-progress";
import {
	ToolchainCard,
	type ToolchainCardRow,
	ToolchainRow,
} from "./toolchain-row";

const onInstall = fn();

const meta = {
	title: "Patterns/Toolchain row",
	component: ToolchainRow,
	args: {
		tool: "uv",
		neededFor: "Everything",
		tier: "required",
		state: "found",
		path: "~/.local/bin/uv",
		version: "0.9.5",
		onInstall,
	},
	beforeEach: () => {
		onInstall.mockClear();
	},
	decorators: [
		(Story) => (
			<div className="w-dialog-m">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ToolchainRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (root: HTMLElement) =>
	root.querySelector("[data-slot=toolchain-row]") as HTMLElement;
const chip = (root: HTMLElement) =>
	root.querySelector("[data-slot=status-chip]") as HTMLElement;

/** Found: the tool, what it is needed for, its path and version, "Found"; no install link. */
export const Found: Story = {
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(el).toHaveTextContent("uvEverything");
		await expect(chip(el)).toHaveAttribute("data-status", "passed");
		await expect(chip(el)).toHaveTextContent("Found");
		await expect(within(el).getByText("0.9.5")).toHaveClass("mono-literal");
		await expect(el.querySelector("[data-slot=path-chip]")).toHaveTextContent(
			"~/.local/bin/uv",
		);
		await expect(within(el).queryByRole("button")).toBeNull();
	},
};

/** A required tool missing: failed, "Missing", and the install link. */
export const RequiredMissing: Story = {
	args: { state: "missing", path: undefined, version: undefined },
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "failed");
		await expect(chip(el)).toHaveTextContent("Missing");
		await expect(el.querySelector("[data-slot=tool-location]")).toBeNull();
		await userEvent.click(
			within(el).getByRole("button", { name: "How to install uv" }),
		);
		await expect(onInstall).toHaveBeenCalledOnce();
	},
};

/** A required tool of the wrong version (Python 3.11): failed, "Wrong version", where it was found, the link. */
export const RequiredWrongVersion: Story = {
	args: {
		tool: "Python 3.12 or 3.13",
		state: "wrongVersion",
		path: "/usr/bin/python3",
		version: "3.11.9",
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "failed");
		await expect(chip(el)).toHaveTextContent("Wrong version");
		await expect(el).toHaveTextContent("3.11.9");
		await expect(
			within(el).getByRole("button", {
				name: "How to install Python 3.12 or 3.13",
			}),
		).toBeVisible();
	},
};

/** A tool some features need, missing: not set up, "Not installed", what it affects, and the link. No red. */
export const FeatureMissing: Story = {
	args: {
		tool: "Terraform",
		neededFor: "Deploy. Only deploying is affected.",
		tier: "feature",
		state: "missing",
		path: undefined,
		version: undefined,
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "not-set-up");
		await expect(chip(el)).toHaveTextContent("Not installed");
		await expect(el).toHaveTextContent("Only deploying is affected.");
		await expect(
			within(el).getByRole("button", { name: "How to install Terraform" }),
		).toBeVisible();
	},
};

/** A tool some features need, of the wrong version: not set up, "Wrong version". */
export const FeatureWrongVersion: Story = {
	args: {
		tool: "Docker",
		neededFor:
			"Deploy targets that ship a container image, Google Cloud serverless among them",
		tier: "feature",
		state: "wrongVersion",
		path: "/usr/bin/docker",
		version: "19.03.8",
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "not-set-up");
		await expect(chip(el)).toHaveTextContent("Wrong version");
	},
};

/** An optional tool, missing: not set up, "Not installed"; found it reads "Found". */
export const OptionalMissing: Story = {
	args: {
		tool: "git",
		neededFor: "Optional. Shows the branch and changed files.",
		tier: "optional",
		state: "missing",
		path: undefined,
		version: undefined,
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "not-set-up");
		await expect(chip(el)).toHaveTextContent("Not installed");
	},
};

/** Checking: running, "Checking"; no path or link yet, even with a link given. */
export const Checking: Story = {
	args: {
		tool: "Google Cloud CLI",
		neededFor: "Deploy to Google Cloud",
		tier: "feature",
		state: "checking",
	},
	play: async ({ canvasElement }) => {
		const el = row(canvasElement);
		await expect(chip(el)).toHaveAttribute("data-status", "running");
		await expect(chip(el)).toHaveTextContent("Checking");
		await expect(el.querySelector("[data-slot=tool-location]")).toBeNull();
		await expect(within(el).queryByRole("button")).toBeNull();
	},
};

/** A long path and caption in a 320 px card: they wrap; nothing goes past the edge. */
export const LongPath: Story = {
	args: {
		tool: "Azure CLI",
		neededFor: "Deploy to Azure (Container Apps and Functions)",
		tier: "feature",
		path: "C:\\Program Files\\Microsoft SDKs\\Azure\\CLI2\\wbin\\az.cmd",
		version: "2.67.0",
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

const ROWS: ToolchainCardRow[] = [
	{
		id: "python",
		tool: "Python 3.12 or 3.13",
		neededFor: "Everything",
		tier: "required",
		state: "found",
		path: "/usr/bin/python3.12",
		version: "3.12.4",
	},
	{
		id: "uv",
		tool: "uv",
		neededFor: "Everything",
		tier: "required",
		state: "found",
		path: "~/.local/bin/uv",
		version: "0.9.5",
	},
	{
		id: "claude",
		tool: "Claude Code",
		neededFor: "Build with AI",
		tier: "feature",
		state: "found",
		path: "~/.local/bin/claude",
		version: "2.1.3",
	},
	{
		id: "terraform",
		tool: "Terraform",
		neededFor: "Deploy. Only deploying is affected.",
		tier: "feature",
		state: "missing",
		onInstall: fn(),
	},
	{
		id: "docker",
		tool: "Docker",
		neededFor:
			"Deploy targets that ship a container image, Google Cloud serverless among them",
		tier: "feature",
		state: "found",
		path: "/usr/bin/docker",
		version: "27.3.1",
	},
	{
		id: "aws",
		tool: "AWS CLI",
		neededFor: "Deploy to AWS",
		tier: "feature",
		state: "found",
		path: "/usr/local/bin/aws",
		version: "2.22.4",
	},
	{
		id: "azure",
		tool: "Azure CLI",
		neededFor: "Deploy to Azure",
		tier: "feature",
		state: "missing",
		onInstall: fn(),
	},
	{
		id: "gcloud",
		tool: "Google Cloud CLI",
		neededFor: "Deploy to Google Cloud",
		tier: "feature",
		state: "missing",
		onInstall: fn(),
	},
	{
		id: "git",
		tool: "git",
		neededFor: "Optional. Shows the branch and changed files.",
		tier: "optional",
		state: "found",
		path: "/usr/bin/git",
		version: "2.47.1",
	},
];

/** The card as Welcome shows it: the three tiers in order, "Show commands" and "Recheck". */
export const Card: Story = {
	render: () => (
		<ToolchainCard
			rows={ROWS}
			onRecheck={fn()}
			onShowCommands={fn()}
			className="w-dialog-m"
		/>
	),
	decorators: [],
	play: async ({ canvasElement }) => {
		const card = canvasElement.querySelector(
			"[data-slot=toolchain-card]",
		) as HTMLElement;
		await expect(
			within(card).getByRole("heading", { level: 2, name: "This computer" }),
		).toBeVisible();
		const headings = within(card)
			.getAllByRole("heading", { level: 3 })
			.map((h) => h.textContent);
		await expect(headings).toEqual([
			"Needed for everything",
			"Needed by some features",
			"Optional",
		]);
		// Red only where the app cannot work: no failed chip while the required tools are found.
		await expect(card.querySelector("[data-status=failed]")).toBeNull();
		await expect(
			within(card).getByRole("button", { name: "Recheck" }),
		).toBeVisible();
		await expect(
			within(card).getByRole("button", { name: "Show commands" }),
		).toBeVisible();
	},
};

/** Checking: the detection job in the card, "Recheck" pending, each tool "Checking" until it answers. */
export const CardChecking: Story = {
	render: () => (
		<ToolchainCard
			rows={ROWS.map((r, i) =>
				i < 6 ? r : { ...r, state: "checking" as const },
			)}
			onRecheck={fn()}
			isChecking
			onShowCommands={fn()}
			job={
				<JobProgressView
					title="Checking this computer"
					state="running"
					elapsedMs={2_000}
					step={{ step: 7, steps: 9, label: "Google Cloud CLI" }}
					onShowCommands={fn()}
				/>
			}
			className="w-dialog-m"
		/>
	),
	decorators: [],
	play: async ({ canvasElement }) => {
		const card = canvasElement.querySelector(
			"[data-slot=toolchain-card]",
		) as HTMLElement;
		await expect(card).toHaveTextContent("Checking this computer");
		await expect(
			card.querySelectorAll('[data-status="running"][data-slot=status-chip]')
				.length,
		).toBeGreaterThanOrEqual(3);
	},
};

/** Nothing installed: Python and uv failed, every other tool not set up, each with its install link. */
export const CardNothingInstalled: Story = {
	render: () => (
		<ToolchainCard
			rows={ROWS.map(({ path, version, ...r }) => ({
				...r,
				state: "missing" as const,
				onInstall: fn(),
			}))}
			onRecheck={fn()}
			onShowCommands={fn()}
			className="w-dialog-m"
		/>
	),
	decorators: [],
	play: async ({ canvasElement }) => {
		const card = canvasElement.querySelector(
			"[data-slot=toolchain-card]",
		) as HTMLElement;
		await expect(
			card.querySelectorAll('[data-slot=status-chip][data-status="failed"]')
				.length,
		).toBe(2);
		await expect(
			within(card).getAllByRole("button", { name: /^How to install / }),
		).toHaveLength(ROWS.length);
	},
};

/** The keyboard: Tab reaches the card's actions, then each install link in reading order. */
export const Keyboard: Story = {
	render: () => (
		<ToolchainCard
			rows={ROWS}
			onRecheck={fn()}
			onShowCommands={fn()}
			className="w-dialog-m"
		/>
	),
	decorators: [],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const order = [
			canvas.getByRole("button", { name: "Show commands" }),
			canvas.getByRole("button", { name: "Recheck" }),
			canvas.getByRole("button", { name: "How to install Terraform" }),
			canvas.getByRole("button", { name: "How to install Azure CLI" }),
		];
		await tabTo(order[0] as HTMLElement);
		for (const el of order.slice(1)) {
			await userEvent.tab();
			await expect(el).toHaveFocus();
		}
		await expectFocusRing(order[3] as HTMLElement);
	},
};
