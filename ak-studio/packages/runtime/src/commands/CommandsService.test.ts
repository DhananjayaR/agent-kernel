// CommandsService tests, through a real ServiceRegistry (inputs and outputs parsed against the contract) over a
// CommandRunner on FakeProcessLauncher and a JobService: `commands.list` answers the app's records and one
// project's, and `commands.stop` has one path (ruling 19): a job's command is stopped by cancelling its job, which
// may refuse; a command with no job is stopped on its own.
import {
	commandsList,
	commandsStop,
	ERROR_CODES,
	type Job,
	job,
	jobCancel,
	jobRespond,
	jobsDismissInterrupted,
	jobsInterrupted,
	jobsList,
	ProjectId,
} from "@ak-studio/contract";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { EventBus } from "../events";
import { type JobContext, JobService } from "../jobs";
import {
	FakeClock,
	FakeProcessLauncher,
	FakeProjectFs,
	InMemoryJobRecordStore,
} from "../ports/fakes";
import { ServiceRegistry } from "../registry";
import { ProjectScopes } from "../scope";
import { SecretMasker } from "../secrets";
import { StreamHub } from "../streams";
import { CommandRunner } from "./CommandRunner";
import { CommandsService } from "./CommandsService";

const kindOf = (name: string, cancellable: boolean) =>
	job({
		name,
		input: z.strictObject({ projectId: ProjectId.optional() }),
		result: z.object({}),
		errors: [ERROR_CODES.projectNotOpen],
		title: "Runs a command",
		cancellable,
		survivesQuit: !cancellable,
	});
const runs = kindOf("t.runs", true);
const applies = kindOf("t.applies", false);
const kinds = { "t.runs": runs, "t.applies": applies } as const;

function serve() {
	const log = vi.fn();
	const masker = new SecretMasker();
	const events = new EventBus({ masker, log });
	const streams = new StreamHub({ masker, log });
	const scopes = new ProjectScopes({ masker, log });
	const launcher = new FakeProcessLauncher(() => ({ hang: true }));
	const commandRunner = new CommandRunner({
		launcher,
		streams,
		events,
		masker,
		clock: new FakeClock(),
		toolPath: () => "/opt/tools/bin",
	});
	const jobs = new JobService({
		events,
		streams,
		scopes,
		masker,
		records: new InMemoryJobRecordStore(),
		commandRunner,
		jobKinds: kinds,
		log,
	});
	const contexts: JobContext[] = [];
	const runner = async (_input: unknown, ctx: JobContext) => {
		contexts.push(ctx);
		await ctx.run({ executable: "uv", args: ["sync"], cwd: "/home/studio" });
		return {};
	};
	jobs.define("t.runs", runner).define("t.applies", runner);
	const registry = new ServiceRegistry({
		contract: {
			operations: {
				"commands.list": commandsList,
				"commands.stop": commandsStop,
				"job.cancel": jobCancel,
				"job.respond": jobRespond,
				"jobs.dismissInterrupted": jobsDismissInterrupted,
				"jobs.interrupted": jobsInterrupted,
				"jobs.list": jobsList,
				...kinds,
			},
			streams: {},
		},
		masker,
		log,
	});
	jobs.register(registry as never);
	registry.handle("t.runs", jobs.handler("t.runs") as never);
	registry.handle("t.applies", jobs.handler("t.applies") as never);
	// A JobService over test kinds stands in for the app's (CommandsService uses only `has` and `cancel`).
	new CommandsService({
		jobs: jobs as unknown as JobService,
		commandRunner,
	}).register(registry as never);
	registry.start();
	scopes.open("p1", {
		root: "/home/studio/p1",
		fs: new FakeProjectFs("/home/studio/p1"),
	});
	const jobState = (jobId: string) =>
		jobs.list().find((j: Job) => j.id === jobId)?.state;
	return { registry, commandRunner, launcher, jobs, contexts, jobState };
}

describe("CommandsService", () => {
	it("commands.list answers the app's records, and with a projectId that project's too", async () => {
		const { registry, commandRunner } = serve();
		void commandRunner.run({
			executable: "git",
			args: [],
			cwd: "/home/studio",
		});
		void commandRunner.run({
			executable: "uv",
			args: [],
			cwd: "/home/studio/p1",
			projectId: "p1",
		});
		const app = await registry.request("commands.list", {});
		expect(app).toMatchObject({
			ok: true,
			value: { records: [{ executable: "git" }] },
		});
		const p1 = await registry.request("commands.list", { projectId: "p1" });
		expect(
			p1.ok &&
				(p1.value as { records: { executable: string }[] }).records.map(
					(r) => r.executable,
				),
		).toEqual(["git", "uv"]);
	});

	it("commands.stop stops a command with no job by its own signal", async () => {
		const { registry, commandRunner } = serve();
		const running = commandRunner.run({
			executable: "server",
			args: [],
			cwd: "/home/studio",
		});
		const [record] = commandRunner.list();
		await expect(
			registry.request("commands.stop", { commandId: record?.id }),
		).resolves.toEqual({ ok: true, value: {} });
		await expect(running).resolves.toMatchObject({ stopped: true });
		expect(commandRunner.get(record?.id ?? "")?.state).toBe("stopped");
	});

	it("commands.stop on a job's command cancels the job, and the command ends stopped", async () => {
		const { registry, commandRunner, jobState } = serve();
		const started = await registry.request("t.runs", { projectId: "p1" });
		const jobId = (started.ok &&
			(started.value as { jobId: string }).jobId) as string;
		await vi.waitFor(() => expect(commandRunner.list("p1")).toHaveLength(1));
		const [record] = commandRunner.list("p1");
		expect(record?.jobId).toBe(jobId);
		await expect(
			registry.request("commands.stop", { commandId: record?.id }),
		).resolves.toEqual({ ok: true, value: {} });
		await vi.waitFor(() => expect(jobState(jobId)).toBe("cancelled"));
		expect(commandRunner.get(record?.id ?? "")?.state).toBe("stopped");
	});

	it("commands.stop on a command whose job cannot be cancelled answers job.notCancellable and leaves it running", async () => {
		const { registry, commandRunner, launcher } = serve();
		await registry.request("t.applies", {});
		await vi.waitFor(() => expect(commandRunner.list()).toHaveLength(1));
		const [record] = commandRunner.list();
		await expect(
			registry.request("commands.stop", { commandId: record?.id }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.jobNotCancellable },
		});
		expect(launcher.calls[0]?.signal.aborted).toBe(false);
		expect(commandRunner.get(record?.id ?? "")?.state).toBe("running");
	});

	it("commands.stop on a record it does not keep answers command.notFound", async () => {
		const { registry } = serve();
		await expect(
			registry.request("commands.stop", { commandId: "command-none" }),
		).resolves.toMatchObject({
			ok: false,
			error: { code: ERROR_CODES.commandNotFound },
		});
	});
});
