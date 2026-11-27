// Self-test for check-skill-refs (`pnpm check-skill-refs:test`; not part of `pnpm lint` or `pnpm test`, as the
// check itself is not): each planted reference that resolves nowhere is reported, a stale name that survives only in
// a design record is reported, real names pass, and the real skills pass.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	checkSkillRefs,
	checkText,
	defaultTargets,
	loadTree,
} from "./check-skill-refs.mjs";

const studio = fileURLToPath(new URL("../", import.meta.url));
const tree = loadTree();
const here = join(studio, ".agents/skills/planted/SKILL.md");
const problems = (text) => checkText(text, here, tree).map((p) => p.problem);

describe("check-skill-refs", () => {
	it("reports a planted identifier, path, operation, route, link and code-block call", () => {
		const found = problems(
			[
				"Call `useMadeUpThing` from `packages/runtime/src/nowhere.ts`.",
				"The query `project.vanish` and the code `kernel.noSuchCode`.",
				"A route `/nowhere-at-all` and a [link](../../nowhere.md).",
				"With a placeholder: `fooBarBaz(<name>)` and `packages/nowhere/<name>/x.ts`.",
				"```ts",
				"madeUpCall();",
				"```",
			].join("\n"),
		);
		expect(found).toEqual([
			"identifier madeUpCall",
			"identifier useMadeUpThing",
			"path packages/runtime/src/nowhere.ts",
			"dotted project.vanish",
			"dotted kernel.noSuchCode",
			"route /nowhere-at-all",
			"identifier fooBarBaz",
			"path packages/nowhere/<name>/x.ts",
			"link ../../nowhere.md",
		]);
	});

	it("reports a name that survives only in a design record, not in the code", () => {
		expect(problems("`FakeCommandRunner` and `requirePort`.")).toEqual([
			"identifier FakeCommandRunner",
			"identifier requirePort",
		]);
	});

	it("passes real names, paths, operations, routes and links", () => {
		expect(
			problems(
				[
					"`createCore` in `packages/runtime/src/core.ts`, `project.recent`, `kernel.versionUnknown`,",
					"`ctx.run`, `framework.maf`, `api/keys.ts`, the route `/welcome`, `@ak-studio/kernel-catalog`,",
					'`<CapabilityGate id="..." size="control">` and [AGENTS.md](../../../AGENTS.md).',
				].join("\n"),
			),
		).toEqual([]);
	});

	it("finds nothing unresolved in the real skills", () => {
		expect(checkSkillRefs(defaultTargets(), tree)).toEqual([]);
	});
});
