// detectProject's tests, on FakeProjectFs: each of the spec's three signals alone and their order, a Python project
// without OAK, an empty folder, a folder with only a README, a folder that is not there or cannot be listed, and
// the bounds of the third signal (50 top-level Python files at most, 256 KB each). The fixtures on disk are
// detected in apps/desktop (src/main/infra/projectOnDisk.test.ts), where a test may read the disk.
import { ERROR_CODES, StudioFailure } from "@ak-studio/contract";
import { describe, expect, it } from "vitest";
import { FakeProjectFs } from "../ports/fakes";
import { outsideProject, type ProjectFs } from "../ports/projectFs";
import {
	dependsOnAgentkernel,
	detectProject,
	importsAgentkernel,
	MAX_MODULE_BYTES,
	MAX_MODULE_FILES,
} from "./detect";

const ROOT = "/work/p";

function folder(files: Record<string, string>): FakeProjectFs {
	return new FakeProjectFs(ROOT, files);
}

/** A ProjectFs that counts the files it reads, by path. */
function counting(fs: ProjectFs): { fs: ProjectFs; reads: string[] } {
	const reads: string[] = [];
	return {
		reads,
		fs: {
			root: fs.root,
			read: (path) => {
				reads.push(path);
				return fs.read(path);
			},
			write: (path, content, base) => fs.write(path, content, base),
			list: (path) => fs.list(path),
			exists: (path) => fs.exists(path),
			stat: (path) => fs.stat(path),
		},
	};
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

const PYPROJECT_WITH_OAK = `[project]
name = "p"
dependencies = [
    "agentkernel[openai]>=0.10.2",
]
`;
const CONFIG = "execution:\n  mode: rest_sync\n";

describe("detectProject", () => {
	it("finds the first signal alone: pyproject.toml depends on agentkernel", async () => {
		expect(
			await detectProject(folder({ "pyproject.toml": PYPROJECT_WITH_OAK })),
		).toEqual({ kind: "oak", signal: "dependency" });
	});

	it("finds the second signal alone: config.yaml and app.py", async () => {
		expect(
			await detectProject(
				folder({ "config.yaml": CONFIG, "app.py": "print('hi')\n" }),
			),
		).toEqual({ kind: "oak", signal: "configAndApp" });
	});

	it("finds the third signal alone: config.yaml and a top-level Python file that imports agentkernel", async () => {
		expect(
			await detectProject(
				folder({
					"config.yaml": CONFIG,
					"main.py": "import os\nfrom agentkernel.openai import OpenAIModule\n",
				}),
			),
		).toEqual({ kind: "oak", signal: "configAndModule" });
		expect(
			await detectProject(
				folder({ "config.yaml": CONFIG, "run.py": "import agentkernel\n" }),
			),
		).toEqual({ kind: "oak", signal: "configAndModule" });
	});

	it("tries the signals in the spec's order", async () => {
		const all = {
			"pyproject.toml": PYPROJECT_WITH_OAK,
			"config.yaml": CONFIG,
			"app.py": "from agentkernel import Agent\n",
		};
		expect(await detectProject(folder(all))).toEqual({
			kind: "oak",
			signal: "dependency",
		});
		const { "pyproject.toml": _, ...second } = all;
		expect(await detectProject(folder(second))).toEqual({
			kind: "oak",
			signal: "configAndApp",
		});
	});

	it("needs config.yaml for the second and third signals", async () => {
		expect(
			await detectProject(
				folder({ "app.py": "from agentkernel import Agent\n" }),
			),
		).toEqual({ kind: "python" });
	});

	it("reads only top-level Python files for the third signal", async () => {
		expect(
			await detectProject(
				folder({
					"config.yaml": CONFIG,
					"src/main.py": "import agentkernel\n",
				}),
			),
		).toEqual({ kind: "other" });
	});

	it("answers python for a Python project without OAK", async () => {
		expect(
			await detectProject(
				folder({
					"pyproject.toml": '[project]\ndependencies = ["httpx>=0.27"]\n',
				}),
			),
		).toEqual({ kind: "python" });
		expect(await detectProject(folder({ "main.py": "print('hi')\n" }))).toEqual(
			{ kind: "python" },
		);
		expect(
			await detectProject(folder({ "requirements.txt": "httpx\n" })),
		).toEqual({ kind: "python" });
	});

	it("answers empty for a folder with nothing in it, or only hidden entries", async () => {
		expect(await detectProject(folder({}))).toEqual({ kind: "empty" });
		expect(await detectProject(folder({ ".git/HEAD": "ref\n" }))).toEqual({
			kind: "empty",
		});
	});

	it("answers other for a folder with only a README", async () => {
		expect(await detectProject(folder({ "README.md": "# p\n" }))).toEqual({
			kind: "other",
		});
	});

	it("fails with project.notFound for a folder that is not there", async () => {
		const fs = folder({ "app.py": "" });
		fs.setMissing();
		expect(await failureOf(detectProject(fs))).toMatchObject({
			code: ERROR_CODES.projectNotFound,
			message: expect.any(String),
			detail: ROOT,
		});
	});

	it("fails with project.unreadable for a folder that cannot be listed", async () => {
		const fs = folder({ "app.py": "" });
		fs.setUnreadable("");
		expect(await failureOf(detectProject(fs))).toMatchObject({
			code: ERROR_CODES.projectUnreadable,
			message: expect.any(String),
			detail: ROOT,
		});
	});

	it("skips a Python file it may not read, and keeps looking", async () => {
		const fs = folder({
			"config.yaml": CONFIG,
			"a.py": "import agentkernel\n",
			"b.py": "import agentkernel\n",
		});
		fs.setUnreadable("a.py");
		expect(await detectProject(fs)).toEqual({
			kind: "oak",
			signal: "configAndModule",
		});
	});

	it("skips a file the port refuses as outside the folder (a link out), and keeps looking", async () => {
		const fs = folder({
			"config.yaml": CONFIG,
			"a.py": "import agentkernel\n",
			"b.py": "import agentkernel\n",
		});
		const linkedOut: ProjectFs = {
			...counting(fs).fs,
			stat: async (path) => {
				if (path === "a.py") throw outsideProject(path);
				return fs.stat(path);
			},
		};
		expect(await detectProject(linkedOut)).toEqual({
			kind: "oak",
			signal: "configAndModule",
		});
	});

	it("reads at most 50 top-level Python files, in name order", async () => {
		expect(MAX_MODULE_FILES).toBe(50);
		const files: Record<string, string> = { "config.yaml": CONFIG };
		for (let i = 1; i <= 51; i += 1)
			files[`m${String(i).padStart(2, "0")}.py`] = "import os\n";
		// The 50th is read; the 51st is not.
		const fiftieth = counting(
			folder({ ...files, "m50.py": "import agentkernel\n" }),
		);
		expect(await detectProject(fiftieth.fs)).toEqual({
			kind: "oak",
			signal: "configAndModule",
		});
		const fiftyFirst = counting(
			folder({ ...files, "m51.py": "import agentkernel\n" }),
		);
		expect(await detectProject(fiftyFirst.fs)).toEqual({ kind: "python" });
		expect(
			fiftyFirst.reads.filter((path) => path.endsWith(".py")),
		).toHaveLength(50);
		expect(fiftyFirst.reads).not.toContain("m51.py");
	});

	it("never reads a Python file over 256 KB, and reads one of exactly 256 KB", async () => {
		expect(MAX_MODULE_BYTES).toBe(256 * 1024);
		const head = "import agentkernel\n";
		const exact = head + "#".repeat(MAX_MODULE_BYTES - head.length);
		const over = `${exact}#`;
		const big = counting(folder({ "config.yaml": CONFIG, "big.py": over }));
		expect(await detectProject(big.fs)).toEqual({ kind: "python" });
		expect(big.reads).not.toContain("big.py");
		// Sizes are bytes, not characters: a multi-byte character counts for each of its bytes.
		const wide = counting(
			folder({
				"config.yaml": CONFIG,
				"wide.py": `${head}${"é".repeat((MAX_MODULE_BYTES - head.length) / 2 + 1)}`,
			}),
		);
		expect(await detectProject(wide.fs)).toEqual({ kind: "python" });
		expect(wide.reads).not.toContain("wide.py");
		expect(
			await detectProject(folder({ "config.yaml": CONFIG, "big.py": exact })),
		).toEqual({ kind: "oak", signal: "configAndModule" });
	});

	it("never writes", async () => {
		const fs = folder({ "pyproject.toml": PYPROJECT_WITH_OAK });
		const before = fs.snapshot();
		const writes: string[] = [];
		const watched: ProjectFs = {
			...counting(fs).fs,
			write: async (path) => {
				writes.push(path);
				throw new Error("detection wrote");
			},
		};
		await detectProject(watched);
		expect(writes).toEqual([]);
		expect(fs.snapshot()).toEqual(before);
	});

	it("stops reading when its signal is aborted", async () => {
		const files: Record<string, string> = { "config.yaml": CONFIG };
		for (let i = 1; i <= 10; i += 1) files[`m${i}.py`] = "import os\n";
		const { fs, reads } = counting(folder(files));
		const controller = new AbortController();
		controller.abort();
		await expect(detectProject(fs, controller.signal)).rejects.toBeDefined();
		expect(reads).toEqual([]);
	});
});

describe("dependsOnAgentkernel", () => {
	it.each([
		['dependencies = ["agentkernel>=0.10"]'],
		['dependencies = [\n  "agentkernel[openai,langgraph]>=0.10.2",\n]'],
		['dependencies = [ "AgentKernel==0.9.3" ]'],
		["dependencies = ['agentkernel']"],
		["dependencies = [\"agentkernel ; python_version >= '3.12'\"]"],
		['[dependency-groups]\ndev = ["agentkernel[test]>=0.10.2"]'],
	])("finds %s", (text) => {
		expect(dependsOnAgentkernel(text)).toBe(true);
	});

	it.each([
		['dependencies = ["my-agentkernel-plugin>=1"]'],
		['dependencies = ["agentkernelx>=1"]'],
		['dependencies = ["agent-kernel>=1"]'],
		['[project]\nname = "agentkernel"\ndependencies = ["pydantic"]'],
		['# dependencies = ["agentkernel>=0.10"]\ndependencies = []'],
		[""],
	])("does not find %s", (text) => {
		expect(dependsOnAgentkernel(text)).toBe(false);
	});
});

describe("importsAgentkernel", () => {
	it.each([
		["import agentkernel"],
		["from agentkernel import Agent"],
		["from agentkernel.openai import OpenAIModule"],
		["import os\n    from agentkernel.api import RESTAPI"],
		["import agentkernel.core"],
	])("finds %s", (text) => {
		expect(importsAgentkernel(text)).toBe(true);
	});

	it.each([
		["import agentkernel_tools"],
		["from agentkernelx import y"],
		["# import agentkernel"],
		['print("from agentkernel import x")'],
		["import os"],
	])("does not find %s", (text) => {
		expect(importsAgentkernel(text)).toBe(false);
	});
});
