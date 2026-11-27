// Storybook story for the streaming list pattern over one stream (its states are the design system's
// StreamingListView stories): a finished stream of a few lines, written to the mock's StreamHub (MockApp) before
// the list subscribes, so it arrives as the backlog, as a reloaded window sees it.
import type { StreamId } from "@ak-studio/contract";
import { MockApp } from "../../test/MockApp";
import { STORY_START, type StoryPlay } from "../../test/stories";
import { FakeClock, type MockBackend } from "../bridge/mockTransport";
import { StreamingList } from "./StreamingList";

/** Writes a finished stream to the mock's hub; answers its id. */
function writeStream(backend: MockBackend): StreamId {
	const id = backend.streams.create();
	backend.streams.write(id, "info", "$ uv run oak --version");
	backend.streams.write(id, "stdout", "oak 0.12.0");
	backend.streams.write(id, "stderr", "warning: a newer version is available");
	backend.streams.end(id);
	return id;
}

/** The list over the stream in `written`, read when it renders (MockApp calls onReady before its children render). */
function WrittenList({ written }: { written: { id?: StreamId } }) {
	return <StreamingList streamId={written.id} label="Output" />;
}

export default {
	title: "Connected patterns/StreamingList",
	component: StreamingList,
};

/** A finished stream: each line with its channel, and Copy and Clear. */
export const Finished = {
	render: () => {
		const written: { id?: StreamId } = {};
		return (
			<MockApp
				options={{ clock: new FakeClock(STORY_START) }}
				onReady={(backend) => {
					written.id = writeStream(backend);
				}}
			>
				<WrittenList written={written} />
			</MockApp>
		);
	},
	play: async ({ canvas }: StoryPlay) => {
		await canvas.findByText("oak 0.12.0");
	},
};
