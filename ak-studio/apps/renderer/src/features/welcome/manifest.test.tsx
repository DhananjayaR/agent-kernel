// The Welcome feature's manifest: its id, its bare route (outside the shell, shown with no project open; P2 ruling
// 20), the job kinds it owns (the toolchain check and opening a folder), and the screen that route mounts. The
// screen's behaviour is WelcomeScreen.test.tsx's.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MockApp } from "../../test/MockApp";
import { welcomeFeature } from "./manifest";
import { welcomeStrings } from "./strings";

describe("welcomeFeature", () => {
	it("mounts its screen on a bare route at /welcome, and owns the toolchain check and opening a folder", () => {
		expect(welcomeFeature.id).toBe("welcome");
		expect(welcomeFeature.title).toBe(welcomeStrings.title);
		expect(welcomeFeature.routes).toEqual([
			expect.objectContaining({ path: "/welcome", layout: "bare" }),
		]);
		expect(welcomeFeature.jobs).toEqual(["toolchain.detect", "project.open"]);
		expect(welcomeFeature.tab).toBeUndefined();
	});

	it("the route's screen leads with Open a project and Open folder", async () => {
		const Screen = welcomeFeature.routes?.[0]?.component;
		if (!Screen) throw new Error("no route");
		render(
			<MockApp options={{ project: null }}>
				<Screen />
			</MockApp>,
		);
		expect(
			(
				await screen.findByRole("heading", {
					level: 2,
					name: welcomeStrings.heading,
				})
			).textContent,
		).toBe(welcomeStrings.heading);
		expect(
			screen.getByRole("button", { name: welcomeStrings.openFolder }),
		).toBeTruthy();
	});
});
