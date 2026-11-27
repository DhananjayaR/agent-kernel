// `node tools/check-renderer-bundle.mjs [dir]`, run at the end of `pnpm build` (so `pnpm package` runs it too): the
// production renderer (apps/desktop/out/renderer, unless a folder is given) holds no About code (P2 ruling 3; Task
// 16). About is the P1b patterns' worked example, listed only in development and e2e builds (`__STUDIO_DEV__`,
// apps/renderer/src/app/features.ts); a production build must not ship its screen. The check reads every text file the
// build wrote and looks for the About screen's own words, taken from its strings module
// (apps/renderer/src/features/about/strings.ts): each phrase there of 16 characters or more. Short words ("About",
// "Note") are left out, as other screens use them too. The contract's and the runtime's About parts (the operations,
// AboutService in main and in the browser's mock) stay through P2 by ruling 3, and their words are not the screen's.
// An e2e build (`pnpm build:e2e`) keeps About, so run this only after `pnpm build`. Its test,
// check-renderer-bundle.test.mjs, proves it fails on a planted file.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// strings.ts imports nothing and uses no TypeScript-only syntax, so Node loads it as it is.
import { aboutStrings } from "../apps/renderer/src/features/about/strings.ts";

const STUDIO = fileURLToPath(new URL("../", import.meta.url));
/** The production renderer's output (electron.vite.config.ts, renderer.build.outDir). */
export const RENDERER_OUT = join(STUDIO, "apps/desktop/out/renderer");

/** A phrase shorter than this is not distinctive enough to say About is there. */
const MIN_PHRASE = 16;
/** The files a bundle's text can be in. */
const TEXT_FILE = /\.(js|mjs|cjs|html|css|json)$/;

/** Every string in About's strings module (functions skipped), at least MIN_PHRASE long and with a space. */
export function aboutPhrases(strings = aboutStrings) {
	const phrases = [];
	const walk = (value) => {
		if (typeof value === "string") {
			if (value.length >= MIN_PHRASE && value.includes(" "))
				phrases.push(value);
		} else if (value !== null && typeof value === "object") {
			for (const inner of Object.values(value)) walk(inner);
		}
	};
	walk(strings);
	return [...new Set(phrases)];
}

/** The text files under `dir`, recursively. */
function textFiles(dir) {
	const files = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) files.push(...textFiles(path));
		else if (TEXT_FILE.test(name)) files.push(path);
	}
	return files;
}

/**
 * Checks the built renderer in `dir`: `files` (how many text files were read) and `found`, each About phrase met with
 * the file it is in (relative to `dir`). Throws when `dir` holds no text file: an empty or missing build proves
 * nothing.
 */
export function checkRendererBundle(
	dir = RENDERER_OUT,
	phrases = aboutPhrases(),
) {
	if (!existsSync(dir))
		throw new Error(`${dir} does not exist: run \`pnpm build\` first`);
	const files = textFiles(dir);
	if (files.length === 0)
		throw new Error(`${dir} holds no built file: run \`pnpm build\` first`);
	const found = [];
	for (const file of files) {
		const text = readFileSync(file, "utf8");
		for (const phrase of phrases)
			if (text.includes(phrase))
				found.push({ file: relative(dir, file), phrase });
	}
	return { files: files.length, found };
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const dir = resolve(process.argv[2] ?? RENDERER_OUT);
	const phrases = aboutPhrases();
	try {
		const { files, found } = checkRendererBundle(dir, phrases);
		if (found.length > 0) {
			console.error(
				`check-renderer-bundle: the production renderer holds About's screen (P2 ruling 3):\n${found
					.map(({ file, phrase }) => `  ${file}: "${phrase}"`)
					.join("\n")}`,
			);
			process.exit(1);
		}
		console.log(
			`check-renderer-bundle: ${files} files, none holds any of About's ${phrases.length} phrases`,
		);
	} catch (err) {
		console.error(
			`check-renderer-bundle: ${err instanceof Error ? err.message : String(err)}`,
		);
		process.exit(1);
	}
}
