// NodeProjectFs tests for what only a real folder has (the shared contract with FakeProjectFs is in
// projectFsContract.test.ts): revisions are SHA-256; symbolic links are followed and refused when they lead outside the
// root, dangling ones included; a root reached through a link still works; writes go through a temporary file and a
// rename, keep the file's mode, write through a link inside the root, and leave no temporary file; two writes on one
// base cannot both win; an unreadable path is an UnreadablePathError. All in temporary folders.
import { createHash } from "node:crypto";
import {
	chmodSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import {
	FileChangedOnDiskFailure,
	UnreadablePathError,
} from "@ak-studio/runtime";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NodeProjectFs, TEMPORARY_FILE_SUFFIX } from "./NodeProjectFs";

let base: string;
let root: string;
let outside: string;
beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), "ak-studio-nodefs-"));
	root = join(base, "project");
	outside = join(base, "outside");
	mkdirSync(join(root, "src"), { recursive: true });
	mkdirSync(outside);
	writeFileSync(join(root, "pyproject.toml"), "[project]\n");
	writeFileSync(join(outside, "secret.txt"), "not yours");
});
afterEach(() => {
	chmodSync(base, 0o755);
	rmSync(base, { recursive: true, force: true });
});

const sha256 = (text: string): string =>
	createHash("sha256").update(text, "utf8").digest("hex");

async function code(call: Promise<unknown>): Promise<string | undefined> {
	try {
		await call;
	} catch (err) {
		if (err instanceof StudioFailure) return err.error.code;
		throw err;
	}
	return undefined;
}

const isRoot = process.getuid?.() === 0;

