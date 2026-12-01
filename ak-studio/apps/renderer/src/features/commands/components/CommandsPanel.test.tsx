// The connected Commands view on the mock: empty before any command; the list in run order with the person's
// selection kept as commands arrive; the detection job's commands under its job filter (named by its title,
// removable); a masked variable reading `NAME=[hidden]` with its value nowhere on the page; "Stop" on a running
// command stops its job (`commands.stop`), so it reads "Stopped", and a refused stop reads inline in the header,
// never as a toast; Copy and Clear; the 10,000-line bound with the earlier lines counted; "Output no longer kept";
// and the live region. The output's rows are not looked for here (StreamingList is virtualised; happy-dom has no
// layout): the stream store and the clipboard stand in, and the stories show the rows.
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultMockLauncherScript } from "../../../shared/bridge/mockToolchain";
import {
	FakeClock,
	type MockBackend,
	type MockTransportOptions,
} from "../../../shared/bridge/mockTransport";
import {
	setJobFilter,
	useCommandStore,
} from "../../../shared/commands-log/commandStore";
import { errorPresentation } from "../../../shared/errors/presentation";
import { bindFailureNotice } from "../../../shared/patterns/failureNotice";
import { useStreamStore } from "../../../shared/streams/streamStore";
import { MockApp } from "../../../test/MockApp";
import { CommandsPanel } from "./CommandsPanel";

let backend: MockBackend | undefined;

beforeEach(() => {
	useStreamStore.setState({ streams: {} });
});
afterEach(() => {
	backend = undefined;
});

function renderPanel(options: MockTransportOptions = {}) {
	return render(
		<MockApp
			options={{ project: null, clock: new FakeClock(), ...options }}
			onReady={(made) => {
				backend = made;
			}}
		>
			<CommandsPanel />
		</MockApp>,
	);
}

async function detect(): Promise<string> {
	const answer = (await backend?.transport.request("toolchain.detect", {})) as {
		jobId: string;
	};
	return answer.jobId;
}

