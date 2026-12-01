// `pnpm check-skill-refs`: every path and identifier the Studio skills name resolves in the tree (P2 Task 17). The
// skills teach by naming real files, functions, operations and fields; a rename that leaves a skill pointing at
// nothing teaches the next agent something false. Not part of `pnpm lint` or `pnpm test`: it reads the whole tree, and
// a skill may briefly name something its own PR is adding. Run it after editing a skill, and in a phase's skill
// review. `pnpm check-skill-refs:test` proves it reports what it should.
//
//   node tools/check-skill-refs.mjs [file.md ...]   (default: every Studio skill, AGENTS.md and CLAUDE.md here, and
//                                                    the Studio section of the repository's ak-dev-review-pr skill)
//
// What it checks, in each file:
// - **Inline code** (`...`). A span that looks like a path (it has a `/`, or ends in a file extension) must exist:
//   from `ak-studio/`, from the repository root, from the renderer's `src/`, `packages/ui/` or a runtime or contract
//   `src/` (with or without `.ts` or `.tsx`), or as the end of some path in the tree (a feature-relative `api/keys.ts`).
//   Anything else is read as code: placeholders (`<name>`) and string literals are dropped, and every identifier
//   left must appear in the Studio's code. A two-part dotted name (`project.recent`, `kernel.versionUnknown`,
//   `ctx.run`) must appear whole; a longer chain (`this.#deps.scopes.require`) whole, or each part on its own.
// - **Fenced code blocks**: every identifier must appear in the Studio's code (dotted chains part by part).
// - **Links** (`[text](target)`): the target exists, relative to the file.
// "The Studio's code" is every source file under ak-studio/ (not Markdown, not build output or node_modules), so a
// name that survives only in a design record does not count. Names a sample task creates are not in the tree until
// the task runs: list them in ALLOWED below (each a whole-token pattern).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const STUDIO = fileURLToPath(new URL("../", import.meta.url));
const REPO = resolve(STUDIO, "..");

const SKIP_DIRS = new Set([
	"node_modules",
	"dist",
	"out",
	".logs",
	"__screenshots__",
	"release",
	"storybook-static",
	"test-results",
	".git",
	".turbo",
]);
const CODE_EXT =
	/\.(ts|tsx|mts|mjs|cjs|js|json|css|toml|py|yaml|yml|sh|html|cjs)$/;

/**
 * Tokens that need not be in the code: names the sample tasks create, and words of a command line or a class
 * string that are not identifiers. Each matches a whole token.
 */
export const ALLOWED = [
	// The sample tasks' own names.
	/word-?count\w*/i,
	/WordCount\w*/,
	/countWords|countSample|wordCountCountWords/,
	/scratch-?pad\w*/i,
	/ScratchPad\w*/,
	/pad|readPad|writePad|padRevision|EMPTY_PAD_REVISION|padChanged/,
	/detail-?list/i,
	/DetailList\w*|MonoValues|NotSet|LongValue/,
	/release-notes|read-summary|save-summary|readSummary/,
	/sample-agents|SampleAgents\w*|framework\.sample|NeedsUpgrade|Available|Unknown/,
	/uv-pythons|UvPythons\w*|useUvPythons\w*|list-pythons|listPythons/,
	/RecentListFull\w*/,
	/deploy\/backend\.tf/,
	// Shell and tooling words in commands the skills quote.
	/grep|tail|until|sleep|uptime|nproc|echo|xvfb-run|git|checkout|status|exit|kill|lsof/,
	/cols|content_minmax|labelledby|maxLength|callId|AK_|npx|dlx|kebab-case/,
	// Outside the tree: a git branch, git's own file, and components the UI skill names as not built yet.
	/feature\/950-agent-kernel-studio-phase-1|\.git\/HEAD|(?:ak-py\/)?\.venv(?:\/bin\/python)?/,
	/SecretChip|AIBadge/,
	// Named to say they do not exist (`job.input`), or a git setting.
	/job\.input|core\.symlinks|\.stories\.tsx|Word/,
];

/** Every file under `dir` (skipping build output and dependencies), as paths relative to `base`. */
function walk(dir, base, out = []) {
	let entries;
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return out;
	}
	for (const entry of entries) {
		if (SKIP_DIRS.has(entry.name)) continue;
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			out.push(`${relative(base, full)}/`);
			walk(full, base, out);
		} else out.push(relative(base, full));
	}
	return out;
}

