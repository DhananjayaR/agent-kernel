// The Status feature's manifest: how it joins the app (architecture.md, Features). It has no tab and no route (P2
// Task 15, as the Commands feature): it fills two of the shell's slots, `statusBar` with the open project's status
// bar (StatusBarSlot) and `shellBanner` with the below-floor warning (BelowFloorBanner), and it owns
// `kernel.resolve`, whose result those two show (a finished or failed resolve raises no toast: its owner has no
// tab, P2 Task 12's quiet-toast ruling). The only file app/ imports (app/features.ts).
import { defineFeature } from "../../shared/commands/feature";
import { BelowFloorBanner } from "./components/BelowFloorBanner";
import { StatusBarSlot } from "./components/StatusBarSlot";
import { statusStrings } from "./strings";

export const statusFeature = defineFeature({
	id: "status",
	jobs: ["kernel.resolve"],
	title: statusStrings.title,
	commands: [],
	capabilities: [],
	slots: { statusBar: StatusBarSlot, shellBanner: BelowFloorBanner },
});
