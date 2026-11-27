// CommandsView (P2 design gate row (b), section 3): master and detail, one story per state the gate lists: a running
// command selected (with "Stop" and the job's caution), an ended, a failed and a stopped one, a long output (the
// buffer's last 10,000 lines, the earlier ones counted), the empty list, the job filter (and its empty form), a new
// command arriving while one is selected (it never takes the selection), the keyboard, and the view in Welcome's
// extra-large dialog at 1440 and 1000 px.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { atViewport } from "../lib/shell-fixtures";
import {
	expectFocusRing,
	expectInsetFocusRing,
	expectNoOverflow,
	tabTo,
} from "../lib/story-checks";
import { Button } from "./button";
import {
	type CommandItem,
	CommandsView,
	type CommandsViewProps,
} from "./commands-view";
import { Modal } from "./modal";
import type { StreamLine } from "./streaming-list";

const CWD = "~/code/support-triage";

const COMMANDS: CommandItem[] = [
	{
		id: "sync",
		executable: "uv",
		args: ["sync"],
		state: "ended",
		exitCode: 0,
		durationMs: 6_100,
		cwd: CWD,
	},
	{
		id: "pytest-stopped",
		executable: "uv",
		args: ["run", "pytest", "-q"],
		state: "stopped",
		durationMs: 3_400,
		cwd: CWD,
	},
	{
		id: "pytest-failed",
		executable: "uv",
		args: ["run", "pytest", "-q"],
		state: "ended",
		exitCode: 1,
		durationMs: 8_200,
		cwd: CWD,
	},
	{
		id: "run",
		executable: "uv",
		args: ["run", "python", "app.py"],
		env: [{ name: "OPENAI_API_KEY" }],
		state: "running",
		durationMs: 12_000,
		cwd: CWD,
	},
];

const lines = (texts: string[]): StreamLine[] =>
	texts.map((text, seq) => ({ seq, text }));

const OUTPUT: Record<string, StreamLine[]> = {
	sync: lines([
		"Resolved 84 packages in 12ms",
		"Installed 84 packages in 1.92s",
	]),
	"pytest-stopped": lines(["collecting ...", "Stopped by you."]),
	"pytest-failed": lines([
		"..F....................F.................",
		"FAILED tests/test_triage.py::test_escalates_refunds",
		"FAILED tests/test_triage.py::test_routes_billing",
		"2 failed, 40 passed in 8.12s",
	]),
	run: lines([
		"INFO:     Started server process [48211]",
		"INFO:     Waiting for application startup.",
		"INFO:     Application startup complete.",
		"INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)",
	]),
};

const onStop = fn();
const onCopyOutput = fn();
const onClearOutput = fn();
const onSelectionChange = fn();

/** The view with its selection held by the story, as the connected view holds it. */
function Stateful(props: CommandsViewProps) {
	const [selected, setSelected] = useState(props.selectedId ?? null);
	return (
		<CommandsView
			{...props}
			selectedId={selected}
			lines={props.lines ?? (selected ? OUTPUT[selected] : [])}
			onSelectionChange={(id) => {
				setSelected(id);
				props.onSelectionChange?.(id);
			}}
		/>
	);
}

const meta = {
	title: "Patterns/Commands view",
	component: CommandsView,
	args: {
		commands: COMMANDS,
		selectedId: "run",
		onStop,
		onCopyOutput,
		onClearOutput,
		onSelectionChange,
	},
	beforeEach: () => {
		for (const f of [onStop, onCopyOutput, onClearOutput, onSelectionChange])
			f.mockClear();
	},
	render: (args) => (
		<div className="flex h-96 flex-col rounded-control border border-border-default bg-surface-raised">
			<Stateful {...args} className="min-h-0 flex-1" />
		</div>
	),
} satisfies Meta<typeof CommandsView>;

export default meta;
type Story = StoryObj<typeof meta>;

