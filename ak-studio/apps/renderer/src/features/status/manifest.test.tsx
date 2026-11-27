// The Status feature's manifest: its id and route, and the screen that route mounts, titled from the feature's
// strings.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { statusFeature } from "./manifest";
import { statusStrings } from "./strings";

describe("statusFeature", () => {
	it("mounts its screen at /status, titled with the feature's name", () => {
		expect(statusFeature.id).toBe("status");
		const route = statusFeature.routes?.find((r) => r.path === "/status");
		if (!route) throw new Error("no route at /status");
		const Screen = route.component;
		render(<Screen />);
		expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
			statusStrings.title,
		);
	});
});
