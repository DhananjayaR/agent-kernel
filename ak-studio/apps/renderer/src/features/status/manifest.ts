// The Status feature's manifest: how it joins the app (architecture.md, Features). Its title (the command palette's
// prefix), the route its screen is mounted at, its app commands and the kernel capabilities it uses. The only file
// app/ imports (app/features.ts).
import { defineFeature } from "../../shared/commands/feature";
import { StatusScreen } from "./screens/StatusScreen";
import { statusStrings } from "./strings";

export const statusFeature = defineFeature({
	id: "status",
	jobs: ["kernel.resolve"],
	title: statusStrings.title,
	routes: [{ path: "/status", component: StatusScreen }],
	commands: [],
	capabilities: [],
});