const view = (root: ParentNode) =>
	root.querySelector("[data-slot=commands-view]") as HTMLElement;
const header = (root: ParentNode) =>
	root.querySelector(
		"[data-slot=commands-detail] [data-slot=stream-header]",
	) as HTMLElement;
const list = (root: HTMLElement) =>
	within(root).getByRole("listbox", { name: "Commands" });

/**
 * Running, selected: the list on the left (360 px), the header with the state, the command (its secret hidden), the
 * folder, the time so far and "Stop", over the output.
 */
export const Running: Story = {
	args: {
		stopCaution:
			"The local run stops at once. Requests it is handling now get no answer.",
	},
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		const master = el.querySelector("[data-slot=commands-master]") as Element;
		await expect(master.getBoundingClientRect().width).toBe(360);
		const options = within(list(el)).getAllByRole("option");
		await expect(options).toHaveLength(4);
		await expect(options[3]).toHaveAttribute("aria-selected", "true");
		const head = header(el);
		await expect(head).toHaveTextContent("Running");
		await expect(head.querySelector("code")).toHaveTextContent(
			"OPENAI_API_KEY=[hidden] uv run python app.py",
		);
		await expect(head).toHaveTextContent(CWD);
		await expect(head).toHaveTextContent("Running for 12.0 s");
		await expect(head).toHaveTextContent("Requests it is handling now");
		await userEvent.click(within(head).getByRole("button", { name: "Stop" }));
		await expect(onStop).toHaveBeenCalledWith("run");
		await expect(el).toHaveTextContent("Application startup complete.");
	},
};

/** Ended (exit 0): passed, how long it took, no "Stop". */
export const Ended: Story = {
	args: { selectedId: "sync" },
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		await expect(
			head.querySelector("[data-slot=commands-detail-status]"),
		).toHaveAttribute("data-status", "passed");
		await expect(head).toHaveTextContent("Exit 0");
		await expect(head).toHaveTextContent("Took 6.1 s");
		await expect(
			within(head).queryByRole("button", { name: "Stop" }),
		).toBeNull();
	},
};

/** Failed (exit 1): the failed tone, the failing output. */
export const Failed: Story = {
	args: { selectedId: "pytest-failed" },
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		await expect(
			head.querySelector("[data-slot=commands-detail-status]"),
		).toHaveAttribute("data-status", "failed");
		await expect(head).toHaveTextContent("Exit 1");
		await expect(canvasElement).toHaveTextContent("2 failed, 40 passed");
	},
};

/** Stopped by the person: "Stopped" with the not-set-up icon, never failed. */
export const Stopped: Story = {
	args: { selectedId: "pytest-stopped" },
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		await expect(
			head.querySelector("[data-slot=commands-detail-status]"),
		).toHaveAttribute("data-status", "not-set-up");
		await expect(head).toHaveTextContent("Stopped");
	},
};

const LONG = Array.from({ length: 10_000 }, (_, i) => ({
	seq: 2_500 + i,
	text: `[${String(2_500 + i).padStart(5, "0")}] terraform: module.agent.aws_lambda_function.handler: Still creating... (${i}s elapsed)`,
}));

/** A long output: the last 10,000 lines kept, the 2,500 before them counted; Copy and Clear are the output's. */
export const LongOutput: Story = {
	args: { selectedId: "run", lines: LONG, dropped: 2_500 },
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		// Virtualised: only the rows in view are in the page.
		await expect(
			el.querySelectorAll("[data-slot=stream-row]").length,
		).toBeLessThan(200);
		await waitFor(() => expect(el).toHaveTextContent("[12499]"));
		// The note of lines not kept is the first row, not part of the header.
		await expect(header(canvasElement)).not.toHaveTextContent("earlier lines");
		await userEvent.click(
			within(el).getByRole("button", { name: "Clear output" }),
		);
		await expect(onClearOutput).toHaveBeenCalledOnce();
	},
};

