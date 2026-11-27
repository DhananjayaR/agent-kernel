// Tests of the port fakes, which later tasks and the browser's mock transport build on: FakeProjectFs keeps
// every path inside the project, refuses a stale write, lists folders and can be told a path is unreadable;
// FakeProcessLauncher replays a script and honours its signal; FakeClock moves only when told; the others record
// and replay what they are given.
import { ERROR_CODES, Revision, StudioFailure } from "@ak-studio/contract";
import { describe, expect, it, vi } from "vitest";
import {
	FakeClock,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	fakeRevision,
	InMemoryJobRecordStore,
} from "./fakes";
import { FileChangedOnDiskFailure, UnreadablePathError } from "./projectFs";

async function failure(promise: Promise<unknown>): Promise<StudioFailure> {
	try {
		await promise;
	} catch (err) {
		if (err instanceof StudioFailure) return err;
		throw err;
	}
	throw new Error("expected a StudioFailure");
}

describe("fakeRevision", () => {
	it("is a content hash in the contract's Revision format", () => {
		const a = fakeRevision("hello");
		expect(Revision.safeParse(a).success).toBe(true);
		expect(fakeRevision("hello")).toBe(a);
		expect(fakeRevision("hello!")).not.toBe(a);
		expect(Revision.safeParse(fakeRevision("")).success).toBe(true);
	});
});

