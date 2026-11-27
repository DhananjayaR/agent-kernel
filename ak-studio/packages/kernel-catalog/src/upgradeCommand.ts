// The command that upgrades a project's OAK (P2 spec 2.5's `upgradeCommand(since)`): `uv add` with the project's own
// `agentkernel` line raised to `>=since`, its extras kept in their order, in the form docs/docs/installation.md uses
// (`uv add "agentkernel[openai,langgraph]"`). Here, beside the catalog, so the runtime and the renderer's
// CatalogProvider build it the same way for any `since`. The person pastes it into a terminal (the Studio never runs
// it), so nothing taken from pyproject.toml may reach it that a shell would act on inside double quotes: an extra must
// be a plain name and a marker plain text, its double quotes written as single quotes (PEP 508 takes either).
// `upgradeDependency` is that filter for a whole line (the runtime sends only what it passes); `upgradeCommand`
// applies the same rules again to whatever it is given. Pure functions; this package imports nothing.

/** The pieces of the project's `agentkernel` line the command keeps: its extras, in order, and its marker. */
export interface UpgradeDependency {
	extras: string[];
	/** The environment marker after `;`, with `'` for `"`. */
	marker?: string;
}

const EXTRA = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** A marker with nothing a shell reads inside double quotes (`$`, a backtick, `\`, `!`, `"`). */
const SAFE_MARKER = /^[A-Za-z0-9_.'<>=~(), *+-]+$/;
/** What `since` may be: `X.Y` or `X.Y.Z`, written as given (`>=0.10`). */
const SINCE = /^\d+(?:\.\d+){1,2}$/;

const markerOf = (marker: string | undefined): string | undefined => {
	const text = marker?.trim().replaceAll('"', "'");
	return text === undefined || text === "" ? undefined : text;
};

/**
 * The line's extras and marker, ready for upgradeCommand, or undefined when any of them holds something a shell
 * would act on (the line is then left out whole, rather than suggested with a piece missing).
 */
export function upgradeDependency(
	extras: readonly string[],
	marker: string | undefined,
): UpgradeDependency | undefined {
	if (!extras.every((extra) => EXTRA.test(extra))) return undefined;
	const safeMarker = markerOf(marker);
	if (safeMarker !== undefined && !SAFE_MARKER.test(safeMarker))
		return undefined;
	return {
		extras: [...extras],
		...(safeMarker === undefined ? {} : { marker: safeMarker }),
	};
}

/**
 * `uv add "agentkernel[<extras>]>=<since>[; <marker>]"`. An extra or a marker a shell would act on is left out.
 * Throws for a `since` that is not a plain X.Y or X.Y.Z.
 */
export function upgradeCommand(
	dependency: UpgradeDependency,
	since: string,
): string {
	if (!SINCE.test(since)) {
		throw new Error(`not a version to upgrade to: ${JSON.stringify(since)}`);
	}
	const extras = dependency.extras.filter((extra) => EXTRA.test(extra));
	const marker = markerOf(dependency.marker);
	const requirement = `agentkernel${extras.length > 0 ? `[${extras.join(",")}]` : ""}>=${since}`;
	const withMarker =
		marker !== undefined && SAFE_MARKER.test(marker)
			? `${requirement}; ${marker}`
			: requirement;
	return `uv add "${withMarker}"`;
}