/**
 * The first output line says how many earlier lines were not kept (the gate puts it there, not in the header): it
 * is the list's first row, muted, and is not copied.
 */
export const DroppedFirstLine: Story = {
	args: { selectedId: "run", lines: LONG.slice(0, 8), dropped: 2_500 },
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		const rows = el.querySelector("[data-slot=stream-rows]") as HTMLElement;
		await expect(header(canvasElement)).not.toHaveTextContent("earlier lines");
		// Short enough to be whole in the list: the note first, then the lines.
		const first = rows.querySelector("[data-slot=stream-row]") as HTMLElement;
		await expect(first).toHaveTextContent("2,500 earlier lines not kept");
		await expect(first).toHaveAttribute("data-note");
		await expect(first).toHaveClass("text-text-muted");
		await expect(first.nextElementSibling).toHaveTextContent("[02500]");
		await userEvent.click(
			within(el).getByRole("button", { name: "Copy output" }),
		);
		const copied = onCopyOutput.mock.calls[0]?.[0] as string;
		await expect(copied.split("\n")).toHaveLength(8);
		await expect(copied).not.toContain("earlier lines");
	},
};

/** One earlier line not kept reads in the singular. */
export const DroppedOne: Story = {
	args: { selectedId: "run", lines: LONG.slice(0, 5), dropped: 1 },
	play: async ({ canvasElement }) => {
		await expect(view(canvasElement)).toHaveTextContent(
			"1 earlier line not kept",
		);
	},
};

/** The record outlived its output (only the newest outputs are kept): said in the output's place, not an error. */
export const OutputNotKept: Story = {
	args: { selectedId: "pytest-failed", lines: [], outputKept: false },
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		await expect(el).toHaveTextContent("Output no longer kept");
		await expect(el).not.toHaveTextContent("No output yet");
		await expect(within(el).queryByRole("alert")).toBeNull();
		await expect(
			within(el).getByRole("button", { name: "Copy output" }),
		).toBeDisabled();
	},
};

/**
 * "Stop" was refused (the job is finishing and cannot be cancelled): the reason reads in the header beside "Stop",
 * as an alert (with an icon, never colour alone), not in a toast. "Stop" stays.
 */
export const StopRefused: Story = {
	args: {
		stopCaution:
			"The local run stops at once. Requests it is handling now get no answer.",
		stopRefusal:
			"This job is finishing and can no longer be cancelled. Wait a moment for it to end.",
	},
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		const alert = within(head).getByRole("alert");
		await expect(alert).toHaveTextContent("This job is finishing");
		await expect(alert).toHaveClass("text-text-status-danger");
		await expect(alert.querySelector("svg")).not.toBeNull();
		// The refusal takes the caution's place.
		await expect(head).not.toHaveTextContent("Requests it is handling now");
		const stop = within(head).getByRole("button", { name: "Stop" });
		await expect(stop).toHaveAccessibleDescription(
			/This job is finishing and can no longer be cancelled/,
		);
	},
};

/** A command's state changes while it is selected: a live region says so (and says nothing on a new selection). */
function Finishing(args: CommandsViewProps) {
	const [commands, setCommands] = useState(COMMANDS);
	return (
		<div className="flex h-96 flex-col gap-2">
			<Button
				onPress={() =>
					setCommands(
						COMMANDS.map((c) =>
							c.id === "run"
								? { ...c, state: "ended" as const, exitCode: 1 }
								: c,
						),
					)
				}
				className="self-start"
			>
				End the app
			</Button>
			<div className="flex min-h-0 flex-1 flex-col rounded-control border border-border-default bg-surface-raised">
				<Stateful {...args} commands={commands} className="min-h-0 flex-1" />
			</div>
		</div>
	);
}

