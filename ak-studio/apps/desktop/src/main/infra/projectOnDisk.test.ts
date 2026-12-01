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
import { registerServices, type Services } from "../services/registerServices";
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
	// Each test's services are closed after it, before its folders are deleted: a project left open keeps its
	// watch, and deleting a watched folder starts a kernel.resolve job (job records written, a probe tried) that
	// would run into the next test.
	const served: Services[] = [];
	afterEach(async () => {
		for (const services of served.splice(0)) {
			const current = await services.registry.request("project.current", {});
			const open = current.ok
				? (current.value as { project?: { id: string } }).project
				: undefined;
			if (open)
				await services.registry.request("project.close", {
					projectId: open.id,
				});
			await Promise.all(
				services.jobs.list().map((job) => services.jobs.ended(job.id)),
			);
		}
	});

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
			openExternal: async () => {},
			confirmClose: async () => "close" as const,
			log: vi.fn(),
		});
		services.registry.start();
		served.push(services);
		const open = async (path: string): Promise<Job> => {
			const started = await services.registry.request("project.open", {
				path,
			});
			if (!started.ok) throw new Error(started.error.code);
			const { jobId } = started.value as { jobId: string };
			// Awaited to its end, not polled: the job does real disk work (its record and the recent list are
			// flushed to disk, a probe is tried), which under load can outlast a polling wait's 1 s.
			await services.jobs.ended(jobId);
			const job = services.jobs.list().find((j) => j.id === jobId);
			expect(job?.state).toMatch(/^(succeeded|failed|cancelled)$/);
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
		expect(scopes.get(await projectIdOf(root))?.fs.root).toBe(root);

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

	it.each([
		// No fixture holds a .venv: the interpreter is not there, so uv.lock or the constraint answers.
		[
			"support-triage",
			{ source: "lock", version: "0.10.2", support: "supported" },
			false,
		],
		[
			"older-minor",
			{ source: "lock", version: "0.9.3", support: "belowFloor" },
			true,
		],
		[
			"no-environment",
			{ source: "constraint", version: "0.10.0", constraint: ">=0.10" },
			false,
		],
	] as const)(
		"finds the %s fixture's OAK version on open (P2 Task 9)",
		async (name, version, readOnly) => {
			const { registry, open, scopes } = serve();
			const root = join(FIXTURES, name);
			expect((await open(root)).state).toBe("succeeded");
			const id = await projectIdOf(root);
			expect(
				await registry.request("kernel.version", { projectId: id }),
			).toMatchObject({
				ok: true,
				value: {
					version: { state: "resolved", ...version },
					pythonEnvironment: "none",
				},
			});
			expect(scopes.require(id).readOnly).toBe(readOnly);
			expect(
				await registry.request("commands.list", { projectId: id }),
			).toMatchObject({
				ok: true,
				value: {
					records: [
						{
							executable: join(root, ".venv/bin/python"),
							args: ["-I", "-c", expect.any(String)],
							cwd: root,
						},
					],
				},
			});
		},
	);

	it.runIf(process.platform !== "win32")(
		"runs the project's own .venv/bin/python, a real process, and takes its answer (P2 Task 9)",
		async () => {
			const { registry, open } = serve();
			const root = join(tempFolder(), "with-env");
			mkdirSync(join(root, ".venv/bin"), { recursive: true });
			writeFileSync(
				join(root, "pyproject.toml"),
				'[project]\nname = "with-env"\ndependencies = ["agentkernel[openai]>=0.10"]\n',
			);
			// A stub interpreter: it checks it was run isolated with a script, and prints the probe's answer.
			const python = join(root, ".venv/bin/python");
			writeFileSync(
				python,
				`#!/bin/sh\n[ "$1" = "-I" ] && [ "$2" = "-c" ] || exit 3\necho '{"version": "0.10.2", "python": "3.12.8", "frameworks": ["openai"]}'\n`,
			);
			chmodSync(python, 0o755);
			expect((await open(root)).state).toBe("succeeded");
			expect(
				await registry.request("kernel.version", {
					projectId: await projectIdOf(root),
				}),
			).toMatchObject({
				ok: true,
				value: {
					version: {
						source: "environment",
						version: "0.10.2",
						installed: true,
					},
					pythonEnvironment: "ready",
					pythonVersion: "3.12.8",
					frameworks: ["openai"],
				},
			});
			expect(await registry.request("project.recent", {})).toMatchObject({
				ok: true,
				value: {
					projects: [{ root, version: "0.10.2", frameworks: ["openai"] }],
				},
			});
		},
	);

	it("refuses a write into a read-only project (below the floor), and still reads it", async () => {
		const { open, scopes } = serve();
		const root = join(tempFolder(), "old");
		mkdirSync(root);
		writeFileSync(
			join(root, "pyproject.toml"),
			'[project]\nname = "old"\ndependencies = ["agentkernel==0.9.3"]\n',
		);
		await open(root);
		const scope = scopes.require(await projectIdOf(root));
		expect(scope.readOnly).toBe(true);
		const { revision } = await scope.fs.read("pyproject.toml");
		expect(
			await failureOf(scope.fs.write("pyproject.toml", "", revision)),
		).toMatchObject({ code: ERROR_CODES.projectReadOnly });
	});

	it("answers notAProject for the not-oak fixture", async () => {
		const { open } = serve();
		expect((await open(join(FIXTURES, "not-oak"))).result).toEqual({
			outcome: "notAProject",
			kind: "python",
		});
	});
});
