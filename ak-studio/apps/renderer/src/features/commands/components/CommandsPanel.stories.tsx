// Storybook stories for the connected Commands view (the commands feature; P2 design gate row (b); P2-plan Task 14),
// on the mock: commands the mock's runner really runs, recorded, streamed and stopped through `commands.*`. One story
// per state the gate and the rulings list: the list in run order; a selection kept while a new command arrives; Stop
// (the row reads "Stopped"); a refused Stop (inline in the header); Copy and Clear; the job filter chip; a masked
// variable; the earlier-lines note as the first line; output no longer kept; empty; the panel at its 120 px minimum;
// and the panel at 1440, 1100 and 1000 px. The view's own states (the keyboard, the caution at 120 px, the dialog)
// are the design system's commands-view stories; Welcome's Commands dialog is in app/Welcome.stories.tsx. Type-free
// CSF, as the renderer does not depend on Storybook.
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import {
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import { setJobFilter } from "../../../shared/commands-log/commandStore";
import { MockApp } from "../../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../../test/stories";
import { CommandsPanel } from "./CommandsPanel";

type Loaded = { loaded: { clock: FakeClock } };

const CWD = "/projects/support-triage";

const VIEWPORTS = {
	studio1440: {
		name: "1440 px",
		styles: { width: "1440px", height: "900px" },
		type: "desktop",
	},
	studio1100: {
		name: "1100 px",
		styles: { width: "1100px", height: "720px" },
		type: "desktop",
	},
	studio1000: {
		name: "1000 px (the window's minimum)",
		styles: { width: "1000px", height: "600px" },
		type: "desktop",
	},
} as const;

function atViewport(viewport: keyof typeof VIEWPORTS) {
	return {
		parameters: { fullBleed: true, viewport: { options: VIEWPORTS } },
		globals: { viewport: { value: viewport, isRotated: false } },
	};
}

/** What each of the stories' programs does: a sync, a failing test run, an app that keeps running. */
type Script = {
	output?: ["stdout" | "stderr", string][];
	exitCode?: number | null;
	hang?: boolean;
};

function script(request: {
	executable: string;
	args: readonly string[];
}): Script {
	const line = [request.executable, ...request.args].join(" ");
	if (line === "uv sync")
		return {
			output: [
				["stdout", "Resolved 84 packages in 12ms\n"],
				["stdout", "Installed 84 packages in 1.92s\n"],
			],
			exitCode: 0,
		};
	if (line === "uv run pytest -q")
		return {
			output: [
				["stdout", "..F....................F.................\n"],
				["stderr", "FAILED tests/test_triage.py::test_escalates_refunds\n"],
				["stdout", "2 failed, 40 passed in 8.12s\n"],
			],
			exitCode: 1,
		};
	if (request.executable === "uv" && request.args[0] === "run")
		return {
			output: [
				["stdout", "INFO:     Started server process [48211]\n"],
				["stdout", "INFO:     Application startup complete.\n"],
			],
			hang: true,
		};
	return { output: [["stdout", `${line}\n`]], exitCode: 0 };
}

type Seed = (
	backend: MockBackend,
	clock: FakeClock,
	start: (
		executable: string,
		args?: string[],
		env?: Record<string, string>,
	) => Promise<void>,
) => Promise<void> | void;

/**
 * The panel on the mock with no project open. `seed` runs commands through the mock's runner (each a second after
 * the last, on the story's clock, so they are in run order); `options` scripts the mock further.
 */
function story(
	seed?: Seed,
	options: MockTransportOptions = {},
	frame = "h-96",
) {
	return {
		loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
		render: (_args: unknown, { loaded }: Loaded) => (
			<MockApp
				options={{
					project: null,
					clock: loaded.clock,
					launcherScript: script,
					...options,
				}}
				onReady={(backend) => {
					if (!seed) return;
					const start = async (
						executable: string,
						args: string[] = [],
						env?: Record<string, string>,
					) => {
						await loaded.clock.advance(1000);
						void backend.commands.run({
							executable,
							args,
							cwd: CWD,
							...(env ? { env } : {}),
						});
						await loaded.clock.advance(10);
					};
					void seed(backend, loaded.clock, start);
				}}
			>
				<div className={frame}>
					<CommandsPanel />
				</div>
			</MockApp>
		),
	};
}

const APP = ["uv", ["run", "python", "app.py"]] as const;
const KEY = { OPENAI_API_KEY: "sk-live-5f2a9c0d7e" };

/** Syncs, a failed test run, then the app running with a secret in its environment. */
const threeCommands: Seed = async (_backend, _clock, start) => {
	await start("uv", ["sync"]);
	await start("uv", ["run", "pytest", "-q"]);
	await start(APP[0], [...APP[1]], KEY);
};

const options = () => [
	...document.querySelectorAll<HTMLElement>("[role=option]"),
];
const option = (text: string) =>
	options().find((el) => el.textContent?.includes(text));
const header = () =>
	document.querySelector<HTMLElement>(
		"[data-slot=commands-detail] [data-slot=stream-header]",
	);
const rows = () =>
	document.querySelector<HTMLElement>(
		"[data-slot=commands-detail] [data-slot=stream-rows]",
	);

async function choose(
	{ userEvent }: Pick<StoryPlay, "userEvent">,
	text: string,
): Promise<HTMLElement> {
	await waitUntil(() => option(text) !== undefined);
	const el = option(text) as HTMLElement;
	await userEvent.click(el);
	await waitUntil(() => el.getAttribute("aria-selected") === "true");
	return el;
}

const check = (ok: boolean, what: string) => {
	if (!ok) throw new Error(what);
};

export default {
	title: "Connected patterns/Commands panel",
	component: CommandsPanel,
};

/** No command has run yet: what the place is for. */
export const Empty = {
	...story(),
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("No commands yet");
	},
};