export const AnnouncesStateChange: Story = {
	args: { selectedId: "run" },
	render: (args) => <Finishing {...args} />,
	play: async ({ canvasElement }) => {
		const status = view(canvasElement).querySelector(
			":scope > [role=status]",
		) as HTMLElement;
		await expect(status).toHaveTextContent("");
		// Choosing another command announces nothing.
		await userEvent.click(
			within(list(view(canvasElement))).getAllByRole(
				"option",
			)[0] as HTMLElement,
		);
		await expect(status).toHaveTextContent("");
		await userEvent.click(
			within(list(view(canvasElement))).getAllByRole(
				"option",
			)[3] as HTMLElement,
		);
		await expect(status).toHaveTextContent("");
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "End the app" }),
		);
		await waitFor(() =>
			expect(status).toHaveTextContent(
				"OPENAI_API_KEY=[hidden] uv run python app.py: Exit 1",
			),
		);
	},
};

/**
 * The bottom panel at its 120 px minimum: the 48 px tab strip leaves the view 72 px. One header row (state,
 * command, folder, duration, Stop, Copy and Clear) leaves room for an output line.
 */
export const PanelMinimum: Story = {
	args: { selectedId: "pytest-failed" },
	render: (args) => (
		<div className="flex h-18 flex-col border-t border-border-default bg-surface-raised">
			<Stateful {...args} className="min-h-0 flex-1" />
		</div>
	),
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		await expect(head.getBoundingClientRect().height).toBeLessThanOrEqual(41);
		await expect(
			within(head).getByRole("button", { name: "Copy output" }),
		).toBeVisible();
		const rows = canvasElement.querySelector(
			"[data-slot=commands-detail] [data-slot=stream-rows]",
		) as HTMLElement;
		const box = rows.getBoundingClientRect();
		// At least one output line is wholly inside the rows' box (it follows the end: the last line shows).
		const whole = [
			...rows.querySelectorAll<HTMLElement>("[data-slot=stream-row]"),
		].filter((row) => {
			const r = row.getBoundingClientRect();
			return r.top >= box.top && r.bottom <= box.bottom;
		});
		await expect(whole.length).toBeGreaterThanOrEqual(1);
		await expect(whole.at(-1)).toHaveTextContent("2 failed, 40 passed");
	},
};

/**
 * The panel at its 120 px minimum, 1000 px wide, with a running command, the job's caution and a long folder: the
 * header stays one row (the folder goes, the command truncates, the caution is "Stop"'s tooltip and description), so
 * an output line still shows.
 */
export const PanelMinimumCaution: Story = {
	...atViewport("studio1000"),
	args: {
		selectedId: "long",
		commands: [
			{
				id: "long",
				executable: "terraform",
				args: ["apply", "-auto-approve", "-var-file=deploy/production.tfvars"],
				env: [{ name: "AWS_SECRET_ACCESS_KEY" }],
				state: "running",
				durationMs: 91_000,
				cwd: "~/code/clients/acme/customer-support-triage-with-escalations/deploy",
			},
		],
		lines: lines([
			"module.agent.aws_lambda_function.handler: Still creating...",
		]),
		stopCaution:
			"Stopping a deploy part-way can leave resources half made. Terraform releases its lock, and the next apply picks up from the state file.",
	},
	render: (args) => (
		<div className="flex h-18 flex-col border-t border-border-default bg-surface-raised">
			<Stateful {...args} className="min-h-0 flex-1" />
		</div>
	),
	play: async ({ canvasElement }) => {
		const head = header(canvasElement);
		await waitFor(() =>
			expect(head.getBoundingClientRect().height).toBeLessThanOrEqual(41),
		);
		await expect(head.querySelector("[data-slot=path-chip]")).toBeNull();
		const stop = within(head).getByRole("button", { name: "Stop" });
		await expect(stop).toBeVisible();
		await expect(stop).toHaveAccessibleDescription(
			/Stopping a deploy part-way/,
		);
		const rows = canvasElement.querySelector(
			"[data-slot=commands-detail] [data-slot=stream-rows]",
		) as HTMLElement;
		const box = rows.getBoundingClientRect();
		const whole = [
			...rows.querySelectorAll<HTMLElement>("[data-slot=stream-row]"),
		].filter((row) => {
			const r = row.getBoundingClientRect();
			return r.top >= box.top && r.bottom <= box.bottom;
		});
		await expect(whole.length).toBeGreaterThanOrEqual(1);
		await expect(whole.at(-1)).toHaveTextContent("Still creating");
		// The caution is also a tooltip on "Stop", read on keyboard focus.
		await tabTo(stop);
		await within(document.body).findByRole("tooltip");
		await expect(within(document.body).getByRole("tooltip")).toHaveTextContent(
			"Stopping a deploy part-way",
		);
	},
};

