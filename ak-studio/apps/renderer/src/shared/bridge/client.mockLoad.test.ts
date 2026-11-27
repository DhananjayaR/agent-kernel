// The production renderer does not carry the mock (P1b final review, minor 3): client.ts loads mockTransport with
// `import()`, only in the branch with no `window.studio`. Here the module is replaced by a factory that notes when
// it is loaded, so the tests see that the app's branch (IPC) never loads it, that the browser's branch loads it
// once, and that the deferring transport forwards requests in order and opens (or never opens) subscriptions.
import {
	DEFAULT_SHELL_LAYOUT,
	ERROR_CODES,
	type StudioBridge,
	type Transport,
} from "@ak-studio/contract";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createDeferredTransport,
	StudioFailure,
	selectTransport,
} from "./client";

const loaded = vi.hoisted(() => ({
	count: 0,
	transport: undefined as unknown,
}));

vi.mock("./mockTransport", () => {
	loaded.count += 1;
	return { createMockTransport: () => loaded.transport };
});

const info = {
	version: "1.0.0",
	platform: "browser",
	theme: "dark",
	layout: DEFAULT_SHELL_LAYOUT,
} as const;

function fakeTransport() {
	const stops: ReturnType<typeof vi.fn>[] = [];
	const transport = {
		request: vi.fn(async (name: string) => ({ name })),
		subscribe: vi.fn(
			(_name: string, _input: unknown, onEvent: (event: unknown) => void) => {
				onEvent({ first: true });
				const stop = vi.fn();
				stops.push(stop);
				return stop;
			},
		),
	};
	return {
		transport: transport as unknown as Transport,
		stops,
		raw: transport,
	};
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("loading the mock transport", () => {
	it("never loads the mock module in the app's branch (window.studio present), nor on the app's own page", async () => {
		const studio: StudioBridge = {
			request: vi.fn(async () => ({ ok: true, value: info })),
			subscribe: vi.fn(() => () => {}),
		};
		const ipc = selectTransport(studio);
		expect(ipc.kind).toBe("ipc");
		await ipc.transport.request("app.info", {});
		expect(selectTransport(undefined, true).kind).toBe("unavailable");
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(loaded.count).toBe(0);
	});

	it("loads it in the browser's branch and forwards requests once it has loaded", async () => {
		const { transport, raw } = fakeTransport();
		loaded.transport = transport;
		const mock = selectTransport(undefined);
		expect(mock.kind).toBe("mock");
		await expect(mock.transport.request("app.info", {})).resolves.toEqual({
			name: "app.info",
		});
		expect(loaded.count).toBe(1);
		expect(raw.request).toHaveBeenCalledWith("app.info", {});
	});
});

describe("createDeferredTransport", () => {
	it("loads once, and forwards requests made before the load in the order they were made", async () => {
		const { transport, raw } = fakeTransport();
		const load = deferred<Transport>();
		const loader = vi.fn(() => load.promise);
		const lazy = createDeferredTransport(loader);
		const first = lazy.request("app.info", {});
		const second = lazy.request("jobs.list", {});
		expect(raw.request).not.toHaveBeenCalled();
		load.resolve(transport);
		await expect(first).resolves.toEqual({ name: "app.info" });
		await expect(second).resolves.toEqual({ name: "jobs.list" });
		expect(raw.request.mock.calls.map((call) => call[0])).toEqual([
			"app.info",
			"jobs.list",
		]);
		await lazy.request("app.info", {});
		expect(loader).toHaveBeenCalledOnce();
	});

	it("opens a subscription once loaded, and its unsubscribe stops it", async () => {
		const { transport, stops } = fakeTransport();
		const load = deferred<Transport>();
		const lazy = createDeferredTransport(() => load.promise);
		const onEvent = vi.fn();
		const stop = lazy.subscribe("events", {}, onEvent);
		expect(onEvent).not.toHaveBeenCalled();
		load.resolve(transport);
		await vi.waitFor(() =>
			expect(onEvent).toHaveBeenCalledWith({ first: true }),
		);
		stop();
		expect(stops[0]).toHaveBeenCalledOnce();
	});

	it("never opens a subscription unsubscribed before the load completes", async () => {
		const { transport, raw } = fakeTransport();
		const load = deferred<Transport>();
		const lazy = createDeferredTransport(() => load.promise);
		const onEvent = vi.fn();
		const stop = lazy.subscribe("events", {}, onEvent);
		stop();
		load.resolve(transport);
		await lazy.request("app.info", {});
		expect(raw.subscribe).not.toHaveBeenCalled();
		expect(onEvent).not.toHaveBeenCalled();
	});

	it("fails requests and subscriptions with bridge.unavailable when the load fails", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const lazy = createDeferredTransport(() =>
			Promise.reject(new Error("chunk failed")),
		);
		const err = await lazy.request("app.info", {}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(StudioFailure);
		expect((err as StudioFailure).error).toMatchObject({
			code: ERROR_CODES.unavailable,
			detail: expect.stringContaining("chunk failed"),
		});
		const onError = vi.fn();
		lazy.subscribe("events", {}, () => {}, onError);
		await vi.waitFor(() =>
			expect(onError).toHaveBeenCalledWith(
				expect.objectContaining({ code: ERROR_CODES.unavailable }),
			),
		);
	});
});
