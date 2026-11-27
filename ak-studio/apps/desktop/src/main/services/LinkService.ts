// LinkService: `app.openExternal`, the one way the window opens a link (P2-plan Task 9; P2 spec 2.5's `openDocs`).
// The window opens none itself (security.ts denies window-open and navigation), so a docs link or an install link
// asks the main process, which opens only an https page on the fixed host list (`isExternalLinkAllowed`,
// security.ts) and answers `app.linkNotAllowed` for anything else, opening nothing. A desktop-only service: the
// shell's opener is Electron's. No Electron import: index.ts passes `shell.openExternal` in as a function, and these
// tests a plain one. The browser's mock records the address instead (desktopFixtures.ts).
//
// Generated with `pnpm new:operation app open-external --shape command --desktop --shared`, which put the handler in
// AppService (the `app` domain's desktop service); it lives here instead, beside ProjectDialogService, so AppService
// keeps to the app's identity and preferences and the opener is injected into a class of its own.
import {
	ERROR_CODES,
	type HandlerInputOf,
	type HandlerResultOf,
	type Operations,
	StudioFailure,
} from "@ak-studio/contract";
import type { RequestRegistrar, Service } from "@ak-studio/runtime";
import { allowedExternalLink } from "../security";
import { serviceStrings } from "../strings";

export interface LinkServiceOptions {
	/** Opens an address in the person's browser (Electron's `shell.openExternal`). */
	openExternal: (url: string) => Promise<void>;
}

export class LinkService implements Service {
	readonly #openExternal: (url: string) => Promise<void>;

	constructor(options: LinkServiceOptions) {
		this.#openExternal = options.openExternal;
	}

	/** Answers `app.openExternal`: opens an allowed page (as parsed), or refuses with `app.linkNotAllowed`. */
	async openExternal({
		url,
	}: HandlerInputOf<Operations["app.openExternal"]>): Promise<
		HandlerResultOf<Operations["app.openExternal"]>
	> {
		// The parsed form that was judged is the one opened (security.ts, allowedExternalLink).
		const allowed = allowedExternalLink(url);
		if (allowed === undefined) {
			throw new StudioFailure({
				code: ERROR_CODES.linkNotAllowed,
				message: serviceStrings.linkNotAllowed,
			});
		}
		await this.#openExternal(allowed);
		return {};
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("app.openExternal", (input) => this.openExternal(input));
	}
}
