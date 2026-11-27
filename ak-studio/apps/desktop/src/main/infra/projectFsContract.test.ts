// The ProjectFs contract, run against the runtime's FakeProjectFs and the desktop's NodeProjectFs alike, so a service
// tested on the fake behaves the same on the real folder: the same refusals with the same codes and fields (outside
// the root, the root itself as a file, not found, a stale base, a null base on an existing file), the same answers
// to read, write, list, exists and stat, and to a root that is not there (moved or deleted). Revisions are taken from each one's own read: the fake's are not SHA-256. What only
// a real folder has (symbolic links, permissions, atomic writes, SHA-256) is in NodeProjectFs.test.ts. Lives in
// apps/desktop because the runtime's tests may not touch the disk.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import {
	FakeProjectFs,
	FileChangedOnDiskFailure,
	type ProjectFs,
} from "@ak-studio/runtime";
import { afterEach, describe, expect, it } from "vitest";
import { NodeProjectFs } from "./NodeProjectFs";

type Files = Readonly<Record<string, string>>;

const temporary: string[] = [];
afterEach(() => {
	for (const dir of temporary.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A ProjectFs whose root is not there: the fake's taken away, the real one's never made. */
const gone: Record<string, () => ProjectFs> = {
	FakeProjectFs: () => {
		const fs = new FakeProjectFs("/projects/p1", { "a.txt": "a" });
		fs.setMissing();
		return fs;
	},
	NodeProjectFs: () => {
		const base = mkdtempSync(join(tmpdir(), "ak-studio-projectfs-"));
		temporary.push(base);
		return new NodeProjectFs(join(base, "p1"));
	},
};

const kinds: Array<[string, (files: Files) => ProjectFs]> = [
	["FakeProjectFs", (files) => new FakeProjectFs("/projects/p1", files)],
	[
		"NodeProjectFs",
		(files) => {
			const base = mkdtempSync(join(tmpdir(), "ak-studio-projectfs-"));
			temporary.push(base);
			const root = join(base, "p1");
			mkdirSync(root);
			for (const [path, content] of Object.entries(files)) {
				mkdirSync(dirname(join(root, path)), { recursive: true });
				writeFileSync(join(root, path), content);
			}
			return new NodeProjectFs(root);
		},
	],
];

/** The StudioFailure a call rejects with, as the bridge would carry it. */
async function failure(call: Promise<unknown>): Promise<unknown> {
	try {
		await call;
	} catch (err) {
		if (err instanceof StudioFailure) return err.error;
		throw err;
	}
	throw new Error("expected a failure");
}

describe.each(kinds)("the ProjectFs contract: %s", (name, make) => {
	const files = {
		"pyproject.toml": "[project]\nname = 'p1'\n",
		"src/app/main.py": "print('hi')\n",
		"src/b.txt": "b",
	};

	it("reads a file by relative path and by absolute path inside the root, with equal revisions for equal content", async () => {
		const fs = make({ ...files, "copy.toml": files["pyproject.toml"] });
		const read = await fs.read("pyproject.toml");
		expect(read.content).toBe(files["pyproject.toml"]);
		expect(read.revision).toMatch(/^[0-9a-f]{64}$/);
		await expect(
			fs.read(join(fs.root, "src/app/../app/main.py")),
		).resolves.toMatchObject({ content: "print('hi')\n" });
		expect((await fs.read("copy.toml")).revision).toBe(read.revision);
	});

	it.each(["../x", "src/../../x", "/elsewhere/x", "/projects/p1-other/x"])(
		"refuses %s, outside the root, on read, write, list and exists",
		async (path) => {
			const fs = make(files);
			const outside = {
				code: ERROR_CODES.fileOutsideProject,
				message: expect.any(String),
				detail: path,
			};
			expect(await failure(fs.read(path))).toEqual(outside);
			expect(await failure(fs.write(path, "x", null))).toEqual(outside);
			expect(await failure(fs.list(path))).toEqual(outside);
			expect(await failure(fs.exists(path))).toEqual(outside);
			expect(await failure(fs.stat(path))).toEqual(outside);
		},
	);

	it("refuses the root itself as a file to read or write", async () => {
		const fs = make(files);
		for (const path of ["", ".", fs.root]) {
			expect(await failure(fs.read(path))).toMatchObject({
				code: ERROR_CODES.fileOutsideProject,
			});
			expect(await failure(fs.write(path, "x", null))).toMatchObject({
				code: ERROR_CODES.fileOutsideProject,
			});
		}
	});

	it("answers file.notFound with the normalised relative path for a missing file and for a folder", async () => {
		const fs = make(files);
		expect(await failure(fs.read("./src/missing.txt"))).toEqual({
			code: ERROR_CODES.fileNotFound,
			message: expect.any(String),
			file: "src/missing.txt",
		});
		expect(await failure(fs.read("src"))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "src",
		});
	});

	it("creates a file with a null base, folders included, and answers the revision a read then gives", async () => {
		const fs = make(files);
		const { revision } = await fs.write("new/deep/file.txt", "fresh", null);
		await expect(fs.read("new/deep/file.txt")).resolves.toEqual({
			content: "fresh",
			revision,
		});
	});

	it("replaces a file on its current revision", async () => {
		const fs = make(files);
		const before = await fs.read("src/b.txt");
		const { revision } = await fs.write("src/b.txt", "b2", before.revision);
		expect(revision).not.toBe(before.revision);
		await expect(fs.read("src/b.txt")).resolves.toEqual({
			content: "b2",
			revision,
		});
	});

	it("refuses a stale base, and a null base on an existing file, with file.changedOnDisk holding the current file", async () => {
		const fs = make(files);
		const current = await fs.read("src/b.txt");
		const stale = await fs.write("src/b.txt", "b2", current.revision);
		for (const base of [current.revision, null]) {
			const err = await fs.write("src/b.txt", "b3", base).catch((e) => e);
			expect(err).toBeInstanceOf(FileChangedOnDiskFailure);
			expect(err.error).toEqual({
				code: ERROR_CODES.fileChangedOnDisk,
				message: expect.any(String),
				file: "src/b.txt",
			});
			expect(err.current).toEqual({ content: "b2", revision: stale.revision });
		}
		await expect(fs.read("src/b.txt")).resolves.toMatchObject({
			content: "b2",
		});
	});

	it("refuses a write onto a folder, and a write under a file, with file.notFound, whatever the base", async () => {
		const fs = make(files);
		const { revision } = await fs.read("src/b.txt");
		for (const base of [null, revision]) {
			expect(await failure(fs.write("src/app", "x", base))).toEqual({
				code: ERROR_CODES.fileNotFound,
				message: expect.any(String),
				file: "src/app",
			});
			expect(await failure(fs.write("src/b.txt/inner.txt", "x", base))).toEqual(
				{
					code: ERROR_CODES.fileNotFound,
					message: expect.any(String),
					file: "src/b.txt/inner.txt",
				},
			);
		}
		await expect(fs.read("src/b.txt")).resolves.toMatchObject({ content: "b" });
		await expect(fs.list("src/app")).resolves.toEqual([
			{ name: "main.py", kind: "file" },
		]);
	});

	it("refuses a base revision for a file that does not exist with file.notFound", async () => {
		const fs = make(files);
		const { revision } = await fs.read("src/b.txt");
		expect(await failure(fs.write("src/gone.txt", "x", revision))).toEqual({
			code: ERROR_CODES.fileNotFound,
			message: expect.any(String),
			file: "src/gone.txt",
		});
	});

	it("lists a folder's entries sorted by name, the root by '' or '.', and refuses a file or a missing folder", async () => {
		const fs = make({ ...files, "B.md": "", "a.md": "" });
		const root = [
			{ name: "B.md", kind: "file" },
			{ name: "a.md", kind: "file" },
			{ name: "pyproject.toml", kind: "file" },
			{ name: "src", kind: "folder" },
		];
		await expect(fs.list("")).resolves.toEqual(root);
		await expect(fs.list(".")).resolves.toEqual(root);
		await expect(fs.list(fs.root)).resolves.toEqual(root);
		await expect(fs.list("src")).resolves.toEqual([
			{ name: "app", kind: "folder" },
			{ name: "b.txt", kind: "file" },
		]);
		expect(await failure(fs.list("src/b.txt"))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "src/b.txt",
		});
		expect(await failure(fs.list("nope"))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "nope",
		});
	});

	it("answers exists for files, folders and the root", async () => {
		const fs = make(files);
		await expect(fs.exists("")).resolves.toBe(true);
		await expect(fs.exists("src/b.txt")).resolves.toBe(true);
		await expect(fs.exists("src/app")).resolves.toBe(true);
		await expect(fs.exists("src/nope")).resolves.toBe(false);
	});

	it("answers stat with a file's size in bytes and a folder's kind, and file.notFound for a missing path", async () => {
		const fs = make({ ...files, "wide.txt": "é\n" });
		await expect(fs.stat("src/b.txt")).resolves.toEqual({
			kind: "file",
			size: 1,
		});
		await expect(fs.stat("wide.txt")).resolves.toEqual({
			kind: "file",
			size: 3,
		});
		await expect(fs.stat("src/app")).resolves.toMatchObject({
			kind: "folder",
		});
		await expect(fs.stat("")).resolves.toMatchObject({ kind: "folder" });
		expect(await failure(fs.stat("src/nope"))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "src/nope",
		});
	});

	it("treats a root that is not there as holding nothing: exists('') is false, list, read and stat fail with file.notFound", async () => {
		const fs = (gone[name] as () => ProjectFs)();
		await expect(fs.exists("")).resolves.toBe(false);
		await expect(fs.exists("a.txt")).resolves.toBe(false);
		expect(await failure(fs.list(""))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
		});
		expect(await failure(fs.read("a.txt"))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
			file: "a.txt",
		});
		expect(await failure(fs.stat(""))).toMatchObject({
			code: ERROR_CODES.fileNotFound,
		});
	});
});