describe("FakeProjectFs", () => {
	const root = "/work/p1";
	const fs = () => new FakeProjectFs(root, { "notes/a.md": "# A\n" });

	it("refuses a relative root (a bug in the caller)", () => {
		for (const bad of ["work/p1", "./p1", ""]) {
			expect(() => new FakeProjectFs(bad), bad).toThrow(/absolute/);
		}
		expect(() => new FakeProjectFs("C:\\work\\p1")).not.toThrow();
	});

	it("reads a file by a relative path or an absolute path inside the root, with its revision", async () => {
		const files = fs();
		const read = await files.read("notes/a.md");
		expect(read).toEqual({ content: "# A\n", revision: fakeRevision("# A\n") });
		await expect(files.read(`${root}/notes/a.md`)).resolves.toEqual(read);
		await expect(files.read("./notes/../notes/a.md")).resolves.toEqual(read);
	});

	it("refuses ../ paths and absolute paths outside the root with file.outsideProject", async () => {
		const files = fs();
		for (const path of [
			"../x",
			"notes/../../x",
			"/etc/passwd",
			"/work/p1-other/a.md",
			"/work",
		]) {
			const err = await failure(files.read(path));
			expect(err.error.code, path).toBe(ERROR_CODES.fileOutsideProject);
			const writeErr = await failure(files.write(path, "x", null));
			expect(writeErr.error.code, path).toBe(ERROR_CODES.fileOutsideProject);
		}
		expect(files.snapshot()).toEqual({ "notes/a.md": "# A\n" });
	});

	it("answers file.notFound for a missing file", async () => {
		const err = await failure(fs().read("missing.md"));
		expect(err.error).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "missing.md",
		});
	});

	it("writes when the base revision is current, and answers the new revision", async () => {
		const files = fs();
		const { revision } = await files.read("notes/a.md");
		await expect(files.write("notes/a.md", "# B\n", revision)).resolves.toEqual(
			{
				revision: fakeRevision("# B\n"),
			},
		);
		await expect(files.read("notes/a.md")).resolves.toMatchObject({
			content: "# B\n",
		});
	});

	it("refuses a stale base revision with file.changedOnDisk, carrying the new content", async () => {
		const files = fs();
		const { revision } = await files.read("notes/a.md");
		files.setFile("notes/a.md", "# Changed elsewhere\n");
		const err = await failure(files.write("notes/a.md", "# Mine\n", revision));
		expect(err).toBeInstanceOf(FileChangedOnDiskFailure);
		expect(err.error).toMatchObject({
			code: ERROR_CODES.fileChangedOnDisk,
			file: "notes/a.md",
		});
		expect((err as FileChangedOnDiskFailure).current).toEqual({
			content: "# Changed elsewhere\n",
			revision: fakeRevision("# Changed elsewhere\n"),
		});
		expect(files.snapshot()["notes/a.md"]).toBe("# Changed elsewhere\n");
	});

	it("creates a file only with a null base, and refuses a null base over an existing file", async () => {
		const files = fs();
		await expect(files.write("new.md", "n", null)).resolves.toEqual({
			revision: fakeRevision("n"),
		});
		const err = await failure(files.write("notes/a.md", "x", null));
		expect(err.error.code).toBe(ERROR_CODES.fileChangedOnDisk);
		const gone = await failure(
			files.write("missing.md", "x", fakeRevision("old")),
		);
		expect(gone.error.code).toBe(ERROR_CODES.fileNotFound);
	});

	it("refuses a write onto a folder and a write under a file with file.notFound, as a real folder does", async () => {
		const files = fs();
		const onFolder = await failure(files.write("notes", "x", null));
		expect(onFolder.error).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "notes",
		});
		const underFile = await failure(files.write("notes/a.md/b.md", "x", null));
		expect(underFile.error).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "notes/a.md/b.md",
		});
		expect(files.snapshot()).toEqual({ "notes/a.md": "# A\n" });
	});

	it('lists a folder\'s files and folders by name, the root by "", "." or its absolute path', async () => {
		const files = new FakeProjectFs(root, {
			"pyproject.toml": "[project]\n",
			"src/app.py": "",
			"src/lib/util.py": "",
			"README.md": "",
		});
		const top = [
			{ name: "README.md", kind: "file" },
			{ name: "pyproject.toml", kind: "file" },
			{ name: "src", kind: "folder" },
		];
		await expect(files.list("")).resolves.toEqual(top);
		await expect(files.list(".")).resolves.toEqual(top);
		await expect(files.list(root)).resolves.toEqual(top);
		await expect(files.list("src")).resolves.toEqual([
			{ name: "app.py", kind: "file" },
			{ name: "lib", kind: "folder" },
		]);
		await expect(new FakeProjectFs(root).list(".")).resolves.toEqual([]);
	});

	it("refuses to list a missing folder or a file (file.notFound), or a path outside the root", async () => {
		const files = fs();
		expect((await failure(files.list("missing"))).error.code).toBe(
			ERROR_CODES.fileNotFound,
		);
		expect((await failure(files.list("notes/a.md"))).error.code).toBe(
			ERROR_CODES.fileNotFound,
		);
		expect((await failure(files.list("../x"))).error.code).toBe(
			ERROR_CODES.fileOutsideProject,
		);
	});

	it("answers whether a file or a folder exists, the root included", async () => {
		const files = fs();
		await expect(files.exists("notes/a.md")).resolves.toBe(true);
		await expect(files.exists("notes")).resolves.toBe(true);
		await expect(files.exists(`${root}/notes`)).resolves.toBe(true);
		await expect(files.exists(".")).resolves.toBe(true);
		await expect(files.exists("notes/b.md")).resolves.toBe(false);
		await expect(files.exists("note")).resolves.toBe(false);
		expect((await failure(files.exists("/etc/passwd"))).error.code).toBe(
			ERROR_CODES.fileOutsideProject,
		);
	});

	it("refuses to read or list a path it was told is unreadable, or anything under it", async () => {
		const files = new FakeProjectFs(root, {
			"secret/a.md": "a",
			"open.md": "o",
		});
		files.setUnreadable("secret");
		await expect(files.list("secret")).rejects.toBeInstanceOf(
			UnreadablePathError,
		);
		await expect(files.read("secret/a.md")).rejects.toMatchObject({
			path: "secret/a.md",
		});
		await expect(files.read("open.md")).resolves.toMatchObject({
			content: "o",
		});
		await expect(files.exists("secret")).resolves.toBe(true);
		files.setUnreadable(".");
		await expect(files.list("")).rejects.toBeInstanceOf(UnreadablePathError);
	});
});