/** The commands in run order, oldest first, none selected until the person chooses. */
export const InRunOrder = {
	...story(threeCommands),
	play: async ({ canvas }: StoryPlay) => {
		await waitUntil(() => options().length === 3);
		const order = options().map(
			(el) => /uv sync|pytest|app\.py/.exec(el.textContent ?? "")?.[0],
		);
		check(
			order.join() === "uv sync,pytest,app.py",
			`the list is not in run order: ${order.join()}`,
		);
		await canvas.findByText("Select a command to see its output.");
	},
};

/** A command's output, with its exit status: the failed test run, selected. */
export const SelectedOutput = {
	...story(threeCommands),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "pytest");
		await waitUntil(() => header()?.textContent?.includes("Exit 1") === true);
		await waitUntil(
			() => rows()?.textContent?.includes("2 failed, 40 passed") === true,
		);
	},
};

/** A new command arrives while one is selected: it joins the end of the list; the person's selection stays. */
export const SelectionKeptWhileCommandsArrive = {
	...story(async (_backend, _clock, start) => {
		await start("uv", ["sync"]);
		await start("uv", ["run", "pytest", "-q"]);
		// Held until the story's play starts the next one.
		(window as { __startNext?: () => Promise<void> }).__startNext = () =>
			start("uv", ["run", "python", "app.py"]);
	}),
	play: async ({ userEvent }: StoryPlay) => {
		await waitUntil(() => options().length === 2);
		const chosen = await choose({ userEvent }, "uv sync");
		await (window as { __startNext?: () => Promise<void> }).__startNext?.();
		await waitUntil(() => options().length === 3);
		check(
			chosen.getAttribute("aria-selected") === "true",
			"the new command took the selection",
		);
		check(
			option("app.py")?.getAttribute("aria-selected") === "false",
			"the new command is selected",
		);
	},
};

/** "Stop" on a running command stops it (its job when it has one): the row and the header read "Stopped". */
export const StopRunning = {
	...story(threeCommands),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await choose({ userEvent }, "app.py");
		const stop = await canvas.findByRole("button", { name: "Stop" });
		await userEvent.click(stop);
		await waitUntil(
			() => option("app.py")?.textContent?.includes("Stopped") === true,
		);
		await waitUntil(() => header()?.textContent?.includes("Stopped") === true);
		check(
			![...document.querySelectorAll("button")].some(
				(b) => b.textContent === "Stop",
			),
			"Stop is still offered for a stopped command",
		);
	},
};

