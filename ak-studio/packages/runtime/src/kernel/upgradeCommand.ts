// The command that upgrades a project's OAK (P2 spec 2.5's `upgradeCommand(since)`): `uv add` with the project's own
// `agentkernel` line raised to `>=since`, its extras kept in their order, in the form docs/docs/installation.md uses
// (`uv add "agentkernel[openai,langgraph]"`). The person pastes it into a terminal (the Studio never runs it), so
// nothing taken from pyproject.toml may reach it that a shell would act on: an extra must be a plain name and a
// marker plain text, its double quotes written as single quotes (PEP 508 takes either), or it is left out.
import type { Dependency } from "./pyproject";

const EXTRA = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** A marker with nothing a shell reads inside double quotes (`$`, a backtick, `\`, `!`). */
const SAFE_MARKER = /^[A-Za-z0-9_.'<>=~(), *+-]+$/;
const VERSION = /^\d+(?:\.\d+){1,2}$/;

/** `uv add "agentkernel[<extras>]>=<since>[; <marker>]"`. Throws for a `since` that is not a plain X.Y or X.Y.Z. */
export function upgradeCommand(
	dependency: Pick<Dependency, "extras" | "line"> | undefined,
	since: string,
): string {
	if (!VERSION.test(since)) {
		throw new Error(`not a version to upgrade to: ${JSON.stringify(since)}`);
	}
	const extras = (dependency?.extras ?? []).filter((extra) =>
		EXTRA.test(extra),
	);
	const semicolon = dependency?.line.indexOf(";") ?? -1;
	const marker =
		dependency === undefined || semicolon === -1
			? undefined
			: dependency.line
					.slice(semicolon + 1)
					.trim()
					.replaceAll('"', "'");
	const requirement = `agentkernel${extras.length > 0 ? `[${extras.join(",")}]` : ""}>=${since}`;
	const withMarker =
		marker !== undefined && marker !== "" && SAFE_MARKER.test(marker)
			? `${requirement}; ${marker}`
			: requirement;
	return `uv add "${withMarker}"`;
}
