// Fixture answers for the operations of desktop-only feature services (apps/desktop/src/main/services, the ones
// that need Node or Electron): the browser's mock transport serves these in their place, so it serves every
// operation the app serves (P1b-plan ruling 9). `pnpm new:operation --desktop` adds an answer here with each
// operation; the answer is fixture data, never a call to Node. A project-scoped one checks the mock's project
// scopes, as the desktop service does. `app.*` and `window.*` keep theirs in mockTransport.ts.
import type {
	HandlerInputOf,
	HandlerResultOf,
	OperationName,
	Operations,
} from "@ak-studio/contract";
import type { ProjectScopes } from "@ak-studio/runtime";
import { MOCK_PROJECT_ROOT } from "./fixtures";

/** What a fixture answer may use from the mock: its project scopes, and where it records the links it was asked to open. */
export interface FixtureDeps {
	scopes: ProjectScopes;
	/** `app.openExternal`'s record (MockBackend.openedLinks). */
	openedLinks: string[];
}

/** A fixture answer for some operations, typed from the contract. */
export type FixtureHandlers = {
	[N in OperationName]?: (
		input: HandlerInputOf<Operations[N]>,
		deps: FixtureDeps,
	) => HandlerResultOf<Operations[N]> | Promise<HandlerResultOf<Operations[N]>>;
};

export const desktopFixtureHandlers: FixtureHandlers = {
	// The folder dialog: the mock's fixture project, as if the person chose it.
	"project.chooseFolder": () => ({ path: MOCK_PROJECT_ROOT }),
	// The link opener: the mock records the address and opens nothing. It does not check the desktop's host list
	// (security.ts, which the renderer cannot import): a refused link is proved in LinkService's tests.
	"app.openExternal": ({ url }, { openedLinks }) => {
		openedLinks.push(url);
		return {};
	},
};
