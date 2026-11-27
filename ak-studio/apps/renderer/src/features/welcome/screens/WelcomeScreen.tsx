// The Welcome feature's screen, mounted at /welcome (manifest.ts). It shows the feature's title; what it shows next
// comes from the feature's hooks (api/) and components (components/), each state with a story.
import { welcomeStrings } from "../strings";

export function WelcomeScreen() {
	return (
		<section className="flex h-full flex-col gap-4 p-8">
			<h2 className="font-heading text-ui-xl font-bold text-text">
				{welcomeStrings.title}
			</h2>
		</section>
	);
}
