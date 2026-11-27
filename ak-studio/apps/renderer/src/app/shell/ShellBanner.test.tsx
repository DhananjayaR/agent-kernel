// The shellBanner slot in the app (P2 ruling 20, fix round 1): full width under the top bar, outside the tab panel,
// and the same element on every tab. The registry is the app's with a banner slot filled (a test-local feature
// would need the whole manifest list), so the shell is reached through the app's own router and tabs.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTransport } from "../../shared/bridge/client";
import { createMockTransport } from "../../shared/bridge/mockTransport";
import type { AppRegistry } from "../registry";

vi.mock("../registry", async (importOriginal) => {
	const original = await importOriginal<{ registry: AppRegistry }>();
	return {
		...original,
		registry: {
			...original.registry,
			slots: { shellBanner: () => <p>The banner slot</p> },
		},
	};
});

const { App } = await import("../App");

beforeEach(() => {
	vi.spyOn(navigator, "platform", "get").mockReturnValue("Linux x86_64");
	window.location.hash = "";
});
afterEach(() => {
	setTransport(undefined);
	vi.restoreAllMocks();
});

describe("the shellBanner slot", () => {
	it("shows full width under the top bar, outside the tab panel, the same on every tab", async () => {
		setTransport(createMockTransport({ project: "support-triage" }));
		const user = userEvent.setup();
		render(<App />);
		const banner = await screen.findByText("The banner slot");
		expect(banner.closest('[role="tabpanel"]')).toBeNull();
		expect(banner.closest('[data-slot="desktop-shell-banner"]')).toBeTruthy();
		const tablist = screen.getByRole("tablist", { name: "Project views" });
		await user.click(within(tablist).getByRole("tab", { name: "Deploy" }));
		await screen.findByRole("tabpanel", { name: "Deploy" });
		// The same element: not rebuilt with the tab.
		expect(screen.getByText("The banner slot")).toBe(banner);
	});
});
