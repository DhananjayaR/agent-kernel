// The renderer's one entry point to the bridge. It picks the IPC transport when the preload exposed
// `window.studio` (the Electron app), and the mock transport in a plain browser. Served from `app:` without
// `window.studio` (the preload failed), it never falls back to fixtures: every call fails with
// `bridge.unavailable`, so the app shows an error instead of fake data. The mock (a whole ServiceRegistry, the
// runtime's services and the fixture project) is loaded with `import()` only in the browser's branch, so the app's
// production renderer never loads it (P1b final review, minor 3); `getTransport` stays synchronous, answering a
// transport that defers to the mock until it has loaded.
import {
	ERROR_CODES,
	type StudioBridge,
	type StudioError,
	StudioFailure,
	type Transport,
} from "@ak-studio/contract";
import { createIpcTransport, logStreamError } from "./ipcTransport";

export type { StudioError, Transport } from "@ak-studio/contract";
export { isStudioFailure, StudioFailure } from "@ak-studio/contract";

export type TransportKind = "ipc" | "mock" | "unavailable";

/** The error every call gets when the app's own page has no bridge. */
export const BRIDGE_MISSING_ERROR: StudioError = {
	code: ERROR_CODES.unavailable,
	message: "The app's bridge is not available.",
	detail:
		"window.studio is missing on the app's own page (the preload did not load)",
};

/** A transport whose every request rejects, and every stream fails, with `error`. */
export function createUnavailableTransport(error: StudioError): Transport {
	return {
		request: () => Promise.reject(new StudioFailure(error)),
		subscribe: (name, _input, _onEvent, onError) => {
			logStreamError(name, error);
			onError?.(error);
			return () => {};
		},
	};
}

/** The error every call gets when the mock transport could not be loaded (`detail`: why). */
function mockLoadError(err: unknown): StudioError {
	return {
		code: ERROR_CODES.unavailable,
		message: "The app's bridge is not available.",
		detail: `the mock transport did not load: ${err instanceof Error ? err.message : String(err)}`,
	};
}

/**
 * A transport that loads another with `load` (once, at once) and forwards to it: requests after the load, in the
 * order they were made; a subscription opens once loaded, and its unsubscribe, called before that, means it never
 * opens. If the load fails, every request rejects and every subscription fails with `bridge.unavailable`.
 */
export function createDeferredTransport(
	load: () => Promise<Transport>,
): Transport {
	const ready = load().then(
		(transport) => ({ ok: true as const, transport }),
		(err: unknown) => ({ ok: false as const, error: mockLoadError(err) }),
	);
	return {
		request: (name, input) =>
			ready.then((loaded) =>
				loaded.ok
					? loaded.transport.request(name, input)
					: Promise.reject(new StudioFailure(loaded.error)),
			),
		subscribe: (name, input, onEvent, onError) => {
			let stopped = false;
			let stop: (() => void) | undefined;
			void ready.then((loaded) => {
				if (stopped) return;
				if (loaded.ok) {
					stop = loaded.transport.subscribe(name, input, onEvent, onError);
				} else {
					logStreamError(name, loaded.error);
					onError?.(loaded.error);
				}
			});
			return () => {
				stopped = true;
				stop?.();
			};
		},
	};
}

function isStudioBridge(value: unknown): value is StudioBridge {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as StudioBridge).request === "function" &&
		typeof (value as StudioBridge).subscribe === "function"
	);
}

/** `window.studio` if the preload exposed it, else undefined (also outside a browser, as in unit tests). */
export function readStudioGlobal(): StudioBridge | undefined {
	const studio = typeof window === "undefined" ? undefined : window.studio;
	return isStudioBridge(studio) ? studio : undefined;
}

/** Whether the page is served from the app's own `app:` protocol (the Electron app, not a browser). */
export function isServedFromApp(): boolean {
	return typeof location !== "undefined" && location.protocol === "app:";
}

/**
 * The transport for a given `window.studio`: IPC when it is present; when it is absent, the mock in a browser,
 * or the unavailable transport on the app's own page (`servedFromApp`).
 */
export function selectTransport(
	studio: StudioBridge | undefined,
	servedFromApp = false,
): { kind: TransportKind; transport: Transport } {
	if (studio) return { kind: "ipc", transport: createIpcTransport(studio) };
	if (servedFromApp) {
		return {
			kind: "unavailable",
			transport: createUnavailableTransport(BRIDGE_MISSING_ERROR),
		};
	}
	return {
		kind: "mock",
		transport: createDeferredTransport(() =>
			import("./mockTransport").then((mock) => mock.createMockTransport()),
		),
	};
}

let current: { kind: TransportKind; transport: Transport } | undefined;

function selected(): { kind: TransportKind; transport: Transport } {
	current ??= selectTransport(readStudioGlobal(), isServedFromApp());
	return current;
}

/** The app's transport, chosen once on first use. */
export function getTransport(): Transport {
	return selected().transport;
}

/** Which transport `getTransport` returns. */
export function getTransportKind(): TransportKind {
	return selected().kind;
}

/** For tests and Storybook: use `transport` from now on (`undefined` chooses again on next use). */
export function setTransport(
	transport: Transport | undefined,
	kind: TransportKind = "mock",
): void {
	current = transport ? { kind, transport } : undefined;
}
