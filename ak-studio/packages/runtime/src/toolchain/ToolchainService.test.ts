// ToolchainService's tests: each operation it registers, answered through a real ServiceRegistry (input and output
// parsed against the contract, as the app serves them), with the core services behind it. The registry also serves
// the shared job and session operations and `stream.read`, so a test cancels a job (`job.cancel`) as the renderer
// does; the clock is a FakeClock the tests move. The launcher is scripted per test (`world`): each tool's answer is
// a captured real version output (CAPTURES), so parsing is tested on what the tools print.
import {
	type Contract,
	contract,
	type Job,
	type JobId,
	type OperationMap,
	type ToolId,
	type ToolState,
} from "@ak-studio/contract";
import { KERNEL_CATALOG } from "@ak-studio/kernel-catalog";
import { describe, expect, it, vi } from "vitest";
import { CatalogCapabilityChecker } from "../capabilities";
import { CommandRunner } from "../commands/CommandRunner";
import { EventBus } from "../events";
import { JobService } from "../jobs";
import {
	FakeClock,
	type FakeLaunchScript,
	FakeProcessLauncher,
	FakeProjectFs,
	FakeWatcher,
	InMemoryJobRecordStore,
	InMemoryRecentStore,
} from "../ports/fakes";
import type { LaunchRequest } from "../ports/processLauncher";
import { ServiceRegistry } from "../registry";
import { ProjectScopes } from "../scope";
import { SecretMasker } from "../secrets";
import { SessionService } from "../sessions";
import { StreamHub } from "../streams";
import { ToolchainService } from "./ToolchainService";
import { INSTALL_HOSTS, parseVersion, TOOLS } from "./tools";

/**
 * What each tool prints for its version command. Each capture records the tool's version. "Captured" means run on a
 * development machine (Linux); "from docs" means the vendor's documented output format, because the tool is not
 * installed there. No capture holds a local path.
 */
const CAPTURES: Record<
	ToolId,
	{ args: string[]; output: string; version: string; source: string }
> = {
	// Captured: Python 3.12.3.
	python: {
		args: ["--version"],
		output: "Python 3.12.3\n",
		version: "3.12.3",
		source: "captured, python3.12 3.12.3",
	},
	// Captured: uv 0.12.19.
	uv: {
		args: ["--version"],
		output: "uv 0.12.19 (x86_64-unknown-linux-gnu)\n",
		version: "0.12.19",
		source: "captured, uv 0.12.19",
	},
	// Captured: git 2.43.0.
	git: {
		args: ["--version"],
		output: "git version 2.43.0\n",
		version: "2.43.0",
		source: "captured, git 2.43.0",
	},
	// From docs (Claude Code is not installed on the capture machine): `claude --version` prints the version and
	// the product name in brackets. Version shown: 2.1.5.
	claude: {
		args: ["--version"],
		output: "2.1.5 (Claude Code)\n",
		version: "2.1.5",
		source: "from docs, claude 2.1.5",
	},
	// Captured: Terraform v1.14.3. `terraform version` prints the version line first, then a platform line and, when
	// a newer release exists, a notice (kept here: the parser must read the first line only).
	terraform: {
		args: ["version"],
		output:
			"Terraform v1.14.3\non linux_amd64\n\nYour version of Terraform is out of date! The latest version\nis 1.17.2. You can update by downloading from https://developer.hashicorp.com/terraform/install\n",
		version: "1.14.3",
		source: "captured, terraform 1.14.3",
	},
	// From docs (Docker is not installed on the capture machine): Docker version 27.3.1.
	docker: {
		args: ["--version"],
		output: "Docker version 27.3.1, build ce12230\n",
		version: "27.3.1",
		source: "from docs, docker 27.3.1",
	},
	// Captured: aws-cli 2.36.50.
	aws: {
		args: ["--version"],
		output: "aws-cli/2.36.50 Python/3.14.6 Linux/6.8.0 exe/x86_64.ubuntu.24\n",
		version: "2.36.50",
		source: "captured, aws-cli 2.36.50",
	},
	// From docs (the Azure CLI is not installed on the capture machine): `az --version` lists the CLI, then its
	// core and extensions. Version shown: 2.64.0.
	az: {
		args: ["--version"],
		output:
			"azure-cli                         2.64.0\n\ncore                              2.64.0\ntelemetry                          1.1.0\n\nDependencies:\nmsal                            1.31.0\nazure-mgmt-resource             23.1.1\n\nPython location '/opt/az/bin/python3'\nExtensions directory '/home/user/.azure/cliextensions'\n\nPython (Linux) 3.12.6\n\nLegal docs and information: aka.ms/AzureCliLegal\n",
		version: "2.64.0",
		source: "from docs, azure-cli 2.64.0",
	},
	// From docs (the Google Cloud CLI is not installed on the capture machine): the SDK version, then its
	// components. Version shown: 496.0.0.
	gcloud: {
		args: ["--version"],
		output:
			"Google Cloud SDK 496.0.0\nbq 2.1.8\ncore 2024.09.06\ngcloud-crc32c 1.0.0\ngsutil 5.30\n",
		version: "496.0.0",
		source: "from docs, Google Cloud SDK 496.0.0",
	},
};

