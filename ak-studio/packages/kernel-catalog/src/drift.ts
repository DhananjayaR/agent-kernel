// The drift check: the catalog must have an entry for every framework folder, AKConfig section and deployment
// target in the in-tree ak-py and ak-deployment, and KNOWN_UP_TO must equal ak-py's version. File access is
// injected (paths relative to the repository root) so this stays free of Node built-ins; drift.test.ts supplies
// node:fs. Not exported from the package index: it is a build-time check, not app code.

import { KNOWN_UP_TO, UNRELEASED } from "./entries";
import type { CapabilityCatalog } from "./index";
import { compareVersions, parseVersion } from "./version";

/** Reads a file (undefined when absent) and lists a folder's entry names (undefined when absent). */
export interface DriftIo {
	read(path: string): string | undefined;
	list(dir: string): string[] | undefined;
}

const FRAMEWORK_DIR = "ak-py/src/agentkernel/framework";
const CONFIG_FILE = "ak-py/src/agentkernel/core/config.py";
const PYPROJECT = "ak-py/pyproject.toml";
const DEPLOY_DIR = "ak-deployment";
const DEPLOY_MODES = ["serverless", "containerized"];

/**
 * The top-level fields of `class AKConfig` in config.py, except `library_version`: the 4-space-indented
 * `name: type` lines of the class body. Private members (`_instance`), method bodies and other classes are skipped.
 */
export function akConfigFields(source: string): string[] {
	const start = /^class AKConfig\b.*$/m.exec(source);
	if (start === null) return [];
	const from = start.index + start[0].length;
	const rest = source.slice(from);
	const end = /^\S/m.exec(rest);
	const body = end === null ? rest : rest.slice(0, end.index);
	const fields: string[] = [];
	for (const m of body.matchAll(/^ {4}([a-z][a-z0-9_]*)\s*:/gm)) {
		const name = m[1];
		if (name !== undefined && name !== "library_version") fields.push(name);
	}
	return fields;
}

/** Everything the three sources and the version say the catalog is missing or has wrong; empty means no drift. */
export function checkDrift(
	args: DriftIo & {
		catalog: CapabilityCatalog;
		/** For tests: the version to check against ak-py (default KNOWN_UP_TO). */
		knownUpTo?: string;
		/** For tests: the unreleased ids (default UNRELEASED). */
		unreleased?: readonly string[];
	},
): string[] {
	const { read, list, catalog } = args;
	const known = args.knownUpTo ?? KNOWN_UP_TO;
	const problems: string[] = [];
	const need = (id: string) => {
		if (!catalog.has(id)) problems.push(`missing capability ${id}`);
	};

	const frameworks = list(FRAMEWORK_DIR)?.filter((n) =>
		/^[a-z][a-z0-9_]*$/.test(n),
	);
	if (frameworks === undefined || frameworks.length === 0) {
		problems.push(`cannot list frameworks under ${FRAMEWORK_DIR}`);
	} else {
		for (const name of frameworks) need(`framework.${name}`);
	}

	const config = read(CONFIG_FILE);
	const fields = config === undefined ? [] : akConfigFields(config);
	if (fields.length === 0)
		problems.push(`cannot read AKConfig fields from ${CONFIG_FILE}`);
	for (const field of fields) need(`config.${field}`);

	const clouds = list(DEPLOY_DIR);
	if (clouds === undefined) {
		problems.push(`cannot list ${DEPLOY_DIR}`);
	} else {
		let found = 0;
		for (const dir of clouds) {
			if (dir === "ak-k8s") {
				need("deploy.k8s");
				found++;
				continue;
			}
			const cloud = /^ak-([a-z0-9]+)$/.exec(dir)?.[1];
			if (cloud === undefined) continue;
			const modes = list(`${DEPLOY_DIR}/${dir}`) ?? [];
			for (const mode of modes) {
				if (!DEPLOY_MODES.includes(mode)) continue;
				need(`deploy.${cloud}.${mode}`);
				found++;
			}
		}
		if (found === 0)
			problems.push(`found no deploy targets under ${DEPLOY_DIR}`);
	}

	const pyproject = read(PYPROJECT);
	const version =
		pyproject === undefined
			? undefined
			: /^version\s*=\s*"([^"]+)"/m.exec(pyproject)?.[1];
	if (version === undefined) {
		problems.push(`cannot read the version from ${PYPROJECT}`);
	} else if (version !== known) {
		problems.push(`KNOWN_UP_TO is ${known} but ${PYPROJECT} says ${version}`);
	}

	const knownParsed = parseVersion(known);
	for (const id of args.unreleased ?? UNRELEASED) {
		const since = parseVersion(catalog.get(id)?.since ?? "");
		if (
			knownParsed !== undefined &&
			since !== undefined &&
			compareVersions(knownParsed, since) >= 0
		) {
			problems.push(
				`${id} was marked unreleased; its release has been reached: confirm its since against CHANGELOG.md and remove it from UNRELEASED`,
			);
		}
	}
	return problems;
}
