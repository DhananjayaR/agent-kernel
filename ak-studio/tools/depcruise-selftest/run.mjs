// Proves the boundary check can fail. Under TypeScript 7 dependency-cruiser silently reports zero
// modules when its swc parser is missing, so a green `depcruise` alone proves nothing.
// Exits 0 only if the fixture run cruised every fixture module and reported each expected violation
// (rule + offending file).
import { fileURLToPath } from "node:url";
import { cruise } from "../cruise-lib.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
// Each planted file, and each package a planted file imports (unresolved here: the fixture has no node_modules).
const EXPECTED_MODULES = 55;
const expected = [
	["renderer-ui-no-electron", "apps/renderer/src/violation.ts"], // resolves via fixture node_modules
	["renderer-ui-no-electron", "apps/renderer/src/required.ts"], // require()
	["renderer-ui-no-electron", "apps/renderer/src/typeonly.ts"], // import type
	["renderer-ui-no-electron", "packages/ui/src/index.ts"], // unresolved
	["renderer-ui-no-node-builtins", "apps/renderer/src/builtins.ts"], // node:fs
	["renderer-ui-no-node-builtins", "apps/renderer/src/barefs.ts"], // bare fs
	["renderer-ui-no-node-builtins", "apps/renderer/.storybook/main.ts"], // outside src
	["renderer-ui-no-node-builtins", "packages/ui/src/index.ts"],
	["renderer-ui-no-node-builtins", "packages/ui/.storybook/main.ts"], // Node-run config: no exemption
	["contract-only-zod", "packages/contract/src/index.ts"],
	["contract-only-zod", "packages/contract/src/usesCatalog.ts"], // @ak-studio/kernel-catalog
	["contract-tests-only-zod-vitest", "packages/contract/src/violation.test.ts"], // node:fs in a test
	["ui-no-apps-or-contract", "packages/ui/src/index.ts"],
	["ui-no-apps-or-contract", "packages/ui/.storybook/preview.ts"], // outside src
	["ui-no-apps-or-contract", "packages/ui/src/usesRuntime.ts"], // @ak-studio/runtime
	["ui-no-apps-or-contract", "packages/ui/src/usesCatalog.ts"], // @ak-studio/kernel-catalog
	["desktop-is-private", "apps/renderer/src/violation.ts"],
	["runtime-only-contract-zod", "packages/runtime/src/index.ts"], // bare fs
	["runtime-only-contract-zod", "packages/runtime/src/electron.ts"],
	[
		"runtime-tests-only-contract-zod-vitest",
		"packages/runtime/src/violation.test.ts",
	], // node:fs in a test
	[
		"renderer-feature-isolation",
		"apps/renderer/src/features/a/crossFeature.ts",
	],
	["renderer-shared-is-a-leaf", "apps/renderer/src/shared/usesFeature.ts"],
	["renderer-shared-is-a-leaf", "apps/renderer/src/shared/usesApp.ts"],
	["renderer-features-not-app", "apps/renderer/src/features/a/usesApp.ts"],
	["electron-only-in-entry-points", "apps/desktop/src/main/quit.ts"], // value import outside index/preload
	["electron-only-in-entry-points", "apps/desktop/src/main/mixed.ts"], // { type X, value }
	["electron-only-in-entry-points", "apps/desktop/src/main/reexport.ts"], // export { app } from "electron"
	["electron-only-in-entry-points", "packages/runtime/src/electron.ts"],
	[
		"renderer-runtime-only-in-bridge",
		"apps/renderer/src/features/a/usesRuntime.ts",
	],
	[
		"renderer-runtime-only-in-bridge",
		"apps/renderer/src/shared/streams/store.ts",
	],
	["child-process-only-in-launcher", "apps/desktop/src/main/infra/spawns.ts"], // node:child_process
];
// Must NOT be reported: a contract test importing vitest, zod and contract files is allowed, and the
// test-only rule (not contract-only-zod) is the one that judges contract tests.
const unexpected = [
	["*", "packages/contract/src/allowed.test.ts"],
	["contract-only-zod", "packages/contract/src/violation.test.ts"],
	["*", "packages/runtime/src/allowed.ts"], // contract, zod and itself
	["*", "packages/runtime/src/usesCatalog.ts"], // @ak-studio/kernel-catalog (the capability checker)
	["*", "packages/runtime/src/usesToml.ts"], // smol-toml (ruling 12)
	["runtime-only-contract-zod", "packages/runtime/src/violation.test.ts"],
	["*", "apps/renderer/src/features/a/index.ts"], // a feature's own files
	["renderer-feature-isolation", "apps/renderer/src/features/a/usesApp.ts"], // judged by the app rule only
	["*", "apps/renderer/src/app/app.ts"], // app/ composes features
	["*", "apps/desktop/src/main/index.ts"], // the main entry imports Electron values
	["*", "apps/desktop/src/preload/index.ts"], // so does the preload script
	["*", "apps/desktop/src/main/window.ts"], // a type-only Electron import
	["*", "apps/renderer/src/shared/bridge/mock.ts"], // the mock transport runs the runtime
	["*", "apps/renderer/src/shared/streams/store.test.ts"], // a test reads runtime constants
	["*", "apps/desktop/src/main/infra/killTree.ts"], // the tree kill may import child_process
];

const { summary, parserMissing, stderr } = cruise({
	cwd: here("./fixture/"),
	config: here("./.dependency-cruiser.cjs"),
	targets: ["apps", "packages"],
});

function fail(msg) {
	console.error(`depcruise self-test FAILED: ${msg}`);
	if (stderr) console.error(stderr);
	process.exit(1);
}

if (parserMissing) fail("dependency-cruiser reports a missing transpiler");
if (summary.totalCruised !== EXPECTED_MODULES) {
	fail(
		`cruised ${summary.totalCruised} module(s), expected ${EXPECTED_MODULES} (parser not working?)`,
	);
}
const got = new Set(summary.violations.map((v) => `${v.rule.name}|${v.from}`));
const missing = expected.filter(([rule, file]) => !got.has(`${rule}|${file}`));
if (missing.length > 0) {
	fail(`not reported: ${missing.map(([r, f]) => `${r} in ${f}`).join("; ")}`);
}
const wrong = summary.violations.filter((v) =>
	unexpected.some(
		([rule, file]) => v.from === file && (rule === "*" || rule === v.rule.name),
	),
);
if (wrong.length > 0) {
	fail(
		`unexpected: ${wrong.map((v) => `${v.rule.name} in ${v.from} -> ${v.to}`).join("; ")}`,
	);
}
console.log(
	`depcruise self-test OK: ${summary.totalCruised} modules cruised, ${expected.length} expected violations found, ${unexpected.length} allowed cases clean`,
);