const ALL: readonly ToolId[] = Object.keys(CAPTURES) as ToolId[];

/** The key of a command in a `world`: the program and its arguments, joined by spaces. */
const keyOf = (request: Pick<LaunchRequest, "executable" | "args">) =>
	[request.executable, ...request.args].join(" ");

/** A launcher script that answers each command from `table` by its key; a command not in it is not found. */
function world(table: Record<string, FakeLaunchScript | string>) {
	return (request: LaunchRequest): FakeLaunchScript => {
		const answer = table[keyOf(request)];
		if (answer === undefined) return { notFound: true };
		// A tool found on the path reports the file the launcher resolved (a generic path here).
		return typeof answer === "string"
			? {
					output: [["stdout", answer]],
					executablePath: `/usr/bin/${request.executable}`,
				}
			: answer;
	};
}

/** Every tool installed, the way the captures print: Python is found as python3.12 (3.13 is not installed). */
function everythingFound(): Record<string, string> {
	const table: Record<string, string> = {};
	for (const id of ALL) {
		const { args, output } = CAPTURES[id];
		const executable = id === "python" ? "python3.12" : id;
		table[[executable, ...args].join(" ")] = output;
	}
	return table;
}

const UV_FIND = "uv python find >=3.12,<3.14";

/**
 * A started registry serving exactly what ToolchainService registers (and the shared job, session and stream
 * operations), the core services behind it, the FakeClock it waits on, and the FakeProcessLauncher its commands run
 * on (scripted by `script`).
 */
