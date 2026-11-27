// ProjectScopes tests: open (with the project's own ProjectFs), get, require (project.notOpen once closed), and a scope's disposal: disposers run
// in reverse order, once, even when one fails.
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import { describe, expect, it, vi } from "vitest";
import { FakeProjectFs } from "./ports/fakes";
import { ProjectScopes } from "./scope";
import { SecretMasker } from "./secrets";

describe("ProjectScopes", () => {
	it("opens a scope with its project id and root, and finds it again", () => {
		const scopes = new ProjectScopes();
		const scope = scopes.open("p1", {
			root: "/work/p1",
			fs: new FakeProjectFs("/work/p1"),
		});
		expect(scope.projectId).toBe("p1");
		expect(scope.root).toBe("/work/p1");
		expect(scopes.get("p1")).toBe(scope);
		expect(scopes.require("p1")).toBe(scope);
		expect(scopes.get("p2")).toBeUndefined();
	});

	it("gives a scope the ProjectFs it was opened with, and starts it writable", async () => {
		const scopes = new ProjectScopes();
		const fs = new FakeProjectFs("/work/p1", { "a.txt": "one" });
		const scope = scopes.open("p1", { root: "/work/p1", fs });
		// The scope's fs is a guard over the one it was opened with: every call reaches that ProjectFs.
		expect(scope.holds(fs)).toBe(true);
		expect(scope.holds(new FakeProjectFs("/work/p1"))).toBe(false);
		expect(scope.fs.root).toBe("/work/p1");
		expect((await scope.fs.read("a.txt")).content).toBe("one");
		expect(scope.readOnly).toBe(false);
		const { revision } = await scope.fs.read("a.txt");
		await scope.fs.write("a.txt", "two", revision);
		expect((await fs.read("a.txt")).content).toBe("two");
	});

	it("refuses every write on a read-only scope with project.readOnly, and still reads (ruling 11)", async () => {
		const scopes = new ProjectScopes();
		const fs = new FakeProjectFs("/work/p1", { "a.txt": "one" });
		const scope = scopes.open("p1", { root: "/work/p1", fs });
		const { revision } = await scope.fs.read("a.txt");
		scope.readOnly = true;
		await expect(scope.fs.write("a.txt", "two", revision)).rejects.toSatisfy(
			(err) =>
				err instanceof StudioFailure &&
				err.error.code === ERROR_CODES.projectReadOnly &&
				err.error.file === "a.txt",
		);
		await expect(scope.fs.write("b.txt", "new", null)).rejects.toBeInstanceOf(
			StudioFailure,
		);
		expect((await fs.read("a.txt")).content).toBe("one");
		expect(await fs.exists("b.txt")).toBe(false);
		// Reads, lists and checks are not writes.
		expect((await scope.fs.read("a.txt")).content).toBe("one");
		expect(await scope.fs.list("")).toEqual([{ name: "a.txt", kind: "file" }]);
		expect(await scope.fs.exists("a.txt")).toBe(true);
		expect((await scope.fs.stat("a.txt")).kind).toBe("file");
		// Lifted again (a newer version was found): writes go through.
		scope.readOnly = false;
		await scope.fs.write("a.txt", "two", revision);
		expect((await fs.read("a.txt")).content).toBe("two");
	});

	it("never lets two open projects share one ProjectFs", async () => {
		const scopes = new ProjectScopes();
		const fs = new FakeProjectFs("/work/p1");
		const a = scopes.open("a", { root: "/work/p1", fs });
		expect(() => scopes.open("b", { root: "/work/p1", fs })).toThrow(
			/already belongs to project a/,
		);
		const b = scopes.open("b", {
			root: "/work/p2",
			fs: new FakeProjectFs("/work/p2"),
		});
		expect(b.fs).not.toBe(a.fs);
		// Once its project is closed, the ProjectFs is free again.
		await scopes.close("a");
		expect(scopes.open("c", { root: "/work/p1", fs }).fs.root).toBe("/work/p1");
	});

	it("refuses to open a project that is already open", () => {
		const scopes = new ProjectScopes();
		scopes.open("p1", { root: "/work/p1", fs: new FakeProjectFs("/work/p1") });
		expect(() =>
			scopes.open("p1", {
				root: "/work/p1",
				fs: new FakeProjectFs("/work/p1"),
			}),
		).toThrow(/already open/);
	});

	it("require throws project.notOpen for a project never opened, and after close", async () => {
		const scopes = new ProjectScopes();
		const notOpen = (fn: () => unknown) => {
			try {
				fn();
			} catch (err) {
				expect(err).toBeInstanceOf(StudioFailure);
				expect((err as StudioFailure).error.code).toBe(
					ERROR_CODES.projectNotOpen,
				);
				return;
			}
			throw new Error("expected project.notOpen");
		};
		notOpen(() => scopes.require("p1"));
		scopes.open("p1", { root: "/work/p1", fs: new FakeProjectFs("/work/p1") });
		await scopes.close("p1");
		notOpen(() => scopes.require("p1"));
		expect(scopes.get("p1")).toBeUndefined();
	});

	it("runs disposers in reverse order, and only once", async () => {
		const scopes = new ProjectScopes();
		const scope = scopes.open("p1", {
			root: "/work/p1",
			fs: new FakeProjectFs("/work/p1"),
		});
		const order: string[] = [];
		scope.onDispose(() => {
			order.push("first");
		});
		scope.onDispose(async () => {
			await Promise.resolve();
			order.push("second");
		});
		scope.onDispose(() => {
			order.push("third");
		});
		await Promise.all([scope.dispose(), scope.dispose()]);
		await scope.dispose();
		expect(order).toEqual(["third", "second", "first"]);
		expect(scope.disposed).toBe(true);
	});

	it("waits for each disposer before the next", async () => {
		const scope = new ProjectScopes().open("p1", {
			root: "/r",
			fs: new FakeProjectFs("/r"),
		});
		const order: string[] = [];
		let release: () => void = () => {};
		scope.onDispose(() => {
			order.push("earlier");
		});
		scope.onDispose(
			() =>
				new Promise<void>((resolve) => {
					release = () => {
						order.push("later done");
						resolve();
					};
				}),
		);
		const done = scope.dispose();
		await Promise.resolve();
		expect(order).toEqual([]);
		release();
		await done;
		expect(order).toEqual(["later done", "earlier"]);
	});

	it("stops waiting for a disposer that never ends once the deadline passes, and runs the rest (closing a project, P2 Task 10)", async () => {
		const scopes = new ProjectScopes();
		scopes.open("p1", { root: "/r", fs: new FakeProjectFs("/r") });
		const scope = scopes.require("p1");
		const ran: string[] = [];
		scope.onDispose(() => {
			ran.push("watch stopped");
		});
		scope.onDispose(() => new Promise<void>(() => {})); // a job that never ends
		let pass: () => void = () => {};
		const deadline = new Promise<void>((resolve) => {
			pass = resolve;
		});
		let closed = false;
		void scopes.close("p1", { deadline }).then(() => {
			closed = true;
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ran).toEqual([]);
		expect(closed).toBe(false);
		pass();
		await vi.waitFor(() => expect(closed).toBe(true));
		expect(ran).toEqual(["watch stopped"]);
		expect(scopes.get("p1")).toBeUndefined();
	});

	it("keeps disposing when a disposer fails, and logs the failure", async () => {
		const log = vi.fn();
		const scope = new ProjectScopes({ log }).open("p1", {
			root: "/r",
			fs: new FakeProjectFs("/r"),
		});
		const ran = vi.fn();
		scope.onDispose(ran);
		scope.onDispose(() => {
			throw new Error("stuck");
		});
		await expect(scope.dispose()).resolves.toBeUndefined();
		expect(ran).toHaveBeenCalledOnce();
		expect(log).toHaveBeenCalledWith(expect.stringMatching(/p1.*stuck/));
	});

	it("masks known secrets in the line it logs for a failing disposer", async () => {
		const log = vi.fn();
		const masker = new SecretMasker();
		masker.add("hunter22");
		const scope = new ProjectScopes({ log, masker }).open("p1", {
			root: "/r",
			fs: new FakeProjectFs("/r"),
		});
		scope.onDispose(() => {
			throw new Error("could not stop hunter22");
		});
		await scope.dispose();
		expect(log).toHaveBeenCalledWith(
			expect.stringContaining("could not stop ••••"),
		);
	});

	it("unregisters a disposer with the function onDispose returns", async () => {
		const scope = new ProjectScopes().open("p1", {
			root: "/r",
			fs: new FakeProjectFs("/r"),
		});
		const gone = vi.fn();
		const off = scope.onDispose(gone);
		off();
		await scope.dispose();
		expect(gone).not.toHaveBeenCalled();
	});

	it("runs a disposer added after disposal at once", async () => {
		const scope = new ProjectScopes().open("p1", {
			root: "/r",
			fs: new FakeProjectFs("/r"),
		});
		await scope.dispose();
		const late = vi.fn();
		scope.onDispose(late);
		await Promise.resolve();
		expect(late).toHaveBeenCalledOnce();
	});

	it("close disposes one scope; closing an unknown project does nothing", async () => {
		const scopes = new ProjectScopes();
		const a = scopes.open("a", { root: "/a", fs: new FakeProjectFs("/a") });
		const b = scopes.open("b", { root: "/b", fs: new FakeProjectFs("/b") });
		await scopes.close("a");
		await scopes.close("nope");
		expect(a.disposed).toBe(true);
		expect(b.disposed).toBe(false);
		expect(scopes.get("b")).toBe(b);
	});

	it("closeAll disposes every scope, newest first, and lets a project open again", async () => {
		const scopes = new ProjectScopes();
		const order: string[] = [];
		for (const id of ["a", "b", "c"]) {
			scopes
				.open(id, { root: `/${id}`, fs: new FakeProjectFs(`/${id}`) })
				.onDispose(() => {
					order.push(id);
				});
		}
		await scopes.closeAll();
		expect(order).toEqual(["c", "b", "a"]);
		expect(scopes.get("a")).toBeUndefined();
		expect(
			scopes.open("a", { root: "/a", fs: new FakeProjectFs("/a") }).disposed,
		).toBe(false);
	});
});
