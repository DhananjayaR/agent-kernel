// useKernelCatalog under a CatalogProvider, on the mock with a fixture project open: a gate reads the project's own
// version and gates on the gate version; a constraint-only project shows its constraint and gets the upgrade
// command built from its own line; while the version is being read every gate says "OAK version unknown", and when
// it cannot be read the gate says why; and docs open through `app.openExternal`.
import type { KernelReading, ProjectId } from "@ak-studio/contract";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { type ConnectedMock, connectMock } from "../../test/connectedMock";
import type { MockTransportOptions } from "../bridge/mockTransport";
import { CatalogProvider } from "../capability/capability";
import { CapabilityGate } from "../patterns/CapabilityGate";
import { useCurrentProjectId } from "../project/currentProject";
import { useKernelCatalog } from "./useKernelCatalog";

let mock: ConnectedMock | undefined;
afterEach(() => {
	mock?.dispose();
	mock = undefined;
});

function Provided({ projectId }: { projectId: ProjectId }) {
	return (
		<CatalogProvider {...useKernelCatalog(projectId)}>
			{/* Removed in 0.10.2, with a docs page. */}
			<CapabilityGate
				id="deploy.azure.serverless"
				size="control"
				label="Azure Functions"
			>
				<button type="button">Azure Functions</button>
			</CapabilityGate>
			{/* config.authorization needs OAK 0.10.3; config.registry 0.10.2. */}
			<CapabilityGate id="config.authorization" size="tab">
				<p>Authorization settings</p>
			</CapabilityGate>
			<CapabilityGate id="config.registry" size="tab">
				<p>Registry settings</p>
			</CapabilityGate>
		</CatalogProvider>
	);
}

function Gates() {
	const projectId = useCurrentProjectId();
	return projectId === undefined ? null : <Provided projectId={projectId} />;
}

function renderGates(options: MockTransportOptions = {}) {
	mock = connectMock(options);
	const Wrapper = mock.wrapper;
	return render(
		<Wrapper>
			<Gates />
		</Wrapper>,
	);
}

/** The tab-size notices (the Azure Functions control's notice is left out). */
const notices = () =>
	[...document.querySelectorAll("[data-slot=version-notice]")]
		.map((notice) => notice.textContent ?? "")
		.filter((text) => !text.includes("Azure Functions"));

/** A `kernel.version` answer with this state (the rest as the mock's support-triage). */
const reading = (version: KernelReading["version"]): KernelReading => ({
	version,
	pythonEnvironment: "none",
	frameworks: [],
	extras: ["openai"],
	dependency: { extras: ["openai"] },
	knownUpTo: "0.10.2",
	floor: "0.10.0",
});

describe("useKernelCatalog", () => {
	it("gives a gate the project's version: what it has is open, what it lacks says the version and the command", async () => {
		renderGates();
		expect(await screen.findByText("Registry settings")).toBeTruthy();
		await waitFor(() => expect(notices()).toHaveLength(1));
		expect(notices()[0]).toContain("This project uses OAK 0.10.2.");
		expect(notices()[0]).toContain(
			'uv add "agentkernel[openai,langgraph,adk,api,slack,whatsapp,gmail,redis,langfuse]>=0.10.3"',
		);
	});

	it("shows a constraint-only project's constraint, gating on its lower bound", async () => {
		renderGates({ project: "no-environment" });
		// Unknown until kernel.version answers; then both gates name the constraint.
		await waitFor(() =>
			expect(notices()[1]).toContain('uv add "agentkernel[openai]>=0.10.2"'),
		);
		expect(notices()).toHaveLength(2);
		for (const notice of notices()) {
			expect(notice).toContain(
				"This project asks for OAK >=0.10 and it is not installed yet.",
			);
			expect(notice).not.toContain("uses OAK");
			expect(notice).not.toContain("0.10.0");
		}
	});

	it("gates a newer project as KNOWN_UP_TO and names its own version, with no upgrade command", async () => {
		renderGates({
			handlers: {
				"kernel.version": () =>
					reading({
						state: "resolved",
						version: "0.12.0",
						gateVersion: "0.10.2",
						source: "lock",
						installed: false,
						support: "newer",
					}),
			},
		});
		expect(await screen.findByText("Registry settings")).toBeTruthy();
		await waitFor(() => expect(notices()).toHaveLength(1));
		expect(notices()[0]).toContain("This project uses OAK 0.12.0.");
		expect(document.querySelector("[data-slot=code-block]")).toBeNull();
	});

	it("reads unknown while the version is being read", async () => {
		renderGates({
			handlers: { "kernel.version": () => reading({ state: "resolving" }) },
		});
		await waitFor(() => expect(notices()).toHaveLength(2));
		for (const notice of notices()) {
			expect(notice).toContain("OAK version unknown");
			expect(notice).toContain("Wait while it reads the version");
		}
	});

	it.each([
		[
			"noLowerBound",
			"pyproject.toml has no lower bound for agentkernel. Add a lower bound, or install the project with uv sync.",
		],
		[
			"unreadable",
			"pyproject.toml cannot be read: it is not valid TOML. Fix the file, and the Studio reads it again.",
		],
	] as const)("says why the version is unknown (%s)", async (cause, reason) => {
		renderGates({
			handlers: {
				"kernel.version": () => reading({ state: "unknown", reason, cause }),
			},
		});
		await waitFor(() => expect(notices()[0]).toContain(reason));
		expect(notices()).toHaveLength(2);
		for (const notice of notices()) {
			expect(notice).toContain("OAK version unknown");
			expect(notice).toContain(reason);
			expect(notice).not.toContain("Wait while it reads");
		}
	});

	it("opens a docs link through app.openExternal", async () => {
		const user = userEvent.setup();
		renderGates();
		// The removed control's popover links its docs page.
		await screen.findByText("Registry settings");
		await user.click(
			await screen.findByRole("button", { name: /Azure Functions/ }),
		);
		await user.click(
			await screen.findByRole("button", { name: "Open the docs" }),
		);
		await waitFor(() =>
			expect(mock?.backend.openedLinks).toEqual([
				"https://kernel.yaala.ai/docs/deployment/azure-containerized",
			]),
		);
	});
});