function serve(
	script: (
		request: LaunchRequest,
	) => FakeLaunchScript | Promise<FakeLaunchScript> = world(everythingFound()),
) {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const emit = vi.spyOn(events, "emit");
	const streams = new StreamHub({ masker, log });
	const scopes = new ProjectScopes({ masker, log });
	const clock = new FakeClock();
	const launcher = new FakeProcessLauncher(script);
	const toolPath = () => "/opt/tools/bin";
	const commandRunner = new CommandRunner({
		launcher,
		streams,
		events,
		masker,
		clock,
		toolPath,
	});
	const jobs = new JobService({
		events,
		streams,
		scopes,
		records: new InMemoryJobRecordStore(),
		masker,
		commandRunner,
		log,
	});
	const sessions = new SessionService({ events, streams, scopes, masker, log });
	const handlers = new Map<string, (input: never) => unknown>();
	new ToolchainService({
		app: { version: "1.2.3", platform: "linux" },
		clock,
		projectFs: (root) => new FakeProjectFs(root),
		watcher: new FakeWatcher(),
		recent: new InMemoryRecentStore(),
		log,
		home: "/home/studio",
		toolPath,
		commandRunner,
		jobs,
		sessions,
		streams,
		events,
		scopes,
		masker,
		capabilities: new CatalogCapabilityChecker({ catalog: KERNEL_CATALOG }),
		confirmClose: async () => "close" as const,
	}).register({
		handle: (name, handler) => {
			handlers.set(name, handler as (input: never) => unknown);
		},
	});
	const names = [...handlers.keys()];
	// The shared operations the renderer cancels and lists jobs with (job.cancel, jobs.list, ...).
	const core = new Map<string, (input: never) => unknown>();
	const collect = {
		handle: (name: string, handler: (input: never) => unknown) => {
			core.set(name, handler);
		},
	};
	jobs.register(collect as never);
	sessions.register(collect as never);
	const served: Contract = {
		operations: Object.fromEntries(
			[...names, ...core.keys()].map((name) => [
				name,
				contract.operations[name as keyof typeof contract.operations],
			]),
		) as OperationMap,
		streams: { "stream.read": contract.streams["stream.read"] },
	};
	const registry = new ServiceRegistry({ contract: served, masker, log });
	for (const [name, handler] of [...handlers, ...core])
		registry.handle(name, handler as never);
	streams.register(registry as never);
	registry.start();
	/** Moves the clock on a second at a time until the job `jobId` (default: the oldest listed) is in `state`. */
	const runUntil = async (state: Job["state"], jobId?: JobId): Promise<Job> => {
		for (let second = 0; second < 1000; second += 1) {
			const job = jobs
				.list()
				.find((j) => jobId === undefined || j.id === jobId);
			if (job?.state === state) return job;
			await clock.advance(1000);
		}
		throw new Error(`the job never reached ${state}`);
	};
	/** Starts `toolchain.detect` and answers its job's id. */
	const start = async (): Promise<JobId> => {
		const started = await registry.request("toolchain.detect", {});
		if (!started.ok) throw new Error(started.error.code);
		return (started.value as { jobId: string }).jobId;
	};
	/** Runs a check to its end and answers the tools by id. */
	const detect = async (): Promise<Record<ToolId, ToolState>> => {
		await start();
		const job = await runUntil("succeeded");
		const tools = (job.result as { tools: ToolState[] }).tools;
		return Object.fromEntries(tools.map((t) => [t.id, t])) as Record<
			ToolId,
			ToolState
		>;
	};
	return {
		registry,
		jobs,
		events,
		emit,
		clock,
		launcher,
		commandRunner,
		runUntil,
		start,
		detect,
		names,
	};
}

describe("ToolchainService", () => {
	it("registers the Toolchain feature's operations, and no other", () => {
		const { names } = serve();
		expect(names.sort()).toEqual(["toolchain.detect", "toolchain.status"]);
	});

	it("serves the shared job and session operations beside them", async () => {
		const { registry } = serve();
		expect(await registry.request("jobs.list", {})).toEqual({
			ok: true,
			value: { jobs: [] },
		});
	});

	it("answers toolchain.status with no tools and no checkedAt before the first check", async () => {
		const { registry } = serve();
		expect(await registry.request("toolchain.status", {})).toEqual({
			ok: true,
			value: { tools: [] },
		});
	});
});

