// electron-vite builds main (ESM), preload (CommonJS: sandboxed preloads cannot be ES modules) and the renderer
// from apps/renderer. The config lives here, not in apps/renderer, so the renderer holds no Node-run file.
import { resolve } from "node:path";
import { defineConfig } from "electron-vite";
import { assetsInlineLimit, rendererPlugins } from "./renderer.shared";

const here = import.meta.dirname;
const rendererRoot = resolve(here, "../renderer");

/** The build mode of `pnpm build:e2e`: a production build that keeps main's development and test-hook code. */
export const E2E_MODE = "e2e";

export default defineConfig(({ command, mode }) => {
	// __STUDIO_DEV__ is true for `electron-vite dev` and the e2e build, false for the production build that
	// `pnpm build` and `pnpm package` make. Main's dev-server and test-hook branches test it first, so the
	// production bundle drops them; `app.isPackaged` stays as the run-time check behind it. The renderer has it too,
	// the same way (P2 ruling 3): About's manifest is listed only under it, so a packaged app has no About tab.
	const studioDev = command === "serve" || mode === E2E_MODE;
	return {
		main: {
			define: { __STUDIO_DEV__: JSON.stringify(studioDev) },
			build: {
				outDir: resolve(here, "out/main"),
				// The contract, the kernel catalog and the runtime are workspace packages whose entry is TypeScript
				// source: bundle them (and their zod) into main rather than leave an import that Node cannot load from
				// the packaged app.
				externalizeDeps: {
					exclude: [
						"@ak-studio/contract",
						"@ak-studio/kernel-catalog",
						"@ak-studio/runtime",
					],
				},
			},
		},
		preload: {
			build: {
				outDir: resolve(here, "out/preload"),
				// Bundle everything into one file: a sandboxed preload can require only `electron`.
				externalizeDeps: false,
				rolldownOptions: {
					output: { format: "cjs", entryFileNames: "[name].cjs" },
				},
			},
		},
		renderer: {
			root: rendererRoot,
			define: { __STUDIO_DEV__: JSON.stringify(studioDev) },
			plugins: rendererPlugins(),
			build: {
				outDir: resolve(here, "out/renderer"),
				assetsInlineLimit,
				rolldownOptions: { input: resolve(rendererRoot, "index.html") },
			},
		},
	};
});
