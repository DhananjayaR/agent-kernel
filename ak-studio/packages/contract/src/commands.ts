// The recorded-command operations, served by the runtime's CommandsService over CommandRunner (P2 rulings 17 and
// 19): list the records the Commands panel shows, and stop a running command. A command run by a job is stopped
// by cancelling that job; one with no job is stopped on its own. Each start and end also arrives as a
// `command.recorded` event.
import "./zodConfig";
import { z } from "zod";
import { commandRecordSchema, ProjectId } from "./domain";
import { ERROR_CODES } from "./errors";
import { command, query } from "./shapes";

/** The app's records (no project), and with `projectId` that project's too, oldest first. */
export const commandsList = query({
	name: "commands.list",
	input: z.strictObject({ projectId: ProjectId.max(200).optional() }),
	output: z.object({ records: z.array(commandRecordSchema) }),
});

/** Stops a running command: cancels its job, or aborts it when it has none. A command that has ended is left as it is. */
export const commandsStop = command({
	name: "commands.stop",
	input: z.strictObject({ commandId: z.string().min(1).max(200) }),
	output: z.object({}),
	errors: [ERROR_CODES.commandNotFound, ERROR_CODES.jobNotCancellable],
});