describe("toolchain.detect: every tool found", () => {
	it("reports each tool found with its parsed version, in order, and no install link", async () => {
		const { detect } = serve();
		const tools = await detect();
		expect(Object.keys(tools)).toEqual([...ALL]);
		for (const id of ALL) {
			expect(tools[id]).toMatchObject({
				id,
				state: "found",
				version: CAPTURES[id].version,
				via: "path",
			});
			expect(tools[id]).not.toHaveProperty("installUrl");
		}
		// The path is the file the launcher resolved, not the name that was asked for.
		expect(tools.python?.path).toBe("/usr/bin/python3.12");
		expect(tools.git?.path).toBe("/usr/bin/git");
		for (const id of ALL)
			expect(tools[id]?.path).toBe(
				`/usr/bin/${id === "python" ? "python3.12" : id}`,
			);
	});

	it("gives a path under the home folder in its ~ form too, and leaves any other path with none", async () => {
		const table = everythingFound();
		const { detect } = serve((request) => {
			const answer = world(table)(request);
			return request.executable === "uv"
				? { ...answer, executablePath: "/home/studio/.local/bin/uv" }
				: answer;
		});
		const tools = await detect();
		expect(tools.uv).toMatchObject({
			path: "/home/studio/.local/bin/uv",
			displayPath: "~/.local/bin/uv",
		});
		expect(tools.git?.path).toBe("/usr/bin/git");
		expect(tools.git).not.toHaveProperty("displayPath");
	});

	it("gives each tool its tier", async () => {
		const { detect } = serve();
		const tools = await detect();
		expect(Object.fromEntries(ALL.map((id) => [id, tools[id]?.tier]))).toEqual({
			python: "required",
			uv: "required",
			git: "optional",
			claude: "feature",
			terraform: "feature",
			docker: "feature",
			aws: "feature",
			az: "feature",
			gcloud: "feature",
		});
	});

	it("keeps the result for toolchain.status, with the time it ended, and announces the domain changed", async () => {
		const { detect, registry, emit } = serve();
		const tools = await detect();
		expect(emit).toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "toolchain",
		});
		expect(await registry.request("toolchain.status", {})).toEqual({
			ok: true,
			value: { tools: Object.values(tools), checkedAt: expect.any(Number) },
		});
	});

	it("announces the change after the result is kept, so a refresh reads the new answer", async () => {
		const { start, runUntil, registry, emit } = serve();
		let seen: Promise<unknown> | undefined;
		emit.mockImplementation(((event: { type: string; domain?: string }) => {
			if (event.type === "domain.changed" && event.domain === "toolchain") {
				seen = registry.request("toolchain.status", {});
			}
		}) as never);
		await start();
		await runUntil("succeeded");
		const answer = (await seen) as { value: { tools: unknown[] } };
		expect(answer.value.tools).toHaveLength(9);
	});

	it("runs one visible command per tool, in the job, as a list and never through a shell", async () => {
		const { start, runUntil, commandRunner, launcher, jobs } = serve();
		const jobId = await start();
		await runUntil("succeeded");
		const records = commandRunner.list();
		// Python tries python3.13 (missing here), then python3.12; nine tools, ten commands.
		expect(records.map((r) => `${r.executable} ${r.args.join(" ")}`)).toEqual(
			expect.arrayContaining([
				"python3.13 --version",
				"python3.12 --version",
				"uv --version",
				"git --version",
				"claude --version",
				"terraform version",
				"docker --version",
				"aws --version",
				"az --version",
				"gcloud --version",
			]),
		);
		expect(records).toHaveLength(10);
		for (const record of records) {
			expect(record.jobId).toBe(jobId);
			expect(record.source).toBe("app");
			expect(record.state).not.toBe("running");
			expect([
				"sh",
				"bash",
				"zsh",
				"cmd",
				"cmd.exe",
				"powershell",
			]).not.toContain(record.executable);
		}
		for (const call of launcher.calls) {
			expect(Array.isArray(call.args)).toBe(true);
			expect(call.cwd).toBe("/home/studio");
			expect(call.env?.PATH).toBe("/opt/tools/bin");
		}
		// The job's own list names the same records the Commands panel shows.
		const job = jobs.list().find((j) => j.id === jobId);
		expect([...(job?.commandIds ?? [])].sort()).toEqual(
			records.map((r) => r.id).sort(),
		);
	});
});

