// Storybook stories for the connected Commands view (the commands feature; P2 design gate row (b)), on the mock with
// no project open: empty, and the toolchain check's commands filtered to its job with one selected. The view's own
// states (running, stopped, long output, the keyboard) are the design system's commands-view stories; Welcome's
// Commands dialog is in app/Welcome.stories.tsx. Type-free CSF, as the renderer does not depend on Storybook.
import { FakeClock } from "../../../shared/bridge/mockTransport";
import { setJobFilter } from "../../../shared/commands-log/commandStore";
import { MockApp } from "../../../test/MockApp";
import { STORY_START, type StoryPlay, waitUntil } from "../../../test/stories";
import { CommandsPanel } from "./CommandsPanel";

type Loaded = { loaded: { clock: FakeClock } };

function story(
	run?: (request: (name: "toolchain.detect") => Promise<unknown>) => void,
) {
	return {
		loaders: [async () => ({ clock: new FakeClock(STORY_START) })],
		render: (_args: unknown, { loaded }: Loaded) => (
			<MockApp
				options={{ project: null, clock: loaded.clock }}
				onReady={(backend) =>
					run?.((name) => backend.transport.request(name, {}))
				}
			>
				<div className="h-96">
					<CommandsPanel />
				</div>
			</MockApp>
		),
	};
}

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

/** The toolchain check's commands, under its job filter, with uv's selected. */
export const FilteredToAJob = {
	...story((request) => {
		void request("toolchain.detect").then((answer) =>
			setJobFilter((answer as { jobId: string }).jobId),
		);
	}),
	play: async ({ canvas, userEvent }: StoryPlay) => {
		await canvas.findByText("Job: Check the toolchain");
		await waitUntil(() =>
			[...document.querySelectorAll("[role=option]")].some((el) =>
				el.textContent?.includes("uv --version"),
			),
		);
		const uv = [
			...document.querySelectorAll<HTMLElement>("[role=option]"),
		].find((el) => el.textContent?.includes("uv --version")) as HTMLElement;
		await userEvent.click(uv);
		await waitUntil(() => uv.getAttribute("aria-selected") === "true");
	},
};
