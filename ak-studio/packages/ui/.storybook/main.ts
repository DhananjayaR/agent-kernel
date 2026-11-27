// Storybook for packages/ui and the renderer. Node-run, but it imports no Node built-in, so the
// renderer-ui-no-node-builtins boundary rule needs no exemption for it. It also indexes the renderer's stories
// (features/ and shared/; P1b-plan ruling 16), so they get the same axe check, icon check and both theme runs. The
// glob is a path string, not an import, so ui-no-apps-or-contract does not see it: the one exemption ruling 16 makes.
// The renderer's build flag __STUDIO_DEV__ (P2 ruling 3) is true here, as in development and unit tests.
import type { StorybookConfig } from "@storybook/react-vite";
import tailwindcss from "@tailwindcss/vite";

const config: StorybookConfig = {
	stories: [
		"../src/**/*.stories.@(ts|tsx)",
		"../../../apps/renderer/src/**/*.stories.@(ts|tsx)",
	],
	addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
	framework: "@storybook/react-vite",
	core: { disableTelemetry: true },
	viteFinal(viteConfig) {
		viteConfig.plugins = [...(viteConfig.plugins ?? []), tailwindcss()];
		viteConfig.define = { ...viteConfig.define, __STUDIO_DEV__: "true" };
		return viteConfig;
	},
};

export default config;
