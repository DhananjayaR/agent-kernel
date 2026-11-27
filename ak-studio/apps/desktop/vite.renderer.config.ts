// `pnpm --filter @ak-studio/renderer dev`: serves the renderer alone in a browser (mock transport, no Electron).
// It lives here, not in apps/renderer, so the renderer holds no Node-run file (dependency rule
// renderer-ui-no-node-builtins). __STUDIO_DEV__ (P2 ruling 3) is true when it serves (the browser e2e runs on it)
// and false for a build, as electron.vite.config.ts sets it.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { assetsInlineLimit, rendererPlugins } from "./renderer.shared";

export default defineConfig(({ command }) => ({
	root: resolve(import.meta.dirname, "../renderer"),
	plugins: rendererPlugins(),
	define: { __STUDIO_DEV__: JSON.stringify(command === "serve") },
	build: { assetsInlineLimit },
	server: { host: "127.0.0.1" },
}));
