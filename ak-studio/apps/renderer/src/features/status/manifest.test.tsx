// The Status feature's manifest: no route or tab of its own; it fills the shell's status bar and banner slots, and
// owns `kernel.resolve`.
import { describe, expect, it } from "vitest";
import { BelowFloorBanner } from "./components/BelowFloorBanner";
import { StatusBarSlot } from "./components/StatusBarSlot";
import { statusFeature } from "./manifest";

describe("statusFeature", () => {
	it("fills the status bar and banner slots, with no route or tab, and owns kernel.resolve", () => {
		expect(statusFeature.id).toBe("status");
		expect(statusFeature.routes ?? []).toEqual([]);
		expect(statusFeature.tab).toBeUndefined();
		expect(statusFeature.slots).toEqual({
			statusBar: StatusBarSlot,
			shellBanner: BelowFloorBanner,
		});
		expect(statusFeature.jobs).toEqual(["kernel.resolve"]);
	});
});