/** Nothing selected yet (none chosen, and a new command never takes the selection): the detail asks for a choice. */
export const NoSelection: Story = {
	args: { selectedId: null },
	play: async ({ canvasElement }) => {
		await expect(view(canvasElement)).toHaveTextContent(
			"Select a command to see its output.",
		);
		await expect(header(canvasElement)).toBeNull();
	},
};

/** Three commands, then a fourth when the button is pressed (a new command arriving). */
function Arriving(args: CommandsViewProps) {
	const [commands, setCommands] = useState(COMMANDS.slice(0, 3));
	return (
		<div className="flex h-96 flex-col gap-2">
			<Button onPress={() => setCommands(COMMANDS)} className="self-start">
				Run the app
			</Button>
			<div className="flex min-h-0 flex-1 flex-col rounded-control border border-border-default bg-surface-raised">
				<Stateful {...args} commands={commands} className="min-h-0 flex-1" />
			</div>
		</div>
	);
}

/** A new command arrives while one is selected: it joins the end of the list; the selection stays. */
export const NewCommandKeepsSelection: Story = {
	args: { selectedId: "pytest-failed" },
	render: (args) => <Arriving {...args} />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Run the app" }),
		);
		const options = within(list(view(canvasElement))).getAllByRole("option");
		await expect(options).toHaveLength(4);
		await expect(options[2]).toHaveAttribute("aria-selected", "true");
		await expect(options[3]).toHaveAttribute("aria-selected", "false");
		await expect(header(canvasElement)).toHaveTextContent("Exit 1");
		await expect(onSelectionChange).not.toHaveBeenCalled();
	},
};

/** No commands yet: what the place is for. */
export const Empty: Story = {
	args: { commands: [], selectedId: null },
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		await expect(
			within(el).getByRole("heading", { name: "No commands yet" }),
		).toBeVisible();
		await expect(el).toHaveTextContent(
			"Every command OAK Studio runs on this computer shows here",
		);
	},
};

const onRemoveFilter = fn();

/** Filtered to a job ("Show commands"): the job as a removable chip above its commands. */
export const JobFilter: Story = {
	args: {
		commands: [
			{
				id: "python",
				executable: "python3.12",
				args: ["--version"],
				state: "ended",
				exitCode: 0,
				durationMs: 41,
				cwd: "~",
			},
			{
				id: "gcloud",
				executable: "gcloud",
				args: ["--version"],
				state: "running",
				durationMs: 2_300,
				cwd: "~",
			},
		],
		selectedId: "gcloud",
		lines: [],
		jobFilter: { job: "Checking this computer", onRemove: onRemoveFilter },
	},
	beforeEach: () => {
		onRemoveFilter.mockClear();
	},
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		const filters = within(el).getByRole("grid", { name: "Filters" });
		await expect(filters).toHaveTextContent("Job: Checking this computer");
		await expect(header(el)).toHaveTextContent("gcloud --version");
		await expect(el).toHaveTextContent("No output yet");
		await userEvent.click(
			within(filters).getByRole("button", { name: /^Remove filter/ }),
		);
		await expect(onRemoveFilter).toHaveBeenCalledOnce();
	},
};

