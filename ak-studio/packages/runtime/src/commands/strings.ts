// The recorded commands' copy, in one place (the copy rules: sentence case, OAK's words, what happened and then
// what to do): the info lines CommandRunner adds to a command's output, and the error for a command that is no
// longer listed.

export const commandsStrings = {
	notFound: (executable: string) =>
		`${executable} was not found. Install it, or check that it is on the path the Studio searches.`,
	stopped: "Stopped.",
	timedOut: (ms: number) =>
		`Stopped after ${formatSeconds(ms)}: the command took longer than it is allowed.`,
	launchFailed: (detail: string) => `The command could not run: ${detail}`,
	commandNotFound:
		"This command is no longer in the list. Run it again if you still need it.",
} as const;

function formatSeconds(ms: number): string {
	const seconds = Math.round(ms / 100) / 10;
	return seconds === 1 ? "1 second" : `${seconds} seconds`;
}
