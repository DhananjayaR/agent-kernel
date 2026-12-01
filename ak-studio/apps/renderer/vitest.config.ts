// Vitest projects for the renderer: `*.test.ts` run in plain Node (logic with no DOM), `*.test.tsx` in happy-dom
// (components rendered with Testing Library). One project each, so a test never gets a DOM it did not ask for.
// Both inherit the root's `define` (`extends: true`): __STUDIO_DEV__ is true in unit tests (P2 ruling 3).
import { defineConfig } from "vitest/config";

export default defineConfig({
	define: { __STUDIO_DEV__: "true" },
	test: {
		projects: [
			{
				extends: true,
				test: {
					name: "node",
					include: ["src/**/*.test.ts"],
					environment: "node",
				},
			},
			{
				extends: true,
				test: {
					name: "dom",
					include: ["src/**/*.test.tsx"],
					environment: "happy-dom",
					setupFiles: ["./src/test/domSetup.ts"],
					// Above the waits' 5 s (src/test/domSetup.ts): a test with several waits on the whole App took
					// 5.2 s under load, which the default 5 s failed.
					testTimeout: 20_000,
				},
			},
		],
	},
});
