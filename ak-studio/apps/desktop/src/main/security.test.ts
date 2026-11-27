import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { RELEASE_NOTES_URL } from "@ak-studio/kernel-catalog";
import { INSTALL_HOSTS } from "@ak-studio/runtime";
import type { WebContents } from "electron";
import { describe, expect, it } from "vitest";
import {
	APP_URL,
	allowedExternalLink,
	buildCsp,
	DEV_REACT_PREAMBLE_HASH,
	describeOrigin,
	EXTERNAL_LINK_HOSTS,
	hardenWebContents,
	isExternalLinkAllowed,
	isLoopbackDevServerUrl,
	isNavigationAllowed,
	isRequestAllowed,
	MAX_RECORDED_URLS,
	REFUSED_PACKAGED_SWITCHES,
	RequestGate,
	refusedPackagedSwitch,
	resolveDevServerUrl,
} from "./security";

const DEV = "http://localhost:5173";

describe("buildCsp", () => {
	it("is exactly the P1a policy in production", () => {
		expect(buildCsp()).toBe(
			"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
				"font-src 'self'; connect-src 'self'",
		);
	});

	it("also lets the dev server connect, over HTTP and WebSocket, in development", () => {
		expect(buildCsp(`${DEV}/`)).toBe(
			`default-src 'self'; script-src 'self' ${DEV_REACT_PREAMBLE_HASH}; style-src 'self' 'unsafe-inline'; ` +
				"img-src 'self' data:; font-src 'self'; connect-src 'self' http://localhost:5173 ws://localhost:5173",
		);
	});

	it("allows no inline script hash in production", () => {
		expect(buildCsp()).not.toContain("sha256");
	});

	it("pins the hash of the installed plugin's fast-refresh preamble", async () => {
		const { default: react } = await import("@vitejs/plugin-react");
		const hash = createHash("sha256")
			.update(react.preambleCode.replace("__BASE__", "/"))
			.digest("base64");
		expect(DEV_REACT_PREAMBLE_HASH).toBe(`'sha256-${hash}'`);
	});
});

describe("isRequestAllowed", () => {
	it.each([
		APP_URL,
		"app://studio/assets/index.js",
		"devtools://devtools/bundled/inspector.html",
	])("allows %s", (url) => {
		expect(isRequestAllowed(url)).toBe(true);
	});

	it.each([
		"https://example.com/",
		"http://localhost:5173/",
		"ws://localhost:5173/",
		"file:///etc/passwd",
		"wss://example.com/socket",
		"not a url",
	])("cancels %s in production", (url) => {
		expect(isRequestAllowed(url)).toBe(false);
	});

	it("allows the dev server's HTTP and WebSocket origin in development only", () => {
		expect(isRequestAllowed(`${DEV}/src/main.ts`, DEV)).toBe(true);
		expect(isRequestAllowed("ws://localhost:5173/?token=x", DEV)).toBe(true);
		expect(isRequestAllowed("http://localhost:5174/", DEV)).toBe(false);
		expect(isRequestAllowed("http://127.0.0.1:5173/", DEV)).toBe(false);
		expect(isRequestAllowed("https://example.com/", DEV)).toBe(false);
	});
});

describe("RequestGate", () => {
	it("counts and records only the requests it cancels", () => {
		const gate = new RequestGate();
		expect(gate.shouldCancel(APP_URL)).toBe(false);
		expect(gate.shouldCancel("devtools://devtools/x")).toBe(false);
		expect(gate.cancelledCount).toBe(0);
		expect(gate.shouldCancel("https://example.com/a")).toBe(true);
		expect(gate.shouldCancel("http://example.com/b")).toBe(true);
		expect(gate.cancelledCount).toBe(2);
		expect(gate.cancelledUrls).toEqual([
			"https://example.com/a",
			"http://example.com/b",
		]);
	});

	it("keeps the count exact but only the newest URLs", () => {
		const gate = new RequestGate();
		const total = MAX_RECORDED_URLS + 25;
		for (let i = 0; i < total; i++)
			gate.shouldCancel(`https://example.com/${i}`);
		expect(gate.cancelledCount).toBe(total);
		expect(gate.cancelledUrls).toHaveLength(MAX_RECORDED_URLS);
		expect(gate.cancelledUrls[0]).toBe("https://example.com/25");
		expect(gate.cancelledUrls.at(-1)).toBe(`https://example.com/${total - 1}`);
	});
});