describe("FakeProcessLauncher", () => {
	const request = (signal = new AbortController().signal) => ({
		executable: "oak",
		args: ["--version"],
		cwd: "/work/p1",
		signal,
	});

	it("records each launch, replays its scripted output and answers the exit code", async () => {
		const launcher = new FakeProcessLauncher(() => ({
			output: [
				["stdout", "hello\n"],
				["stderr", "warn\n"],
			],
			exitCode: 3,
		}));
		const output: string[] = [];
		const result = await launcher.launch({
			...request(),
			onOutput: (channel, text) => output.push(`${channel}:${text}`),
		});
		expect(result).toEqual({ exitCode: 3, durationMs: 0 });
		expect(output).toEqual(["stdout:hello\n", "stderr:warn\n"]);
		expect(launcher.calls).toEqual([
			expect.objectContaining({ executable: "oak", args: ["--version"] }),
		]);
	});

	it("exits 0 with no output by default, and answers notFound for a missing executable", async () => {
		await expect(new FakeProcessLauncher().launch(request())).resolves.toEqual({
			exitCode: 0,
			durationMs: 0,
		});
		const onOutput = vi.fn();
		const missing = new FakeProcessLauncher(() => ({
			notFound: true,
			output: [["stdout", "never\n"]],
		}));
		await expect(missing.launch({ ...request(), onOutput })).resolves.toEqual({
			exitCode: null,
			durationMs: 0,
			notFound: true,
		});
		expect(onOutput).not.toHaveBeenCalled();
	});

	it("answers a null exit code at once, writing nothing, when the signal has already aborted", async () => {
		const script = vi.fn(() => ({ output: [["stdout", "x"]] as const }));
		const launcher = new FakeProcessLauncher(script);
		const aborted = new AbortController();
		aborted.abort();
		const onOutput = vi.fn();
		await expect(
			launcher.launch({ ...request(aborted.signal), onOutput }),
		).resolves.toEqual({ exitCode: null, durationMs: 0 });
		expect(onOutput).not.toHaveBeenCalled();
		expect(launcher.calls).toHaveLength(1);
	});

	it("holds a hanging process open after its output until the signal aborts, then answers a null exit code", async () => {
		const launcher = new FakeProcessLauncher(() => ({
			output: [["stdout", "serving\n"]],
			hang: true,
		}));
		const controller = new AbortController();
		const output: string[] = [];
		let settled = false;
		const running = launcher
			.launch({
				...request(controller.signal),
				onOutput: (_channel, text) => output.push(text),
			})
			.finally(() => {
				settled = true;
			});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(output).toEqual(["serving\n"]);
		expect(settled).toBe(false);
		controller.abort();
		await expect(running).resolves.toEqual({ exitCode: null, durationMs: 0 });
	});
});

describe("FakeWatcher", () => {
	it("reports changes under a watched root until stopped", () => {
		const watcher = new FakeWatcher();
		const onChange = vi.fn();
		const stop = watcher.watch("/work/p1", onChange);
		watcher.change("/work/p1", ["a.md"]);
		watcher.change("/work/p2", ["b.md"]);
		stop();
		watcher.change("/work/p1", ["c.md"]);
		expect(onChange.mock.calls).toEqual([[["a.md"]]]);
		expect(watcher.watching("/work/p1")).toBe(false);
	});
});

describe("InMemoryJobRecordStore", () => {
	const record = {
		jobId: "j1",
		kind: "about.demoJob",
		title: "Demo job",
		startedAt: 1,
		commandIds: [],
	};

	it("lists a started job as unfinished until it ends", async () => {
		const store = new InMemoryJobRecordStore();
		await store.started(record);
		await store.started({ ...record, jobId: "j2" });
		await store.started({ ...record, commandIds: ["c1"] }); // replaces j1's record
		expect(await store.unfinished()).toEqual([
			{ ...record, commandIds: ["c1"] },
			{ ...record, jobId: "j2" },
		]);
		await store.ended("j1", "succeeded");
		expect((await store.unfinished()).map((r) => r.jobId)).toEqual(["j2"]);
	});

	it("dismisses a record, answering whether there was one", async () => {
		const store = new InMemoryJobRecordStore();
		await store.started(record);
		await expect(store.dismiss("j1")).resolves.toBe(true);
		await expect(store.dismiss("j1")).resolves.toBe(false);
		expect(await store.unfinished()).toEqual([]);
	});

	it("keeps unfinished records for a second store on the same data (a restart)", async () => {
		const first = new InMemoryJobRecordStore();
		await first.started(record);
		const second = new InMemoryJobRecordStore(first.data);
		expect(await second.unfinished()).toEqual([record]);
	});
});

describe("FakeClock", () => {
	it("wakes each sleep when time reaches it, earliest first, including sleeps started on the way", async () => {
		const clock = new FakeClock(100);
		const woke: string[] = [];
		void clock.sleep(300).then(() => woke.push(`b at ${clock.now()}`));
		void clock.sleep(100).then(async () => {
			woke.push(`a at ${clock.now()}`);
			await clock.sleep(100);
			woke.push(`a2 at ${clock.now()}`);
		});
		await clock.advance(250);
		expect(woke).toEqual(["a at 200", "a2 at 300"]);
		expect(clock.now()).toBe(350);
		await clock.advance(50);
		expect(woke).toEqual(["a at 200", "a2 at 300", "b at 400"]);
		expect(clock.sleeping).toBe(0);
	});

	it("rejects a sleep with the signal's reason when it aborts, and at once when it already has", async () => {
		const clock = new FakeClock();
		const controller = new AbortController();
		const sleeping = clock.sleep(1000, controller.signal);
		controller.abort(new Error("stopped"));
		await expect(sleeping).rejects.toThrow("stopped");
		expect(clock.sleeping).toBe(0);
		await expect(clock.sleep(10, controller.signal)).rejects.toThrow("stopped");
	});
});