describe("NodeProjectFs", () => {
	it("needs an absolute root, as the fake does", () => {
		expect(() => new NodeProjectFs("project")).toThrow(/absolute root/);
	});

	it("answers the SHA-256 of the content as the revision", async () => {
		const fs = new NodeProjectFs(root);
		await expect(fs.read("pyproject.toml")).resolves.toEqual({
			content: "[project]\n",
			revision: sha256("[project]\n"),
		});
		await expect(fs.write("new.txt", "é", null)).resolves.toEqual({
			revision: sha256("é"),
		});
	});

	it("refuses a link that leads outside the root, on every operation", async () => {
		symlinkSync(join(outside, "secret.txt"), join(root, "file-link"));
		symlinkSync(outside, join(root, "src", "folder-link"));
		const fs = new NodeProjectFs(root);
		const outsideCode = ERROR_CODES.fileOutsideProject;
		expect(await code(fs.read("file-link"))).toBe(outsideCode);
		expect(await code(fs.read("src/folder-link/secret.txt"))).toBe(outsideCode);
		expect(await code(fs.write("file-link", "x", sha256("not yours")))).toBe(
			outsideCode,
		);
		expect(await code(fs.write("src/folder-link/new.txt", "x", null))).toBe(
			outsideCode,
		);
		expect(await code(fs.list("src/folder-link"))).toBe(outsideCode);
		expect(await code(fs.exists("src/folder-link/secret.txt"))).toBe(
			outsideCode,
		);
		expect(readFileSync(join(outside, "secret.txt"), "utf8")).toBe("not yours");
		expect(readdirSync(outside)).toEqual(["secret.txt"]);
	});

	it("refuses a dangling link that would create a file outside the root", async () => {
		symlinkSync(join(outside, "planted.txt"), join(root, "dangling"));
		const fs = new NodeProjectFs(root);
		expect(await code(fs.write("dangling", "x", null))).toBe(
			ERROR_CODES.fileOutsideProject,
		);
		expect(readdirSync(outside)).toEqual(["secret.txt"]);
	});

	it("follows a link inside the root, and writes through it without replacing the link", async () => {
		symlinkSync(join(root, "pyproject.toml"), join(root, "src", "alias.toml"));
		const fs = new NodeProjectFs(root);
		const read = await fs.read("src/alias.toml");
		expect(read.content).toBe("[project]\n");
		await fs.write("src/alias.toml", "[tool]\n", read.revision);
		expect(lstatSync(join(root, "src", "alias.toml")).isSymbolicLink()).toBe(
			true,
		);
		expect(readFileSync(join(root, "pyproject.toml"), "utf8")).toBe("[tool]\n");
	});

	it("works when the root itself is reached through a link", async () => {
		const linked = join(base, "linked-project");
		symlinkSync(root, linked);
		const fs = new NodeProjectFs(linked);
		await expect(fs.read("pyproject.toml")).resolves.toMatchObject({
			content: "[project]\n",
		});
		await expect(
			fs.read(join(linked, "pyproject.toml")),
		).resolves.toMatchObject({ content: "[project]\n" });
		await expect(fs.list("")).resolves.toEqual([
			{ name: "pyproject.toml", kind: "file" },
			{ name: "src", kind: "folder" },
		]);
	});

	it("writes atomically: a temporary file beside the target, renamed over it, the mode kept, nothing left behind", async () => {
		const target = join(root, "run.sh");
		writeFileSync(target, "echo 1\n");
		chmodSync(target, 0o750);
		const fs = new NodeProjectFs(root);
		const renamedFrom: string[] = [];
		const watched = new NodeProjectFs(root, {
			onTemporaryFile: (path) => {
				renamedFrom.push(path);
				// The temporary file is complete before it is renamed; the target still has its old content.
				expect(readFileSync(path, "utf8")).toBe("echo 2\n");
				expect(readFileSync(target, "utf8")).toBe("echo 1\n");
			},
		});
		const { revision } = await fs.read("run.sh");
		await watched.write("run.sh", "echo 2\n", revision);
		expect(renamedFrom).toHaveLength(1);
		expect(renamedFrom[0]?.startsWith(join(root, "."))).toBe(true);
		expect(renamedFrom[0]?.endsWith(TEMPORARY_FILE_SUFFIX)).toBe(true);
		expect(readFileSync(target, "utf8")).toBe("echo 2\n");
		expect(statSync(target).mode & 0o777).toBe(0o750);
		expect(readdirSync(root).sort()).toEqual([
			"pyproject.toml",
			"run.sh",
			"src",
		]);
	});

	it("leaves no temporary file when a write fails after writing it, and answers the port's failure", async () => {
		const target = join(root, "src", "config.toml");
		writeFileSync(target, "a");
		const fs = new NodeProjectFs(root, {
			// Something outside the app puts a folder where the file was, just before the rename.
			onTemporaryFile: () => {
				rmSync(target);
				mkdirSync(target);
			},
		});
		const { revision } = await fs.read("src/config.toml");
		expect(await code(fs.write("src/config.toml", "b", revision))).toBe(
			ERROR_CODES.fileNotFound,
		);
		expect(
			readdirSync(join(root, "src")).filter((name) =>
				name.endsWith(TEMPORARY_FILE_SUFFIX),
			),
		).toEqual([]);
		expect(readdirSync(join(root, "src"))).toEqual(["config.toml"]);
	});

	it.skipIf(isRoot)(
		"answers UnreadablePathError for a write the app may not make (skipped as root)",
		async () => {
			mkdirSync(join(root, "locked"));
			writeFileSync(join(root, "locked", "a.txt"), "a");
			const fs = new NodeProjectFs(root);
			const { revision } = await fs.read("locked/a.txt");
			chmodSync(join(root, "locked"), 0o555);
			try {
				await expect(fs.write("locked/a.txt", "b", revision)).rejects.toEqual(
					new UnreadablePathError("locked/a.txt"),
				);
				await expect(fs.write("locked/new.txt", "b", null)).rejects.toEqual(
					new UnreadablePathError("locked/new.txt"),
				);
			} finally {
				chmodSync(join(root, "locked"), 0o755);
			}
			expect(readdirSync(join(root, "locked"))).toEqual(["a.txt"]);
		},
	);

	it("lets only one of two writes on the same base win", async () => {
		const fs = new NodeProjectFs(root);
		const { revision } = await fs.read("pyproject.toml");
		const results = await Promise.allSettled([
			fs.write("pyproject.toml", "first", revision),
			fs.write("./pyproject.toml", "second", revision),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([
			"fulfilled",
			"rejected",
		]);
		const lost = results.find((r) => r.status === "rejected");
		expect((lost as PromiseRejectedResult).reason).toBeInstanceOf(
			FileChangedOnDiskFailure,
		);
	});

	it.skipIf(isRoot)(
		"answers UnreadablePathError for a file or folder it may not read (skipped as root, who reads anything)",
		async () => {
			writeFileSync(join(root, "locked.txt"), "x");
			chmodSync(join(root, "locked.txt"), 0o000);
			mkdirSync(join(root, "closed"));
			chmodSync(join(root, "closed"), 0o000);
			const fs = new NodeProjectFs(root);
			await expect(fs.read("locked.txt")).rejects.toEqual(
				new UnreadablePathError("locked.txt"),
			);
			await expect(fs.list("closed")).rejects.toBeInstanceOf(
				UnreadablePathError,
			);
			chmodSync(join(root, "closed"), 0o755);
			chmodSync(join(root, "locked.txt"), 0o644);
		},
	);

	it("lists links by what they lead to and leaves out dangling ones", async () => {
		symlinkSync(join(root, "src"), join(root, "src-link"));
		symlinkSync(join(root, "missing"), join(root, "broken"));
		const fs = new NodeProjectFs(root);
		await expect(fs.list("")).resolves.toEqual([
			{ name: "pyproject.toml", kind: "file" },
			{ name: "src", kind: "folder" },
			{ name: "src-link", kind: "folder" },
		]);
		await expect(fs.exists("broken")).resolves.toBe(false);
	});
});