describe("describeOrigin", () => {
	it("keeps only scheme and host", () => {
		expect(
			describeOrigin("https://user:pw@example.com:8443/p?q=secret#h"),
		).toBe("https://example.com:8443");
		expect(describeOrigin("file:///etc/passwd")).toBe("file:");
		expect(describeOrigin("data:text/plain,secret")).toBe("data:");
		expect(describeOrigin("not a url")).toBe("<invalid url>");
	});
});

describe("isLoopbackDevServerUrl / resolveDevServerUrl", () => {
	it.each([
		"http://localhost:5173",
		"http://localhost:5173/",
		"http://127.0.0.1:5173/",
		"http://[::1]:5173/",
		"https://localhost:5173/",
	])("accepts %s", (url) => {
		expect(isLoopbackDevServerUrl(url)).toBe(true);
		expect(resolveDevServerUrl(false, url)).toBe(url);
	});

	it.each([
		"https://example.com/",
		"http://192.168.1.10:5173/",
		"http://localhost.example.com:5173/",
		"http://127.0.0.2:5173/",
		"file:///tmp/index.html",
		"ws://localhost:5173/",
		"not a url",
	])("refuses %s", (url) => {
		expect(isLoopbackDevServerUrl(url)).toBe(false);
		expect(() => resolveDevServerUrl(false, url)).toThrow(
			/ELECTRON_RENDERER_URL must be/,
		);
	});

	it("ignores the variable in packaged builds and when unset or empty", () => {
		expect(resolveDevServerUrl(true, "https://example.com/")).toBeUndefined();
		expect(resolveDevServerUrl(true, "http://localhost:5173")).toBeUndefined();
		expect(resolveDevServerUrl(false, undefined)).toBeUndefined();
		expect(resolveDevServerUrl(false, "")).toBeUndefined();
	});
});

describe("refusedPackagedSwitch", () => {
	const only =
		(...present: string[]) =>
		(name: string) =>
			present.includes(name);

	it("refuses each remote-debugging switch in a packaged build", () => {
		expect(REFUSED_PACKAGED_SWITCHES).toEqual([
			"remote-debugging-port",
			"remote-debugging-pipe",
		]);
		for (const name of REFUSED_PACKAGED_SWITCHES) {
			expect(refusedPackagedSwitch(true, only(name))).toBe(name);
		}
		expect(
			refusedPackagedSwitch(
				true,
				only("remote-debugging-pipe", "remote-debugging-port"),
			),
		).toBe("remote-debugging-port");
	});

	it("accepts a packaged build without them", () => {
		expect(refusedPackagedSwitch(true, only())).toBeUndefined();
		expect(
			refusedPackagedSwitch(true, only("user-data-dir", "inspect")),
		).toBeUndefined();
	});

	it("never refuses in an unpackaged build (Playwright drives those)", () => {
		expect(
			refusedPackagedSwitch(
				false,
				only("remote-debugging-port", "remote-debugging-pipe"),
			),
		).toBeUndefined();
	});
});

describe("isNavigationAllowed", () => {
	it.each([
		APP_URL,
		"app://studio/other",
		"https://example.com/",
		"http://localhost:5173/",
		"file:///x",
	])("refuses %s in production", (url) => {
		expect(isNavigationAllowed(url)).toBe(false);
	});

	it("allows only the dev server's own origin in development (Vite full reload)", () => {
		expect(isNavigationAllowed(`${DEV}/`, DEV)).toBe(true);
		expect(isNavigationAllowed(`${DEV}/index.html?t=1`, DEV)).toBe(true);
		expect(isNavigationAllowed("http://localhost:5174/", DEV)).toBe(false);
		expect(isNavigationAllowed("https://example.com/", DEV)).toBe(false);
		expect(isNavigationAllowed(APP_URL, DEV)).toBe(false);
		expect(isNavigationAllowed("not a url", DEV)).toBe(false);
	});
});