/**
 * A "Stop" the job refuses (it is finishing: `job.notCancellable`) reads in the header beside "Stop", inline: not a
 * toast, and the command is still running.
 */
export const StopRefused = {
	...story(threeCommands, {
		handlers: {
			"commands.stop": () => {
				throw new StudioFailure({
					code: ERROR_CODES.jobNotCancellable,
					message:
						"This job is finishing and can no longer be cancelled. Wait a moment for it to end.",
				});
			},
		},
	}),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await choose({ userEvent }, "app.py");
		await userEvent.click(await canvas.findByRole("button", { name: "Stop" }));
		await waitUntil(
			() =>
				header()
					?.querySelector("[role=alert]")
					?.textContent?.includes("This job is finishing") === true,
		);
		check(
			option("app.py")?.textContent?.includes("Running") === true,
			"the refused command no longer reads Running",
		);
	},
};

/** Copy writes the output to the clipboard; Clear empties this view while the command stays in the list. */
export const CopyAndClear = {
	...story(threeCommands),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await choose({ userEvent }, "uv sync");
		await waitUntil(
			() => rows()?.textContent?.includes("Installed 84 packages") === true,
		);
		const copy = await canvas.findByRole("button", { name: "Copy output" });
		await userEvent.click(copy);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Clear output" }),
		);
		await waitUntil(
			() => rows()?.textContent?.includes("No output yet") === true,
		);
		check(option("uv sync") !== undefined, "Clear removed the command");
	},
};

/** Filtered to a job: the chip names the job by its title and can be removed. */
export const FilteredToAJob = {
	...story(undefined, {}, "h-96"),
	loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
	render: (_args: unknown, { loaded }: Loaded) => (
		<MockApp
			options={{ project: null, clock: loaded.clock }}
			onReady={(backend) => {
				void backend.transport
					.request("toolchain.detect", {})
					.then((answer) => setJobFilter((answer as { jobId: string }).jobId));
			}}
		>
			<div className="h-96">
				<CommandsPanel />
			</div>
		</MockApp>
	),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await canvas.findByText("Job: Check the toolchain");
		await waitUntil(() => option("uv --version") !== undefined);
		await choose({ userEvent }, "uv --version");
	},
};

/** The filter chip's remove button lifts the filter: every command is listed again. */
export const RemovingTheFilter = {
	...story(undefined, {}, "h-96"),
	loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
	render: (_args: unknown, { loaded }: Loaded) => (
		<MockApp
			options={{ project: null, clock: loaded.clock }}
			onReady={(backend) => {
				void backend.transport
					.request("toolchain.detect", {})
					.then((answer) => setJobFilter((answer as { jobId: string }).jobId));
			}}
		>
			<div className="h-96">
				<CommandsPanel />
			</div>
		</MockApp>
	),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await canvas.findByText("Job: Check the toolchain");
		await waitUntil(() => option("uv --version") !== undefined);
		await choose({ userEvent }, "uv --version");
		const remove = [
			...document.querySelectorAll<HTMLElement>(
				"[data-slot=commands-filters] button",
			),
		].find((b) => b.getAttribute("aria-label")?.startsWith("Remove filter"));
		check(remove !== undefined, "the filter chip has no remove button");
		await userEvent.click(remove as HTMLElement);
		await waitUntil(
			() =>
				![...document.querySelectorAll("[data-slot=commands-filters]")].length,
		);
	},
};

