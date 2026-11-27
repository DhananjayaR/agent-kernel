// ProjectDialogService: the Project operation that needs Electron, `project.chooseFolder`: the system's folder
// dialog, answering the folder chosen or nothing when it was cancelled (P2-plan Task 8; a command, since it opens a
// window). Registered in registerServices.ts; the browser's mock answers the same operation from its fixture folder
// (apps/renderer/src/shared/bridge/desktopFixtures.ts). No Electron import: index.ts passes the dialog in as a
// function, so the e2e tests answer it through their dialog stub and these tests through a plain function.
import type { HandlerResultOf, Operations } from "@ak-studio/contract";
import type { RequestRegistrar, Service } from "@ak-studio/runtime";

export interface ProjectDialogOptions {
	/** Shows the system's folder dialog; answers the folder's absolute path, or undefined when it was cancelled. */
	chooseFolder: () => Promise<string | undefined>;
}

export class ProjectDialogService implements Service {
	readonly #chooseFolder: () => Promise<string | undefined>;

	constructor(options: ProjectDialogOptions) {
		this.#chooseFolder = options.chooseFolder;
	}

	/** Answers `project.chooseFolder`: the folder chosen, or no `path` when the dialog was cancelled. */
	async chooseFolder(): Promise<
		HandlerResultOf<Operations["project.chooseFolder"]>
	> {
		const path = await this.#chooseFolder();
		return path === undefined ? {} : { path };
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("project.chooseFolder", () => this.chooseFolder());
	}
}
