// LinkService's tests: `app.openExternal` through a real ServiceRegistry (input and output parsed against the
// contract, as the app serves it), with the shell's opener replaced by a function the test gives: an allowed page is
// opened, and anything else (http:, another host, a javascript: URL, an allowed host inside a longer one) answers
// app.linkNotAllowed and opens nothing.
import { contract, ERROR_CODES } from "@ak-studio/contract";
import { ServiceRegistry } from "@ak-studio/runtime";
import { describe, expect, it, vi } from "vitest";
import { LinkService } from "./LinkService";

function serve(openExternal: (url: string) => Promise<void>) {
	const registry = new ServiceRegistry({
		contract: {
			operations: {
				"app.openExternal": contract.operations["app.openExternal"],
			},
			streams: {},
		},
		log: vi.fn(),
	});
	// Served on a one-operation contract: the registrar's type names the app's operations.
	new LinkService({ openExternal }).register(registry as never);
	registry.start();
	return registry;
}

describe("LinkService", () => {
	it("opens an allowed https page with the shell", async () => {
		const openExternal = vi.fn(async () => {});
		const registry = serve(openExternal);
		const url = "https://kernel.yaala.ai/docs/installation";
		expect(await registry.request("app.openExternal", { url })).toEqual({
			ok: true,
			value: {},
		});
		expect(openExternal).toHaveBeenCalledExactlyOnceWith(url);
	});

	it("opens the address as it was judged: the parser's normalised form, never the raw text", async () => {
		const openExternal = vi.fn(async (_url: string) => {});
		const registry = serve(openExternal);
		// A backslash is a path separator in an https URL, and tabs and newlines are dropped: the host judged is
		// kernel.yaala.ai, so that is the address opened, whatever another parser would make of the raw text.
		await registry.request("app.openExternal", {
			url: "https://kernel.yaala.ai\\@evil.example/",
		});
		await registry.request("app.openExternal", {
			url: "https://kernel.ya\tala.ai/docs",
		});
		expect(openExternal.mock.calls).toEqual([
			["https://kernel.yaala.ai/@evil.example/"],
			["https://kernel.yaala.ai/docs"],
		]);
	});

	it("refuses anything else with app.linkNotAllowed, opening nothing", async () => {
		const openExternal = vi.fn(async () => {});
		const registry = serve(openExternal);
		for (const url of [
			"http://kernel.yaala.ai/docs",
			"https://example.com/",
			"javascript:alert(1)",
			"https://kernel.yaala.ai.evil.example/docs",
		]) {
			expect(
				await registry.request("app.openExternal", { url }),
				url,
			).toMatchObject({
				ok: false,
				error: { code: ERROR_CODES.linkNotAllowed },
			});
		}
		expect(openExternal).not.toHaveBeenCalled();
	});

	it("refuses an empty or overlong address as invalid input", async () => {
		const registry = serve(async () => {});
		for (const url of ["", `https://kernel.yaala.ai/${"a".repeat(3000)}`]) {
			expect(await registry.request("app.openExternal", { url })).toMatchObject(
				{ ok: false, error: { code: ERROR_CODES.invalidInput } },
			);
		}
	});

	it("answers a failure when the shell cannot open the page", async () => {
		const registry = serve(async () => {
			throw new Error("no handler");
		});
		expect(
			await registry.request("app.openExternal", {
				url: "https://kernel.yaala.ai/docs",
			}),
		).toMatchObject({ ok: false, error: { code: ERROR_CODES.internal } });
	});
});
