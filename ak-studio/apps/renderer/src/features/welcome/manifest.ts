// The Welcome feature's manifest: how it joins the app (architecture.md, Features). Its title (the command
// palette's prefix), the route its screen is mounted at, its app commands and the kernel capabilities it uses. The
// only file app/ imports (app/features.ts).
import { defineFeature } from "../../shared/commands/feature";
import { WelcomeScreen } from "./screens/WelcomeScreen";
import { welcomeStrings } from "./strings";

export const welcomeFeature = defineFeature({
	id: "welcome",
	jobs: ["toolchain.detect", "project.open"],
	title: welcomeStrings.title,
	routes: [{ path: "/welcome", component: WelcomeScreen }],
	commands: [],
	capabilities: [],
});
