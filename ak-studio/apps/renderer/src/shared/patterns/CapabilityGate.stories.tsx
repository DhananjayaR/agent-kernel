// Storybook stories for the version gate (its notices are the design system's VersionNotice stories): a capability
// the project's version has (the children as they are), one it is too old for, at tab size (the empty state with
// the upgrade command), and a project whose version is not known (P2-plan ruling 10). The catalog is a small fixture given through CatalogProvider, as a test gives it.
import type { CapabilityCatalog } from "@ak-studio/kernel-catalog";
import { CatalogProvider } from "../capability/capability";
import { CapabilityGate } from "./CapabilityGate";

/** `deploy.azure`, from OAK 0.12.0. */
const catalog: CapabilityCatalog = {
	has: (id) => id === "deploy.azure",
	get: (id) =>
		id === "deploy.azure"
			? {
					id,
					title: "Azure Functions deploy",
					since: "0.12.0",
					docs: "https://docs.example/deploy/azure",
				}
			: undefined,
	status: (_id, version) =>
		Number(version.split(".")[1]) >= 12 ? "available" : "needs-upgrade",
};

function story(version: string | undefined) {
	return {
		render: () => (
			<CatalogProvider
				catalog={catalog}
				version={version}
				versionKnown={version !== undefined}
				upgradeCommand={(since) => `uv add "agentkernel>=${since}"`}
				openDocs={() => {}}
			>
				<CapabilityGate id="deploy.azure" size="tab">
					<p>Deploy to Azure Functions.</p>
				</CapabilityGate>
			</CatalogProvider>
		),
	};
}

export default {
	title: "Connected patterns/CapabilityGate",
	component: CapabilityGate,
};

/** The project's version has the capability: the tab's content, ungated. */
export const Available = story("0.12.0");

/** The project's version is too old: the tab's empty state, with the version it needs and the upgrade command. */
export const NeedsUpgrade = story("0.11.0");

/** A project is open and its OAK version is not known yet: "OAK version unknown" and what to do, no command. */
export const VersionUnknown = story(undefined);
