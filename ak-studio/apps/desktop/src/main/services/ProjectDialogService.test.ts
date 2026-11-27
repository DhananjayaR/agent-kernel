// ProjectDialogService's tests: `project.chooseFolder` answered through a real ServiceRegistry (input and output
// parsed against the contract, as the app serves it), with the native folder dialog replaced by a function the test
// gives: the folder chosen, nothing when the dialog is cancelled, and a failed dialog as a failure, not a folder.
import { contract, ERROR_CODES } from "@ak-studio/contract";
import { ServiceRegistry } from "@ak-studio/runtime";
import { describe, expect, it, vi } from "vitest";
import { ProjectDialogService } from "./ProjectDialogService";

function serve(chooseFolder: () => Promise<string | undefined>) {
	const registry = new ServiceRegistry({
		contract: {
			operations: {
				"project.chooseFolder": contract.operations["project.chooseFolder"],
			},
			streams: {},
		},
		log: vi.fn(),
	});
	// Served on a one-operation contract: the registrar's type names the app's operations.
	new ProjectDialogService({ chooseFolder }).register(registry as never);
	registry.start();
	return registry;
}

describe("ProjectDialogService", () => {
	it("answers the folder the dialog chose", async () => {
		const chooseFolder = vi.fn(async () => "/work/alpha");
		const registry = serve(chooseFolder);
		expect(await registry.request("project.chooseFolder", {})).toEqual({
			ok: true,
			value: { path: "/work/alpha" },
		});
		expect(chooseFolder).toHaveBeenCalledOnce();
	});

	it("answers no folder when the dialog is cancelled", async () => {
		const registry = serve(async () => undefined);
		expect(await registry.request("project.chooseFolder", {})).toEqual({
			ok: true,
			value: {},
		});
	});

	it("answers a failure, not a folder, when the dialog fails", async () => {
		const registry = serve(async () => {
			throw new Error("no display");
		});
		expect(await registry.request("project.chooseFolder", {})).toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.internal },
		});
	});
});
