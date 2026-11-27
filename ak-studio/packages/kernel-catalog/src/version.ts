// The catalog's own small version comparison (no package). It reads plain X.Y.Z: a pre-release or dev suffix
// ("0.11.0rc1", "0.11.0.dev3", "0.11.0-rc.1") sorts before its release, and local ("+...") and post parts are
// ignored. Pure functions; this package imports nothing.

/** A parsed OAK version. `pre` is true for a pre-release or dev version. */
export interface Version {
	major: number;
	minor: number;
	patch: number;
	pre: boolean;
}

const VERSION =
	/^v?(\d+)\.(\d+)\.(\d+)(?:[-.]?(?:a|b|c|rc|alpha|beta|pre|preview|dev)[.-]?\d*)?(?:[-.]?post[.-]?\d*)?(?:\+[0-9A-Za-z.-]+)?$/i;
const PRE = /^v?\d+\.\d+\.\d+[-.]?(?:a|b|c|rc|alpha|beta|pre|preview|dev)/i;

/** Parse `text` as an OAK version, or answer `undefined` when it is not one. */
export function parseVersion(text: string): Version | undefined {
	const trimmed = text.trim();
	const m = VERSION.exec(trimmed);
	if (m === null) return undefined;
	return {
		major: Number(m[1]),
		minor: Number(m[2]),
		patch: Number(m[3]),
		pre: PRE.test(trimmed),
	};
}

/** -1 when `a` is older than `b`, 1 when newer, 0 when they are the same release (pre-releases tie each other). */
export function compareVersions(a: Version, b: Version): -1 | 0 | 1 {
	for (const key of ["major", "minor", "patch"] as const) {
		if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
	}
	if (a.pre === b.pre) return 0;
	return a.pre ? -1 : 1;
}

/**
 * The lowest version a PEP 440 specifier allows: `">=0.10.2,<0.11"` gives `"0.10.2"`, `"==0.9.3"` gives `"0.9.3"`.
 * Only `>=`, `==`, `===` and `~=` set a lower bound; when none does, or the version is a wildcard, `undefined`. A
 * release written with two parts is its `X.Y.0` (PEP 440 pads with zeros: `>=0.10` gives `"0.10.0"`).
 */
export function lowerBound(specifier: string): string | undefined {
	let best: string | undefined;
	for (const clause of specifier.split(",")) {
		const m = /^\s*(?:>=|===|==|~=)\s*(\S+)\s*$/.exec(clause);
		const written = m?.[1];
		if (written === undefined) continue;
		const text = /^\d+\.\d+$/.test(written) ? `${written}.0` : written;
		const parsed = parseVersion(text);
		if (parsed === undefined) continue;
		const bestParsed = best === undefined ? undefined : parseVersion(best);
		if (bestParsed === undefined || compareVersions(parsed, bestParsed) > 0)
			best = text;
	}
	return best;
}
