// The Status feature's screen, mounted at /status (manifest.ts). It shows the feature's title; what it shows next
// comes from the feature's hooks (api/) and components (components/), each state with a story.
import { statusStrings } from "../strings";

export function StatusScreen() {
	return (
		<section className="flex h-full flex-col gap-4 p-8">
			<h2 className="font-heading text-ui-xl font-bold text-text">
				{statusStrings.title}
			</h2>
		</section>
	);
}