/** The Studio's code as one text, the words in it, and every path in the tree (from the repository root). */
export function loadTree(studio = STUDIO, repo = REPO) {
	const studioFiles = walk(studio, studio);
	const texts = [];
	for (const file of studioFiles) {
		if (file.endsWith("/")) continue;
		const name = file.split("/").pop() ?? "";
		// Extension-less files are the e2e stub tools and interpreters (shell scripts).
		if (!CODE_EXT.test(name) && name.includes(".")) continue;
		// The lockfile, and this check and its self-test (whose planted names must not count as found).
		if (name === "pnpm-lock.yaml" || name.startsWith("check-skill-refs."))
			continue;
		try {
			texts.push(readFileSync(join(studio, file), "utf8"));
		} catch {
			// unreadable: skipped
		}
	}
	const code = texts.join("\n");
	const words = new Set(code.match(/[A-Za-z_$#][\w$-]*/g) ?? []);
	for (const word of [...words])
		for (const part of word.split("-")) words.add(part);
	// The first part of every operation name, error code and capability id: a dotted name starting with one must
	// appear whole (`project.recent`, `kernel.versionUnknown`, `framework.maf`), never just as two words.
	const domains = new Set();
	for (const m of code.matchAll(/["']([a-z][\w-]*)\.[a-z][\w.]*["']/g))
		if (m[1]) domains.add(m[1]);
	const paths = new Set();
	for (const top of ["ak-studio", "docs", ".agents", "ak-py", "ak-deployment"])
		for (const p of walk(join(repo, top), repo)) paths.add(`/${p}`);
	return { code, words, domains, paths, studio, repo };
}

const allowed = (token) =>
	ALLOWED.some((re) => new RegExp(`^(?:${re.source})$`, re.flags).test(token));

const PATH_LIKE =
	/^(?:\.{0,2}\/)?[\w.@[\]-]+(?:\/[\w.@[\]-]*)+\/?$|^[\w.-]+\.(?:ts|tsx|mjs|cjs|json|md|css|toml|png|py|lock|yaml)$/;

function pathExists(span, tree, fromFile) {
	const clean = span.split("#")[0].replace(/:\d+$/, "").replace(/\/$/, "");
	const bare = clean.replace(/^(?:\.\.?\/)+/, "");
	const bases = [
		tree.studio,
		tree.repo,
		join(tree.studio, "apps/renderer/src"),
		join(tree.studio, "packages/ui"),
		join(tree.studio, "packages/runtime/src"),
		join(tree.studio, "packages/contract/src"),
		dirname(fromFile),
	];
	for (const base of bases)
		for (const ext of ["", ".ts", ".tsx"])
			if (existsSync(join(base, bare + ext))) return true;
	for (const ext of ["", ".ts", ".tsx"])
		for (const p of tree.paths)
			if (p.endsWith(`/${bare}${ext}`) || p.endsWith(`/${bare}${ext}/`))
				return true;
	return false;
}

/** The problem with `token` as an identifier, or undefined when it is in the code. */
function identifierProblem(token, tree, strictDotted) {
	if (token.length < 3 || allowed(token)) return undefined;
	if (tree.paths.has(`/.agents/skills/${token}/`)) return undefined;
	if (token.includes(".")) {
		if (tree.code.includes(token)) return undefined;
		const parts = token.split(".");
		if (
			strictDotted &&
			parts.length === 2 &&
			tree.domains.has(parts[0] ?? "") &&
			!parts.some(allowed)
		)
			return `dotted ${token}`;
		const missing = parts.filter(
			(part) => part.length > 2 && !allowed(part) && !tree.words.has(part),
		);
		return missing.length === 0 ? undefined : `dotted ${token}`;
	}
	if (tree.words.has(token)) return undefined;
	const parts = token.split("-").filter((p) => p.length > 2);
	if (
		token.includes("-") &&
		parts.every((p) => tree.words.has(p) || allowed(p))
	)
		return undefined;
	return `identifier ${token}`;
}

const TOKEN = /[A-Za-z_$#][\w$#-]*(?:\.[A-Za-z_$#][\w$#-]*)*/g;

/** Drops placeholders (`<name>`) and string literals from a span of code. */
const stripPlaceholders = (text) =>
	text
		// A placeholder and the identifier it is part of (`EMPTY_<X>_REVISION`), and a command-line flag (`--workers=2`).
		.replace(/[\w$]*<[^<>\s][^<>]*>[\w$]*/g, " ")
		.replace(/(^|\s)--?[\w-]+(=\S*)?/g, " ")
		.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, " ");

/**
 * The problems in one Markdown text: `[{ line, problem }]`. `lines` limits the check to a range of lines (1-based,
 * inclusive), for the one section of a skill outside the Studio.
 */
export function checkText(text, file, tree, lines) {
	const problems = [];
	const report = (index, problem) => {
		const line = text.slice(0, index).split("\n").length;
		if (lines && (line < lines[0] || line > lines[1])) return;
		problems.push({ line, problem });
	};
	// Fenced blocks first; their text is blanked so the inline pass does not see it.
	const fence = /^([ \t]*)```([^\n]*)\n([\s\S]*?)^\1```[ \t]*$/gm;
	let body = text;
	for (const m of text.matchAll(fence)) {
		const start = m.index ?? 0;
		const lang = (m[2] ?? "").trim();
		// A block with no language is prose laid out (a folder map), not code.
		const inner = /^(ts|tsx|js|mjs|bash|sh|json)$/.test(lang)
			? stripPlaceholders(m[3] ?? "").replace(/(\/\/|#).*$/gm, " ")
			: "";
		for (const t of inner.matchAll(TOKEN)) {
			const problem = identifierProblem(t[0].replace(/-+$/, ""), tree, false);
			if (problem) report(start + m[0].indexOf(m[3] ?? ""), problem);
		}
		body =
			body.slice(0, start) +
			m[0].replace(/[^\n]/g, " ") +
			body.slice(start + m[0].length);
	}
	for (const m of body.matchAll(/`([^`\n]+)`/g)) {
		const span = (m[1] ?? "").trim();
		const at = m.index ?? 0;
		if (/^https?:/.test(span)) continue;
		if (/^@[\w-]+\/[\w-]+$/.test(span) && !span.startsWith("@ak-studio/")) {
			if (!tree.code.includes(`"${span}"`)) report(at, `package ${span}`);
			continue;
		}
		if (span.startsWith("@ak-studio/")) {
			const name = span.slice("@ak-studio/".length).split("/")[0] ?? "";
			const found = ["packages", "apps"].some((d) =>
				existsSync(join(tree.studio, d, name)),
			);
			if (!found) report(at, `package ${span}`);
			continue;
		}
		if (
			!/\s/.test(span) &&
			!/[<>{}()=,"']/.test(span) &&
			PATH_LIKE.test(span) &&
			!span.startsWith("node:") &&
			!span.startsWith("/")
		) {
			const sampled = span
				.split("/")
				.some((seg) => allowed(seg.replace(/(\.[\w-]+)+$/, "")));
			if (!allowed(span) && !sampled && !pathExists(span, tree, file))
				report(at, `path ${span}`);
			continue;
		}
		if (!/\s/.test(span) && span.includes("<") && span.includes("/")) {
			// A path with a placeholder (`ak-studio/.agents/skills/<name>/SKILL.md`): the folder before it must exist.
			const before = span.slice(0, span.indexOf("<")).replace(/[^/]*$/, "");
			if (before !== "" && !pathExists(before, tree, file))
				report(at, `path ${span}`);
			continue;
		}
		if (/^\/[\w/-]*$/.test(span)) {
			// A route: it is written in the code as a string.
			if (
				!allowed(span.slice(1)) &&
				!tree.code.includes(`"${span}`) &&
				!tree.code.includes(`'${span}`)
			)
				report(at, `route ${span}`);
			continue;
		}
		for (const t of stripPlaceholders(span).matchAll(TOKEN)) {
			const problem = identifierProblem(t[0].replace(/-+$/, ""), tree, true);
			if (problem) report(at, problem);
		}
	}
	for (const m of body.matchAll(/\]\(([^)\s]+)\)/g)) {
		const target = (m[1] ?? "").split("#")[0] ?? "";
		if (target === "" || /^[a-z]+:/.test(target)) continue;
		if (!existsSync(resolve(dirname(file), target)))
			report(m.index ?? 0, `link ${m[1]}`);
	}
	return problems;
}

/** The default files: the Studio skills and guides, and the Studio section of ak-dev-review-pr (a line range). */
export function defaultTargets(studio = STUDIO, repo = REPO) {
	const skills = join(studio, ".agents/skills");
	const targets = [];
	for (const dir of readdirSync(skills).sort()) {
		const full = join(skills, dir);
		if (!statSync(full).isDirectory()) continue;
		for (const f of readdirSync(full).sort())
			if (f.endsWith(".md")) targets.push({ file: join(full, f) });
	}
	targets.push({ file: join(studio, "AGENTS.md") });
	targets.push({ file: join(studio, "CLAUDE.md") });
	const review = join(repo, ".agents/skills/ak-dev-review-pr/SKILL.md");
	if (existsSync(review)) {
		const lines = readFileSync(review, "utf8").split("\n");
		const start = lines.findIndex((l) => l.startsWith("### 7. Studio"));
		if (start >= 0) {
			let end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l));
			if (end < 0) end = lines.length;
			targets.push({ file: review, lines: [start + 1, end] });
		}
		const row = lines.findIndex((l) => l.startsWith("| `ak-studio/**`"));
		if (row >= 0) targets.push({ file: review, lines: [row + 1, row + 1] });
	}
	return targets;
}

/** Checks `targets` against the tree; answers `[{ file, line, problem }]`. */
export function checkSkillRefs(targets, tree = loadTree()) {
	const found = [];
	for (const { file, lines } of targets) {
		const text = readFileSync(file, "utf8");
		for (const p of checkText(text, file, tree, lines))
			found.push({ file: relative(tree.repo, file), ...p });
	}
	return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const args = process.argv.slice(2);
	const targets =
		args.length > 0
			? args.map((f) => ({ file: resolve(f) }))
			: defaultTargets();
	const found = checkSkillRefs(targets);
	for (const { file, line, problem } of found)
		console.error(`${file}:${line}: ${problem}`);
	console.log(
		`check-skill-refs: ${targets.length} file(s), ${found.length} unresolved`,
	);
	process.exit(found.length === 0 ? 0 : 1);
}
