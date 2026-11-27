// The Welcome feature's manifest: its id and route, and the screen that route mounts, titled from the feature's
// strings.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { welcomeFeature } from "./manifest";
import { welcomeStrings } from "./strings";

describe("welcomeFeature", () => {
	it("mounts its screen at /welcome, titled with the feature's name", () => {
		expect(welcomeFeature.id).toBe("welcome");
		const route = welcomeFeature.routes?.find((r) => r.path === "/welcome");
		if (!route) throw new Error("no route at /welcome");
		const Screen = route.component;
		render(<Screen />);
		expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
			welcomeStrings.title,
		);
	});
});
