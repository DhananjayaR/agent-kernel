// What the status bar shows of the open project, worked out from `kernel.version` and `project.status` (P2 Task 15;
// P2 design gate row (b)), so the connected bar and the below-floor banner say the same, and each rule is tested on
// its own:
//
// - The version item's state: `resolving` while the version is read for the first time (nothing answered yet);
//   `unknown` with the state's reason and a next step that follows its cause (fix round 1) when it cannot be read, and also when the newest `kernel.resolve` of the
//   project failed (a failed resolve publishes no reading, and the quiet-toast ruling of P2 Task 12 shows it only
//   here); otherwise `known`, with a note: below the floor "read-only", above KNOWN_UP_TO "Studio update available",
//   not installed "not installed". A project known only by its constraint shows the constraint (">=0.10").
// - The upgrade command (kernel-catalog's, from the project's own dependency line; none without one) only below the
//   floor, raised to the floor as people read it ("0.10"). A newer project needs a newer Studio, not another OAK; a
//   not-installed one needs installing (`uv sync`), not an upgrade, so neither gets a command (Task 15 ruling).
// - The Python item: ready, none, or unreadable; and the file sync item: in sync, reading, or "{file} cannot be read".
import type {
	FileSync,
	KernelReading,
	OutputOf,
	PythonEnvironment,
} from "@ak-studio/contract";
import type {
	KernelVersionNote,
	KernelVersionSource,
	StatusBarState,
} from "@ak-studio/ui";
import {
	shortVersion,
	upgradeCommandFor,
} from "../../../shared/kernel/upgrade";
import { statusStrings } from "../strings";

/** The version item's state and the popover's details, from the project's reading. */
export type VersionView =
	| { status: "resolving" }
	| {
			status: "unknown";
			reason: string;
			/** What to do, by the cause (the popover's last line). */
			next: string;
	  }
	| {
			status: "known";
			/** The resolved version; absent when only the constraint is known. */
			version?: string;
			/** The constraint, shown when there is no resolved version (">=0.10"). */
			constraint?: string;
			note?: KernelVersionNote;
			source: KernelVersionSource;
			/** The floor as people read it ("0.10"). */
			floor: string;
			knownUpTo: string;
			/** Below the floor only, and only with a dependency line to build it from. */
			upgradeCommand?: string;
	  };

const SOURCE: Record<
	"environment" | "lock" | "constraint",
	KernelVersionSource
> = {
	environment: "installed",
	lock: "lock",
	constraint: "constraint",
};

/**
 * The version item's view: `failure` is why the version cannot be shown otherwise (the newest `kernel.resolve`
 * failed, or `kernel.version` itself did), which wins over the reading.
 */
export function versionViewOf(
	reading: KernelReading | undefined,
	failure?: string,
): VersionView {
	if (failure !== undefined)
		return {
			status: "unknown",
			reason: failure,
			next: statusStrings.unknownNext.failed,
		};
	const state = reading?.version;
	if (
		reading === undefined ||
		state === undefined ||
		state.state === "resolving"
	)
		return { status: "resolving" };
	if (state.state === "unknown")
		return {
			status: "unknown",
			reason: state.reason,
			next: statusStrings.unknownNext[state.cause ?? "other"],
		};
	const note: KernelVersionNote | undefined =
		state.support === "belowFloor"
			? "readOnly"
			: state.support === "newer"
				? "newer"
				: state.installed
					? undefined
					: "notInstalled";
	const constraintOnly =
		state.source === "constraint" && state.constraint !== undefined;
	const floor = shortVersion(reading.floor);
	const command =
		note === "readOnly"
			? upgradeCommandFor(reading.dependency, floor)
			: undefined;
	return {
		status: "known",
		...(constraintOnly
			? { constraint: state.constraint }
			: { version: state.version }),
		...(note === undefined ? {} : { note }),
		source: SOURCE[state.source],
		floor,
		knownUpTo: reading.knownUpTo,
		...(command === undefined ? {} : { upgradeCommand: command }),
	};
}

/** The project's Python and where it is, for the popover ("3.12.8 (.venv)"); "" with no environment that answered. */
export function pythonDetail(reading: KernelReading | undefined): string {
	if (reading?.pythonEnvironment !== "ready" || !reading.pythonVersion)
		return "";
	return statusStrings.pythonIn(reading.pythonVersion);
}

const PYTHON: Record<PythonEnvironment, StatusBarState> = {
	ready: { status: "passed", label: statusStrings.python.ready },
	none: { status: "not-set-up", label: statusStrings.python.none },
	unreadable: { status: "failed", label: statusStrings.python.unreadable },
};

/** The Python item; none before the version's first answer (the environment has not been asked yet). */
export function pythonItemOf(
	reading: KernelReading | undefined,
): StatusBarState | undefined {
	if (reading === undefined || reading.version.state === "resolving")
		return undefined;
	return PYTHON[reading.pythonEnvironment];
}

/** The file sync item, from `project.status`. */
export function fileSyncItemOf(
	status: Pick<OutputOf<"project.status">, "fileSync" | "unreadableFile">,
): StatusBarState {
	const states: Record<FileSync, StatusBarState> = {
		inSync: { status: "passed", label: statusStrings.fileSync.inSync },
		reading: { status: "running", label: statusStrings.fileSync.reading },
		unreadable: {
			status: "failed",
			label: statusStrings.fileSync.unreadable(
				status.unreadableFile ?? "pyproject.toml",
			),
		},
	};
	return states[status.fileSync];
}

/** The below-floor banner's title: the project's version (or its constraint) and the floor. */
export function belowFloorTitle(
	view: Extract<VersionView, { status: "known" }>,
): string {
	return view.version === undefined
		? statusStrings.belowFloor.titleConstraint(
				view.constraint ?? "",
				view.floor,
			)
		: statusStrings.belowFloor.title(view.version, view.floor);
}