/** Filtered to a job that has run nothing yet: how to see every command. */
export const JobFilterEmpty: Story = {
	args: {
		commands: [],
		selectedId: null,
		jobFilter: { job: "Opening support-triage", onRemove: onRemoveFilter },
	},
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		await expect(
			within(el).getByRole("heading", { name: "No commands for this job yet" }),
		).toBeVisible();
		await expect(el).toHaveTextContent(
			"Remove the filter to see every command.",
		);
	},
};

/**
 * The keyboard: the list is one Tab stop (on the selected command); the arrows move and select, so the detail
 * follows; Tab moves on to the detail; Escape does not clear the selection. The filter chip: Delete removes it.
 */
export const Keyboard: Story = {
	args: {
		selectedId: "sync",
		jobFilter: { job: "Apply", onRemove: onRemoveFilter },
	},
	play: async ({ canvasElement }) => {
		const el = view(canvasElement);
		const chip = within(el).getByRole("row", { name: "Job: Apply" });
		await tabTo(chip);
		await expectFocusRing(chip);
		await userEvent.keyboard("{Delete}");
		await expect(onRemoveFilter).toHaveBeenCalledOnce();
		// Tab past the chip's remove button into the list: focus lands on the selected command.
		const options = within(list(el)).getAllByRole("option");
		await tabTo(options[0] as HTMLElement);
		await expectInsetFocusRing(options[0] as HTMLElement);
		await userEvent.keyboard("{ArrowDown}");
		await expect(options[1]).toHaveFocus();
		await expect(options[1]).toHaveAttribute("aria-selected", "true");
		await expect(header(el)).toHaveTextContent("Stopped");
		await userEvent.keyboard("{End}");
		await expect(options[3]).toHaveFocus();
		await expect(header(el)).toHaveTextContent("Running");
		await userEvent.keyboard("{Escape}");
		await expect(options[3]).toHaveAttribute("aria-selected", "true");
		// One Tab leaves the list for the detail: the first control there is "Stop".
		await userEvent.tab();
		await expect(
			within(header(el)).getByRole("button", { name: "Stop" }),
		).toHaveFocus();
	},
};

/** On Welcome: the same view in the extra-large dialog (1080 px), filtered to the detection job. */
function InDialogStory(args: CommandsViewProps) {
	return (
		<Modal
			title="Commands"
			size="xl"
			defaultOpen
			trigger={<Button>Show commands</Button>}
		>
			<div className="flex h-96 flex-col rounded-control border border-border-default bg-surface-raised">
				<Stateful {...args} className="min-h-0 flex-1" />
			</div>
		</Modal>
	);
}

const inDialogArgs = {
	jobFilter: { job: "Checking this computer", onRemove: fn() },
	selectedId: "run",
};

async function expectDialogHolds(width: number) {
	const dialog = await within(document.body).findByRole("dialog", {
		name: "Commands",
	});
	const surface = dialog.closest("[data-slot=modal]") as HTMLElement;
	await expect(surface).toHaveAttribute("data-size", "xl");
	// Measured once the entry animation (a slight zoom) has ended.
	await waitFor(() =>
		expect(surface.getBoundingClientRect().width).toBe(width),
	);
	// A long output line scrolls sideways inside the output by design (no wrap); nothing else passes the edge.
	await expectNoOverflow(view(dialog), "[data-slot=stream-rows]");
}

/** At 1440 px the dialog is its full 1080 px. */
export const InDialog: Story = {
	...atViewport("studio1440"),
	args: inDialogArgs,
	render: (args) => <InDialogStory {...args} />,
	play: async () => {
		await expectDialogHolds(1080);
	},
};

/** At 1000 px (the window's minimum) the dialog is the window less the scrim's 24 px margin each side. */
export const InDialogAt1000: Story = {
	...atViewport("studio1000"),
	args: inDialogArgs,
	render: (args) => <InDialogStory {...args} />,
	play: async () => {
		await expectDialogHolds(1000 - 48);
	},
};
