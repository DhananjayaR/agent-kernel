// Project detection and opening on real folders: detectProject over NodeProjectFs on each fixture in ak-studio/fixtures
// (the runtime's tests may not touch the disk), an empty folder, a folder that is gone and one it may not list; then
// `project.open` and `project.recent` through registerServices, as the app serves them, with the recent list in a
// temporary data folder. The fixtures are only read.
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ERROR_CODES, type Job, StudioFailure } from "@ak-studio/contract";
import { detectProject, projectIdOf } from "@ak-studio/runtime";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerServices } from "../services/registerServices";
import { NodeProjectFs } from "./NodeProjectFs";
import { RECENT_PROJECTS_FILE } from "./NodeRecentStore";

const FIXTURES = fileURLToPath(
	new URL("../../../../../fixtures/", import.meta.url),
);

const temporary: string[] = [];
afterEach(() => {
	for (const dir of temporary.splice(0)) {
		chmodSync(dir, 0o700);
		rmSync(dir, { recursive: true, force: true });
	}
});

function tempFolder(): string {
	const dir = mkdtempSync(join(tmpdir(), "ak-studio-project-"));
	temporary.push(dir);
	return dir;
}

async function failureOf(call: Promise<unknown>): Promise<unknown> {
	try {
		await call;
	} catch (err) {
		if (err instanceof StudioFailure) return err.error;
		throw err;
	}
	throw new Error("expected a failure");
}

describe("detectProject on disk", () => {
	it.each([
		["support-triage", { kind: "oak", signal: "dependency" }],
		["older-minor", { kind: "oak", signal: "dependency" }],
		["no-environment", { kind: "oak", signal: "dependency" }],
		["not-oak", { kind: "python" }],
	])("detects the %s fixture", async (name, expected) => {
		expect(
			await detectProject(new NodeProjectFs(join(FIXTURES, name))),
		).toEqual(expected);
	});

	it("answers empty for an empty folder, and other for a folder with only a README", async () => {
		const empty = tempFolder();
		expect(await detectProject(new NodeProjectFs(empty))).toEqual({
			kind: "empty",
		});
		writeFileSync(join(empty, "README.md"), "# notes\n");
		expect(await detectProject(new NodeProjectFs(empty))).toEqual({
			kind: "other",
		});
	});

	it("fails with project.notFound for a folder that is not there, or a file", async () => {
		const base = tempFolder();
		expect(
			await failureOf(detectProject(new NodeProjectFs(join(base, "gone")))),
		).toMatchObject({ code: ERROR_CODES.projectNotFound });
		writeFileSync(join(base, "file.txt"), "x");
		expect(
			await failureOf(detectProject(new NodeProjectFs(join(base, "file.txt")))),
		).toMatchObject({ code: ERROR_CODES.projectNotFound });
	});

	it("skips a top-level link that leads outside the folder, reads nothing outside, and answers by the other signals", async () => {
		const base = tempFolder();
		const outside = join(base, "outside");
		mkdirSync(outside);
		writeFileSync(join(outside, "x.py"), "import agentkernel\n");
		writeFileSync(
			join(outside, "pyproject.toml"),
			'[project]\ndependencies = ["agentkernel>=0.10"]\n',
		);

		// A linked module: the third signal reads the remaining one.
		const modules = join(base, "modules");
		mkdirSync(modules);
		writeFileSync(join(modules, "config.yaml"), "execution: {}\n");
		symlinkSync(join(outside, "x.py"), join(modules, "x.py"));
		writeFileSync(join(modules, "y.py"), "from agentkernel import Agent\n");
		expect(await detectProject(new NodeProjectFs(modules))).toEqual({
			kind: "oak",
			signal: "configAndModule",
		});
		// Only the link: nothing outside is read, so no signal; it is still a Python project.
		rmSync(join(modules, "y.py"));
		expect(await detectProject(new NodeProjectFs(modules))).toEqual({
			kind: "python",
		});

		// A linked pyproject.toml: the second signal answers.
		const linkedPyproject = join(base, "linked-pyproject");
		mkdirSync(linkedPyproject);
		symlinkSync(
			join(outside, "pyproject.toml"),
			join(linkedPyproject, "pyproject.toml"),
		);
		writeFileSync(join(linkedPyproject, "config.yaml"), "execution: {}\n");
		writeFileSync(join(linkedPyproject, "app.py"), "");
		expect(await detectProject(new NodeProjectFs(linkedPyproject))).toEqual({
			kind: "oak",
			signal: "configAndApp",
		});
	});

	it.skipIf(process.getuid?.() === 0)(
		"fails with project.unreadable for a folder it may not list",
		async () => {
			const locked = tempFolder();
			writeFileSync(join(locked, "app.py"), "");
			chmodSync(locked, 0o000);
			expect(
				await failureOf(detectProject(new NodeProjectFs(locked))),
			).toMatchObject({ code: ERROR_CODES.projectUnreadable });
		},
	);
});

describe("project.open and project.recent through registerServices", () => {
	function serve() {
		const data = tempFolder();
		const services = registerServices({
			window: () => null,
			app: {
				version: "1.0.0",
				platform: "linux",
				preferencesFile: join(data, "preferences.json"),
			},
			jobRecordsDir: join(data, "jobs"),
			recentFile: join(data, RECENT_PROJECTS_FILE),
			chooseFolder: async () => undefined,
			log: vi.fn(),
		});
		services.registry.start();
		const open = async (path: string): Promise<Job> => {
			const started = await services.registry.request("project.open", {
				path,
			});
			if (!started.ok) throw new Error(started.error.code);
			const { jobId } = started.value as { jobId: string };
			let job: Job | undefined;
			await vi.waitFor(() => {
				job = services.jobs.list().find((j) => j.id === jobId);
				expect(["succeeded", "failed", "cancelled"]).toContain(job?.state);
			});
			return job as Job;
		};
		return { ...services, open, data };
	}

	it("opens the support-triage fixture, lists it as recent, and reads a recent folder that is gone as missing", async () => {
		const { registry, open, scopes } = serve();
		const root = join(FIXTURES, "support-triage");
		const job = await open(root);
		expect(job.result).toEqual({
			outcome: "opened",
			project: {
				id: await projectIdOf(root),
				root,
				name: "support-triage",
				signal: "dependency",
			},
		});
		expect(scopes.get(await projectIdOf(root))?.fs).toBeInstanceOf(
			NodeProjectFs,
		);

		const copy = join(tempFolder(), "copy");
		mkdirSync(copy);
		writeFileSync(join(copy, "config.yaml"), "execution: {}\n");
		writeFileSync(join(copy, "app.py"), "");
		await open(copy);
		rmSync(copy, { recursive: true });
		expect(await registry.request("project.recent", {})).toMatchObject({
			ok: true,
			value: {
				projects: [
					{ root: copy, name: "copy", missing: true },
					{ root, name: "support-triage", missing: false },
				],
			},
		});
	});

	it("answers notAProject for the not-oak fixture", async () => {
		const { open } = serve();
		expect((await open(join(FIXTURES, "not-oak"))).result).toEqual({
			outcome: "notAProject",
			kind: "python",
		});
	});
});
