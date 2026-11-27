// What the renderer's pattern stories share: the time every story's FakeClock starts at, the part of Storybook's
// play context they use (typed here, as the renderer does not depend on Storybook), and a wait for what a story
// shows outside its canvas (a modal, in a portal on the page's body).

/** 27 November 2026, 09:00 UTC: every story's clock starts here, so the screenshots are stable. */
export const STORY_START = Date.UTC(2026, 10, 27, 9, 0, 0);

/** What a play function uses from Storybook's context. */
export interface StoryPlay {
	canvas: {
		findByRole(role: string, options: { name: string }): Promise<HTMLElement>;
		findByText(text: string): Promise<HTMLElement>;
	};
	userEvent: {
		click(element: HTMLElement): Promise<void>;
	};
}

/** Polls `ready` each frame until it holds; throws after 300 frames. */
export async function waitUntil(ready: () => boolean): Promise<void> {
	for (let i = 0; i < 300 && !ready(); i++)
		await new Promise((resolve) => requestAnimationFrame(resolve));
	if (!ready()) throw new Error("not ready after 300 frames");
}