describe("toolchain.detect: what is missing", () => {
	it("reports a missing uv with its install page, and skips `uv python find`", async () => {
		const table = everythingFound();
		delete table["uv --version"];
		const { detect, launcher } = serve(world(table));
		const tools = await detect();
		expect(tools.uv).toMatchObject({
			id: "uv",
			tier: "required",
			state: "missing",
			installUrl: "https://docs.astral.sh/uv/getting-started/installation/",
		});
		expect(tools.uv).not.toHaveProperty("version");
		expect(tools.python?.state).toBe("found");
		expect(launcher.calls.map(keyOf)).not.toContain(UV_FIND);
	});

	it("reports every tool missing, each with an https install page on an allowed host", async () => {
		const { detect, launcher } = serve(world({}));
		const tools = await detect();
		for (const id of ALL) {
			expect(tools[id]?.state).toBe("missing");
			const url = new URL(tools[id]?.installUrl ?? "");
			expect(url.protocol).toBe("https:");
			expect(INSTALL_HOSTS).toContain(url.hostname);
		}
		// uv is missing, so Python's last resort is not tried: four path searches and eight other tools.
		expect(launcher.calls).toHaveLength(12);
	});

	it("reads a tool whose command exits non-zero as missing", async () => {
		const table: Record<string, FakeLaunchScript | string> = {
			...everythingFound(),
			"docker --version": { exitCode: 1, output: [["stderr", "broken\n"]] },
		};
		const { detect } = serve(world(table));
		expect((await detect()).docker?.state).toBe("missing");
	});

	it("reads a tool that hangs as missing once ten seconds pass, and records it stopped", async () => {
		const table: Record<string, FakeLaunchScript | string> = {
			...everythingFound(),
			"gcloud --version": { hang: true },
		};
		const { start, runUntil, clock, jobs, commandRunner, launcher } = serve(
			world(table),
		);
		await start();
		await vi.waitFor(() =>
			expect(launcher.calls.map(keyOf)).toContain("gcloud --version"),
		);
		await vi.waitFor(() => expect(clock.sleeping).toBeGreaterThan(0));
		await clock.advance(9_999);
		expect(jobs.list()[0]?.state).toBe("running");
		await clock.advance(1);
		const job = await runUntil("succeeded");
		const tools = (job.result as { tools: ToolState[] }).tools;
		expect(tools.find((t) => t.id === "gcloud")).toMatchObject({
			state: "missing",
			installUrl: expect.stringMatching(/^https:\/\//),
		});
		const record = commandRunner.list().find((r) => r.executable === "gcloud");
		expect(record?.state).toBe("stopped");
	});

	it("reads a tool that runs but prints nothing parsable as found, with no version", async () => {
		const table: Record<string, FakeLaunchScript | string> = {
			...everythingFound(),
			"git --version": "something unexpected\n",
			"docker --version": {},
		};
		const { detect } = serve(world(table));
		const tools = await detect();
		for (const id of ["git", "docker"] as const) {
			expect(tools[id]).toMatchObject({ id, state: "found", via: "path" });
			expect(tools[id]).not.toHaveProperty("version");
			expect(tools[id]).not.toHaveProperty("installUrl");
		}
	});
});

describe("toolchain.detect: Python", () => {
	it("asks python3.13, python3.12, python3, then python, and takes the first good one", async () => {
		const { detect, launcher } = serve(
			world({
				...everythingFound(),
				"python3.13 --version": "Python 3.13.1\n",
			}),
		);
		const tools = await detect();
		expect(tools.python).toMatchObject({
			state: "found",
			version: "3.13.1",
			path: "/usr/bin/python3.13",
			via: "path",
		});
		expect(
			launcher.calls.map(keyOf).filter((k) => k.startsWith("python")),
		).toEqual(["python3.13 --version"]);
	});

	it("keeps looking past a wrong version for a good one", async () => {
		const table = everythingFound();
		delete table["python3.12 --version"];
		table["python3 --version"] = "Python 3.11.9\n";
		table["python --version"] = "Python 3.12.7\n";
		const { detect } = serve(world(table));
		const tools = await detect();
		expect(tools.python).toMatchObject({
			state: "found",
			version: "3.12.7",
			path: "/usr/bin/python",
		});
	});

	it("reports Python 3.11 only as wrong version, with the install page", async () => {
		const table = everythingFound();
		delete table["python3.12 --version"];
		table["python3 --version"] = "Python 3.11.9\n";
		const { detect, launcher } = serve(world(table));
		const tools = await detect();
		expect(tools.python).toMatchObject({
			id: "python",
			tier: "required",
			state: "wrongVersion",
			version: "3.11.9",
			path: "/usr/bin/python3",
			via: "path",
			installUrl: "https://www.python.org/downloads/",
		});
		// uv is found, so its search was tried too, and found nothing in range.
		expect(launcher.calls.map(keyOf)).toContain(UV_FIND);
	});

	it("reports Python 3.14 as wrong version too: only 3.12 and 3.13 are supported", async () => {
		const table = everythingFound();
		delete table["python3.12 --version"];
		table["python --version"] = "Python 3.14.0\n";
		const { detect } = serve(world(table));
		expect((await detect()).python).toMatchObject({
			state: "wrongVersion",
			version: "3.14.0",
		});
	});

	it("falls back to `uv python find` when no Python is on the path, and reads its version", async () => {
		const table = everythingFound();
		delete table["python3.12 --version"];
		table[UV_FIND] = "/opt/uv/python/cpython-3.12.8/bin/python3.12\n";
		table["/opt/uv/python/cpython-3.12.8/bin/python3.12 --version"] =
			"Python 3.12.8\n";
		const { detect, launcher } = serve(world(table));
		const tools = await detect();
		expect(tools.python).toMatchObject({
			state: "found",
			version: "3.12.8",
			path: "/opt/uv/python/cpython-3.12.8/bin/python3.12",
			via: "uv",
		});
		expect(tools.python).not.toHaveProperty("installUrl");
		// It finds, never downloads: no `install`, no flag that could fetch a Python.
		const find = launcher.calls.find((c) => keyOf(c) === UV_FIND);
		expect(find?.args.slice(0, 2)).toEqual(["python", "find"]);
		expect(launcher.calls.map(keyOf).join("\n")).not.toMatch(
			/install|--managed|--allow|--preview|\buv run\b/,
		);
	});

	it("stops a Python candidate that hangs at ten seconds and falls through to the next", async () => {
		const table: Record<string, FakeLaunchScript | string> = {
			...everythingFound(),
			"python3.13 --version": { hang: true },
		};
		const { start, runUntil, clock, launcher, commandRunner } = serve(
			world(table),
		);
		await start();
		await vi.waitFor(() =>
			expect(launcher.calls.map(keyOf)).toContain("python3.13 --version"),
		);
		await vi.waitFor(() => expect(clock.sleeping).toBeGreaterThan(0));
		await clock.advance(9_999);
		expect(launcher.calls.map(keyOf)).not.toContain("python3.12 --version");
		await clock.advance(1);
		const job = await runUntil("succeeded");
		const python = (job.result as { tools: ToolState[] }).tools.find(
			(t) => t.id === "python",
		);
		expect(python).toMatchObject({
			state: "found",
			version: "3.12.3",
			path: "/usr/bin/python3.12",
		});
		expect(
			commandRunner.list().find((r) => r.executable === "python3.13")?.state,
		).toBe("stopped");
	});

	it("ignores a Python that exits non-zero (an alias with nothing behind it)", async () => {
		const table: Record<string, FakeLaunchScript | string> = {
			...everythingFound(),
			"python3.13 --version": { exitCode: 127 },
		};
		const { detect } = serve(world(table));
		expect((await detect()).python).toMatchObject({
			state: "found",
			version: "3.12.3",
			path: "/usr/bin/python3.12",
		});
	});

	it("reports Python missing when nothing is on the path and uv finds none", async () => {
		const table = everythingFound();
		delete table["python3.12 --version"];
		const { detect, launcher } = serve(world(table));
		const tools = await detect();
		expect(tools.python).toMatchObject({
			state: "missing",
			installUrl: "https://www.python.org/downloads/",
		});
		expect(launcher.calls.map(keyOf)).toContain(UV_FIND);
	});

	it("reads a Python that runs but prints nothing parsable as found with no version, after a better one is not found", async () => {
		const table = everythingFound();
		table["python3.12 --version"] = "\n";
		const { detect } = serve(world(table));
		const python = (await detect()).python;
		expect(python).toMatchObject({
			state: "found",
			path: "/usr/bin/python3.12",
		});
		expect(python).not.toHaveProperty("version");
	});
});

describe("toolchain.detect: running", () => {
	it("runs at most four commands at once", async () => {
		let inFlight = 0;
		let most = 0;
		let open = false;
		const waiting: (() => void)[] = [];
		const answer = world(everythingFound());
		const script = async (request: LaunchRequest) => {
			inFlight += 1;
			most = Math.max(most, inFlight);
			if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
			inFlight -= 1;
			return answer(request);
		};
		const { start, runUntil, launcher } = serve(script);
		await start();
		await vi.waitFor(() => expect(inFlight).toBe(4));
		// Let the queued ones show: nothing past four starts while four are held.
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(inFlight).toBe(4);
		expect(launcher.calls).toHaveLength(4);
		open = true;
		for (const release of waiting.splice(0)) release();
		await runUntil("succeeded");
		expect(most).toBe(4);
	});

	it("stops the running commands when the job is cancelled, and starts no more", async () => {
		const { start, registry, jobs, runUntil, commandRunner, launcher, emit } =
			serve(() => ({ hang: true }));
		const jobId = await start();
		await vi.waitFor(() => expect(launcher.calls).toHaveLength(4));
		await expect(registry.request("job.cancel", { jobId })).resolves.toEqual({
			ok: true,
			value: {},
		});
		await runUntil("cancelled", jobId);
		expect(jobs.list()[0]?.state).toBe("cancelled");
		expect(launcher.calls).toHaveLength(4);
		const records = commandRunner.list();
		expect(records).toHaveLength(4);
		for (const record of records) expect(record.state).toBe("stopped");
		for (const call of launcher.calls) expect(call.signal.aborted).toBe(true);
		// A cancelled check keeps nothing and announces nothing.
		expect(await registry.request("toolchain.status", {})).toEqual({
			ok: true,
			value: { tools: [] },
		});
		expect(emit).not.toHaveBeenCalledWith({
			type: "domain.changed",
			domain: "toolchain",
		});
	});

	it("passes terraform CHECKPOINT_DISABLE=1, so the check makes no network call, and no other tool an extra variable", async () => {
		const { start, runUntil, launcher, commandRunner } = serve();
		await start();
		await runUntil("succeeded");
		for (const call of launcher.calls) {
			if (call.executable === "terraform")
				expect(call.env).toMatchObject({ CHECKPOINT_DISABLE: "1" });
			else expect(Object.keys(call.env ?? {})).toEqual(["PATH"]);
		}
		const record = commandRunner
			.list()
			.find((r) => r.executable === "terraform");
		expect(record?.env).toEqual([{ name: "CHECKPOINT_DISABLE", value: "1" }]);
	});

	it("replaces the kept result with the next check's", async () => {
		const { detect, registry } = serve();
		await detect();
		await detect();
		const status = await registry.request("toolchain.status", {});
		expect(
			status.ok && (status.value as { tools: unknown[] }).tools,
		).toHaveLength(9);
	});
});

describe("version parsing", () => {
	for (const id of ALL) {
		it(`reads ${id}'s version from its captured output (${CAPTURES[id].source})`, () => {
			const spec = TOOLS.find((t) => t.id === id);
			expect(spec).toBeDefined();
			expect(
				parseVersion(spec as (typeof TOOLS)[number], CAPTURES[id].output),
			).toBe(CAPTURES[id].version);
		});
	}

	it("asks each tool with the arguments the captures were made with", () => {
		for (const id of ALL) {
			expect(TOOLS.find((t) => t.id === id)?.args).toEqual(CAPTURES[id].args);
		}
	});

	it("reads nothing from output that has no version line", () => {
		for (const spec of TOOLS) {
			expect(parseVersion(spec, "")).toBeUndefined();
			expect(parseVersion(spec, "usage: tool [options]\n")).toBeUndefined();
		}
	});

	it("reads git's version from Apple's build too (from docs)", () => {
		const git = TOOLS.find((t) => t.id === "git");
		expect(
			parseVersion(
				git as (typeof TOOLS)[number],
				"git version 2.39.3 (Apple Git-145)\n",
			),
		).toBe("2.39.3");
	});
});

describe("the install table", () => {
	it("has one https page per tool, each on a listed host", () => {
		expect(TOOLS.map((t) => t.id)).toEqual([...ALL]);
		for (const spec of TOOLS) {
			const url = new URL(spec.installUrl);
			expect(url.protocol).toBe("https:");
			expect(INSTALL_HOSTS).toContain(url.hostname);
		}
		// Every listed host is used by some tool.
		for (const host of INSTALL_HOSTS) {
			expect(TOOLS.some((t) => new URL(t.installUrl).hostname === host)).toBe(
				true,
			);
		}
	});
});