describe("hardenWebContents", () => {
	function fakeContents(devServerUrl?: string) {
		const emitter = new EventEmitter();
		let openHandler: ((d: { url: string }) => { action: string }) | undefined;
		const contents = Object.assign(emitter, {
			setWindowOpenHandler(h: typeof openHandler) {
				openHandler = h;
			},
		});
		hardenWebContents(contents as unknown as WebContents, devServerUrl);
		const prevented = (eventName: string, url: string): boolean => {
			let result = false;
			emitter.emit(eventName, {
				url,
				preventDefault: () => {
					result = true;
				},
			});
			return result;
		};
		return { prevented, open: (url: string) => openHandler?.({ url }) };
	}

	it.each([
		"will-navigate",
		"will-frame-navigate",
		"will-redirect",
		"will-attach-webview",
	])("prevents %s, whatever the target, in production", (eventName) => {
		const { prevented } = fakeContents();
		for (const url of [APP_URL, "https://example.com/", "file:///x"]) {
			expect(prevented(eventName, url)).toBe(true);
		}
	});

	it("lets the page navigate within the dev server only, in development", () => {
		const { prevented } = fakeContents(DEV);
		for (const eventName of ["will-navigate", "will-frame-navigate"]) {
			expect(prevented(eventName, `${DEV}/`)).toBe(false);
			expect(prevented(eventName, "https://example.com/")).toBe(true);
		}
		expect(prevented("will-redirect", `${DEV}/`)).toBe(true);
		expect(prevented("will-attach-webview", `${DEV}/`)).toBe(true);
	});

	it("denies every new window", () => {
		const { open } = fakeContents(DEV);
		expect(open("https://example.com/")).toEqual({ action: "deny" });
		expect(open(APP_URL)).toEqual({ action: "deny" });
		expect(open(`${DEV}/`)).toEqual({ action: "deny" });
	});
});

describe("isExternalLinkAllowed (app.openExternal, P2 Task 9)", () => {
	it("allows an https page on the OAK docs, the release notes and every install host", () => {
		expect(
			isExternalLinkAllowed("https://kernel.yaala.ai/docs/installation"),
		).toBe(true);
		expect(
			isExternalLinkAllowed(
				"https://github.com/yaalalabs/agent-kernel/blob/develop/CHANGELOG.md",
			),
		).toBe(true);
		expect(
			isExternalLinkAllowed(
				"https://github.com/yaalalabs/agent-kernel/releases",
			),
		).toBe(true);
		for (const host of INSTALL_HOSTS) {
			expect(isExternalLinkAllowed(`https://${host}/install`), host).toBe(true);
		}
	});

	it("allows the release notes page the status bar's version popover and below-floor banner open (P2 Task 15)", () => {
		expect(allowedExternalLink(RELEASE_NOTES_URL)).toBe(RELEASE_NOTES_URL);
	});

	it("takes the install hosts from the toolchain's list, not a copy", () => {
		for (const host of INSTALL_HOSTS)
			expect(EXTERNAL_LINK_HOSTS).toContain(host);
	});

	it("refuses http:, another host, a javascript: URL and an allowed host inside a longer name", () => {
		for (const url of [
			"http://kernel.yaala.ai/docs",
			"https://example.com/",
			"javascript:alert(1)",
			"https://kernel.yaala.ai.evil.example/docs",
			"https://evil-kernel.yaala.ai/docs",
			"https://evilkernel.yaala.ai/",
			"https://docs.astral.sh.evil.example/uv",
			"https://user@evil.example/kernel.yaala.ai",
			"file:///etc/passwd",
			"https://kernel.yaala.ai:8443/docs",
			"not a url",
			"",
		]) {
			expect(isExternalLinkAllowed(url), url).toBe(false);
		}
	});

	it("allows github.com only under the OAK repository", () => {
		expect(isExternalLinkAllowed("https://github.com/someone/else")).toBe(
			false,
		);
		expect(
			isExternalLinkAllowed("https://github.com/yaalalabs/agent-kernel-evil"),
		).toBe(false);
		expect(isExternalLinkAllowed("https://github.com/")).toBe(false);
	});
});