/** A secret in the command's environment reads `NAME=[hidden]` in the row and the header; its value is nowhere. */
export const MaskedVariable = {
	...story(threeCommands),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "app.py");
		await waitUntil(
			() =>
				header()
					?.querySelector("code")
					?.textContent?.startsWith("OPENAI_API_KEY=[hidden] uv run python") ===
				true,
		);
		check(
			option("app.py")?.textContent?.includes("OPENAI_API_KEY=[hidden]") ===
				true,
			"the row does not read OPENAI_API_KEY=[hidden]",
		);
		check(
			!document.body.innerHTML.includes(KEY.OPENAI_API_KEY),
			"the secret's value is on the page",
		);
	},
};

const BURST = `${Array.from(
	{ length: 12_500 },
	(_, i) =>
		`[${String(i).padStart(5, "0")}] terraform: Still creating... (${i}s elapsed)`,
).join("\n")}\n`;

/**
 * 12,500 lines of output: the last 10,000 are kept, and the first line says 2,500 earlier lines were not (the list
 * follows the end, so the play scrolls to the top).
 */
export const DroppedLinesFirstLine = {
	...story(
		async (_backend, _clock, start) => {
			await start("terraform", ["apply"]);
		},
		{ launcherScript: () => ({ output: [["stdout", BURST]], exitCode: 0 }) },
	),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "terraform apply");
		await waitUntil(() => rows()?.textContent?.includes("[12499]") === true);
		check(
			header()?.textContent?.includes("earlier lines") === false,
			"the note is in the header",
		);
		(rows() as HTMLElement).scrollTop = 0;
		await waitUntil(() => {
			const first = rows()?.querySelector("[data-slot=stream-row]");
			return (
				first?.hasAttribute("data-note") === true &&
				first.textContent === "2,500 earlier lines not kept"
			);
		});
	},
};

/** The record outlived its output (the main process kept only the newest outputs): said so, not an error. */
export const OutputNoLongerKept = {
	...story(async (backend, _clock, start) => {
		await start("uv", ["sync"]);
		for (const record of backend.commands.list())
			if (record.streamId) backend.streams.release(record.streamId);
	}),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "uv sync");
		await waitUntil(
			() => rows()?.textContent?.includes("Output no longer kept") === true,
		);
		check(
			document.querySelector("[role=alert]") === null,
			"an error is shown for output no longer kept",
		);
	},
};

/** The bottom panel at its 120 px minimum (the view gets 72 px): a running command, its header on one row. */
export const AtPanelMinimum = {
	...story(threeCommands, {}, "h-18 border-t border-border-default"),
	...atViewport("studio1000"),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "app.py");
		await waitUntil(
			() => rows()?.textContent?.includes("startup complete") === true,
		);
		const head = header() as HTMLElement;
		check(
			head.getBoundingClientRect().height <= 41,
			`the header takes ${head.getBoundingClientRect().height} px`,
		);
		const box = (rows() as HTMLElement).getBoundingClientRect();
		const whole = [
			...(rows() as HTMLElement).querySelectorAll<HTMLElement>(
				"[data-slot=stream-row]",
			),
		].filter((row) => {
			const r = row.getBoundingClientRect();
			return r.top >= box.top && r.bottom <= box.bottom;
		});
		check(whole.length >= 1, "no output line shows at the panel's minimum");
	},
};

const atWidth = (viewport: keyof typeof VIEWPORTS) => ({
	...story(threeCommands, {}, "flex h-72 flex-col justify-end"),
	...atViewport(viewport),
	play: async ({ userEvent }: StoryPlay) => {
		await choose({ userEvent }, "app.py");
		await waitUntil(
			() => rows()?.textContent?.includes("startup complete") === true,
		);
		const view = document.querySelector("[data-slot=commands-view]");
		check(
			(view as HTMLElement).scrollWidth <= (view as HTMLElement).clientWidth,
			"the view overflows sideways",
		);
		check(
			document.documentElement.scrollWidth <= window.innerWidth,
			"the page scrolls sideways",
		);
	},
});

/** The panel at 1440 px, a running command with a masked variable selected. */
export const At1440 = atWidth("studio1440");
/** The panel at 1100 px. */
export const At1100 = atWidth("studio1100");
/** The panel at 1000 px, the window's minimum: the header wraps onto a second row. */
export const At1000 = atWidth("studio1000");