describe("CommandsPanel", () => {
	it("says what the place is for before any command ran", async () => {
		renderPanel();
		expect(await screen.findByText("No commands yet")).toBeTruthy();
	});

	it("lists the detection job's commands under its job filter, and the filter can be removed", async () => {
		renderPanel();
		await screen.findByText("No commands yet");
		const jobId = await detect();
		await waitFor(() =>
			expect(
				Object.values(useCommandStore.getState().records).length,
			).toBeGreaterThan(8),
		);
		act(() => setJobFilter(jobId));
		const list = await screen.findByRole("listbox", { name: "Commands" });
		expect(within(list).getByText(/uv --version/)).toBeTruthy();
		expect(screen.getByText("Job: Check the toolchain")).toBeTruthy();
		await userEvent.click(
			screen.getByRole("button", { name: /Remove filter/ }),
		);
		expect(useCommandStore.getState().jobFilter).toBeUndefined();
		await waitFor(() =>
			expect(screen.queryByText("Job: Check the toolchain")).toBeNull(),
		);
	});

	it("reads a command whose program was not found as Not found, never as ended by a signal", async () => {
		renderPanel();
		await screen.findByText("No commands yet");
		await detect();
		const list = await screen.findByRole("listbox", { name: "Commands" });
		// The mock finds no python3.13 (the search goes on to python3.12).
		const row = await within(list).findByRole("option", {
			name: /python3\.13 --version/,
		});
		await waitFor(() => expect(row.textContent).toContain("Not found"));
		expect(within(list).queryByText("Ended by a signal")).toBeNull();
	});

	it("Stop on a running command stops its job, and the command reads Stopped", async () => {
		renderPanel({
			launcherScript: (request) =>
				request.executable === "uv"
					? { hang: true }
					: defaultMockLauncherScript(request),
		});
		await screen.findByText("No commands yet");
		await detect();
		const option = await screen.findByRole("option", { name: /uv --version/ });
		await userEvent.click(option);
		await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
		await waitFor(() =>
			expect(
				backend?.jobs.list().find((job) => job.kind === "toolchain.detect")
					?.state,
			).toBe("cancelled"),
		);
		await waitFor(() =>
			expect(
				screen.getByRole("option", { name: /uv --version/ }).textContent,
			).toMatch(/Stopped/),
		);
	});

	const CWD = "/projects/support-triage";

	/** Runs a command on the mock's runner after moving time on, so each starts later than the last. */
	async function start(
		clock: FakeClock,
		executable: string,
		args: string[] = [],
		env?: Record<string, string>,
	) {
		await clock.advance(1000);
		const done = backend?.commands.run({
			executable,
			args,
			cwd: CWD,
			...(env ? { env } : {}),
		});
		await clock.advance(10);
		return done;
	}

	it("lists commands in run order and keeps the person's selection as new ones arrive", async () => {
		const clock = new FakeClock();
		renderPanel({ clock });
		await screen.findByText("No commands yet");
		await start(clock, "first");
		await start(clock, "second");
		await start(clock, "third");
		await waitFor(() =>
			expect(
				screen.getAllByRole("option").map((o) => o.textContent),
			).toHaveLength(3),
		);
		const names = () =>
			screen
				.getAllByRole("option")
				.map((o) => /first|second|third|fourth/.exec(o.textContent ?? "")?.[0]);
		expect(names()).toEqual(["first", "second", "third"]);
		// Nothing is selected until the person chooses.
		expect(
			screen.getByText("Select a command to see its output."),
		).toBeTruthy();
		await userEvent.click(screen.getByRole("option", { name: /second/ }));
		await start(clock, "fourth");
		await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(4));
		expect(names()).toEqual(["first", "second", "third", "fourth"]);
		expect(
			screen
				.getByRole("option", { name: /second/ })
				.getAttribute("aria-selected"),
		).toBe("true");
		expect(
			screen
				.getByRole("option", { name: /fourth/ })
				.getAttribute("aria-selected"),
		).toBe("false");
	});

	it("shows a secret variable as NAME=[hidden], with its value nowhere on the page", async () => {
		const clock = new FakeClock();
		renderPanel({ clock });
		await screen.findByText("No commands yet");
		await start(clock, "uv", ["run", "python", "app.py"], {
			OPENAI_API_KEY: "sk-live-5f2a9c0d7e",
			LOG_LEVEL: "debug",
		});
		const option = await screen.findByRole("option", { name: /uv run/ });
		expect(option.textContent).toContain(
			"OPENAI_API_KEY=[hidden] LOG_LEVEL=debug uv run python app.py",
		);
		await userEvent.click(option);
		expect(document.body.textContent).not.toContain("sk-live-5f2a9c0d7e");
		expect(document.body.innerHTML).not.toContain("sk-live-5f2a9c0d7e");
	});

	it("names a filter whose job is no longer listed, never by its id", async () => {
		renderPanel();
		await screen.findByText("No commands yet");
		act(() => setJobFilter("job-gone-123"));
		expect(await screen.findByText("Job: earlier job")).toBeTruthy();
		expect(document.body.textContent).not.toContain("job-gone-123");
	});

	it("keeps the last 10,000 lines of the selected command's output and counts the earlier ones", async () => {
		const lines = Array.from({ length: 12_500 }, (_, i) => `line ${i}`).join(
			"\n",
		);
		const clock = new FakeClock();
		renderPanel({
			clock,
			launcherScript: () => ({ output: [["stdout", `${lines}\n`]] }),
		});
		await screen.findByText("No commands yet");
		await start(clock, "burst");
		await userEvent.click(await screen.findByRole("option", { name: /burst/ }));
		const streamId = Object.values(useCommandStore.getState().records)[0]
			?.streamId as string;
		await waitFor(() => {
			const view = useStreamStore.getState().streams[streamId];
			expect(view?.lines).toHaveLength(10_000);
		});
		const view = useStreamStore.getState().streams[streamId];
		expect(view?.lines[0]?.text).toBe("line 2500");
		expect(view?.dropped).toBe(2_500);
	});

	it("copies the output, and Clear empties this view while the record stays", async () => {
		const writeText = vi.fn(async (_text: string) => {});
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		const clock = new FakeClock();
		renderPanel({
			clock,
			launcherScript: () => ({ output: [["stdout", "one\ntwo\nthree\n"]] }),
		});
		await screen.findByText("No commands yet");
		await start(clock, "talk");
		await userEvent.click(await screen.findByRole("option", { name: /talk/ }));
		const copy = await screen.findByRole("button", { name: "Copy output" });
		await waitFor(() =>
			expect((copy as HTMLButtonElement).disabled).toBe(false),
		);
		await userEvent.click(copy);
		expect(writeText).toHaveBeenCalledWith("one\ntwo\nthree");
		await userEvent.click(screen.getByRole("button", { name: "Clear output" }));
		await waitFor(() =>
			expect(
				(
					screen.getByRole("button", {
						name: "Copy output",
					}) as HTMLButtonElement
				).disabled,
			).toBe(true),
		);
		expect(screen.getByRole("option", { name: /talk/ })).toBeTruthy();
	});

	it("says the output is no longer kept when the record outlived its stream, not that it failed", async () => {
		const clock = new FakeClock();
		renderPanel({ clock });
		await screen.findByText("No commands yet");
		await start(clock, "old");
		const streamId = Object.values(useCommandStore.getState().records)[0]
			?.streamId as string;
		backend?.streams.release(streamId);
		await userEvent.click(await screen.findByRole("option", { name: /old/ }));
		expect(await screen.findByText("Output no longer kept")).toBeTruthy();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	describe("a refused Stop", () => {
		const refuse = () =>
			new StudioFailure({
				code: ERROR_CODES.jobNotCancellable,
				message:
					"This job is finishing and can no longer be cancelled. Wait a moment for it to end.",
			});

		it("reads inline in the header, raises no toast, and goes with the selection", async () => {
			const notice = vi.fn();
			const unbind = bindFailureNotice(notice);
			try {
				const clock = new FakeClock();
				renderPanel({
					clock,
					handlers: {
						"commands.stop": () => {
							throw refuse();
						},
					},
					launcherScript: () => ({ hang: true }),
				});
				await screen.findByText("No commands yet");
				void start(clock, "serve");
				void start(clock, "watch");
				await userEvent.click(
					await screen.findByRole("option", { name: /serve/ }),
				);
				await userEvent.click(
					await screen.findByRole("button", { name: "Stop" }),
				);
				const alert = await screen.findByRole("alert");
				expect(alert.textContent).toContain("This job is finishing");
				expect(notice).not.toHaveBeenCalled();
				// It is the header's, beside Stop; Stop stays, so the person can try again.
				expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();
				await userEvent.click(screen.getByRole("option", { name: /watch/ }));
				await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
			} finally {
				unbind();
			}
		});

		it("reads the error catalogue's title for any other failure, never the error's own message (final review M3)", async () => {
			const clock = new FakeClock();
			renderPanel({
				clock,
				handlers: {
					"commands.stop": () => {
						throw new StudioFailure({
							code: ERROR_CODES.internal,
							message: "ECONNRESET: socket hang up",
						});
					},
				},
				launcherScript: () => ({ hang: true }),
			});
			await screen.findByText("No commands yet");
			void start(clock, "serve");
			await userEvent.click(
				await screen.findByRole("option", { name: /serve/ }),
			);
			await userEvent.click(
				await screen.findByRole("button", { name: "Stop" }),
			);
			const alert = await screen.findByRole("alert");
			expect(alert.textContent).toContain(
				errorPresentation(ERROR_CODES.internal).title,
			);
			expect(alert.textContent).not.toContain("ECONNRESET");
		});
	});

	it("announces when the selected command changes state, and not when the selection moves", async () => {
		const clock = new FakeClock();
		renderPanel({ clock, launcherScript: () => ({ hang: true }) });
		await screen.findByText("No commands yet");
		void start(clock, "serve");
		await userEvent.click(await screen.findByRole("option", { name: /serve/ }));
		const status = () =>
			document.querySelector("[data-slot=commands-view] > [role=status]")
				?.textContent;
		expect(status()).toBe("");
		await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
		await waitFor(() => expect(status()).toBe("serve: Stopped"));
	});
});
