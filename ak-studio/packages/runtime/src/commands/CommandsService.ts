// CommandsService: serves the recorded-command operations over CommandRunner (P2 rulings 17 and 19).
// `commands.list` answers the app's records and, with a projectId, that project's. `commands.stop` has one path:
// a command run by a job that is still running is stopped by cancelling that job (which a kind that cannot be
// cancelled refuses with `job.notCancellable`); a command with no job, or whose job has ended, is stopped by its
// own abort signal. Listed in FEATURE_SERVICES; the `commands` domain is shared (ruling 4).
import type {
	HandlerInputOf,
	HandlerResultOf,
	Operations,
} from "@ak-studio/contract";
import type { FeatureDeps, FeatureService } from "../features";
import type { RequestRegistrar } from "../registry";

export class CommandsService implements FeatureService {
	readonly #deps: Pick<FeatureDeps, "jobs" | "commandRunner">;

	constructor(deps: Pick<FeatureDeps, "jobs" | "commandRunner">) {
		this.#deps = deps;
	}

	list({
		projectId,
	}: HandlerInputOf<Operations["commands.list"]>): HandlerResultOf<
		Operations["commands.list"]
	> {
		return { records: this.#deps.commandRunner.list(projectId) };
	}

	stop({
		commandId,
	}: HandlerInputOf<Operations["commands.stop"]>): HandlerResultOf<
		Operations["commands.stop"]
	> {
		const { commandRunner, jobs } = this.#deps;
		const record = commandRunner.get(commandId);
		if (record?.state === "running" && record.jobId !== undefined) {
			// Its job is cancelled (its signal stops the command), or refuses; an ended or unlisted job falls through.
			if (jobs.has(record.jobId) && jobs.cancel(record.jobId)) return {};
		}
		commandRunner.stop(commandId);
		return {};
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("commands.list", (input) => this.list(input));
		registry.handle("commands.stop", (input) => this.stop(input));
	}
}
