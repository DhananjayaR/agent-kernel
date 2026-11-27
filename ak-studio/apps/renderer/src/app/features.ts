// The one list of feature manifests (architecture.md, Features): the app registry (registry.ts) builds the shell's
// tabs, the router's routes, the command list and the shortcut map from it. Adding a feature adds one line here and
// never edits the shell. The shell's own commands come first, as a manifest with no tab. About (the P1b patterns'
// worked example) is listed only in development and e2e builds (`__STUDIO_DEV__`, P2 ruling 3), so a packaged app has
// no About tab; it goes in P8.

import { aboutFeature } from "../features/about/manifest";
import { canvasFeature } from "../features/canvas/manifest";
import { codeFeature } from "../features/code/manifest";
import { commandsFeature } from "../features/commands/manifest";
import { configFeature } from "../features/config/manifest";
import { deployFeature } from "../features/deploy/manifest";
import { statusFeature } from "../features/status/manifest";
import { testTraceFeature } from "../features/test-trace/manifest";
import { welcomeFeature } from "../features/welcome/manifest";
import type { FeatureManifest } from "../shared/commands/feature";
import { shellFeature } from "./shell/manifest";

export const features: readonly FeatureManifest[] = [
	shellFeature,
	canvasFeature,
	codeFeature,
	configFeature,
	testTraceFeature,
	deployFeature,
	...(__STUDIO_DEV__ ? [aboutFeature] : []),
	welcomeFeature,
	statusFeature,
	commandsFeature,
];
