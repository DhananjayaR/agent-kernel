// The status bar's rules, one at a time: each version state, the upgrade command only below the floor (at the floor
// as people read it), the Python item's three states and the file sync item's three (ruling 22's wording).
import type { KernelReading, KernelVersionState } from "@ak-studio/contract";
import { describe, expect, it } from "vitest";
import {
	belowFloorTitle,
	fileSyncItemOf,
	pythonDetail,
	pythonItemOf,
	versionViewOf,
} from "./version";

const resolved = (
	over: Partial<Extract<KernelVersionState, { state: "resolved" }>>,
): KernelVersionState => ({
	state: "resolved",
	version: "0.10.2",
	source: "environment",
	installed: true,
	support: "supported",
	gateVersion: "0.10.2",
	...over,
});

const reading = (
	version: KernelVersionState,
	over: Partial<KernelReading> = {},
): KernelReading => ({
	version,
	pythonVersion: "3.12.8",
	pythonEnvironment: "ready",
	frameworks: ["openai"],
	extras: ["openai", "langgraph", "adk"],
	dependency: { extras: ["openai", "langgraph", "adk"] },
	knownUpTo: "0.10.2",
	floor: "0.10.0",
	...over,
});

describe("versionViewOf", () => {
	it("is resolving before any answer, and while the first is read", () => {
		expect(versionViewOf(undefined)).toEqual({ status: "resolving" });
		expect(versionViewOf(reading({ state: "resolving" }))).toEqual({
			status: "resolving",
		});
	});

	it("is unknown with the state's reason", () => {
		expect(
			versionViewOf(
				reading({ state: "unknown", reason: "pyproject.toml cannot be read." }),
			),
		).toMatchObject({
			status: "unknown",
			reason: "pyproject.toml cannot be read.",
		});
	});

	it("is unknown with a failed resolve's reason, whatever the last reading said", () => {
		expect(
			versionViewOf(reading(resolved({})), "The probe failed."),
		).toMatchObject({ status: "unknown", reason: "The probe failed." });
	});

	describe("the next step follows the cause (fix round 1)", () => {
		const nextOf = (cause?: "noDependency" | "noLowerBound" | "unreadable") => {
			const view = versionViewOf(
				reading({
					state: "unknown",
					reason: "r",
					...(cause === undefined ? {} : { cause }),
				}),
			);
			return view.status === "unknown" ? view.next : undefined;
		};

		it("an unreadable file: fix or save it", () => {
			expect(nextOf("unreadable")).toBe(
				"Fix pyproject.toml, or save it again: the Studio reads the version again when it changes.",
			);
		});

		it("no lower bound: add one, or install the project", () => {
			expect(nextOf("noLowerBound")).toBe(
				"Add a lower bound for agentkernel in pyproject.toml (such as agentkernel>=0.10.2), or install the project with uv sync.",
			);
		});

		it("no agentkernel line: add agentkernel", () => {
			expect(nextOf("noDependency")).toBe(
				"Add agentkernel to the project's dependencies with uv add agentkernel.",
			);
		});

		it("a failed version check: see the Commands panel", () => {
			const view = versionViewOf(reading(resolved({})), "The probe failed.");
			expect(view.status === "unknown" ? view.next : undefined).toBe(
				"Show the commands (the bottom panel's Commands tab) to see what the version check printed. The Studio checks again when pyproject.toml or uv.lock changes.",
			);
		});

		it("no cause given: when the Studio reads it again, and nothing about pyproject.toml's line", () => {
			expect(nextOf()).toBe(
				"The Studio reads the version again when pyproject.toml or uv.lock changes.",
			);
		});
	});

	it("is supported with no note and no command", () => {
		expect(versionViewOf(reading(resolved({})))).toEqual({
			status: "known",
			version: "0.10.2",
			source: "installed",
			floor: "0.10",
			knownUpTo: "0.10.2",
		});
	});

	it("is read-only below the floor, with the command raised to the floor as people read it", () => {
		expect(
			versionViewOf(
				reading(
					resolved({ version: "0.9.3", source: "lock", support: "belowFloor" }),
				),
			),
		).toMatchObject({
			version: "0.9.3",
			note: "readOnly",
			source: "lock",
			upgradeCommand: 'uv add "agentkernel[openai,langgraph,adk]>=0.10"',
		});
	});

	it("has no command below the floor without a dependency line", () => {
		const view = versionViewOf(
			reading(resolved({ version: "0.9.3", support: "belowFloor" }), {
				dependency: undefined,
			}),
		);
		expect(view).toMatchObject({ note: "readOnly" });
		expect("upgradeCommand" in view).toBe(false);
	});

	it("is newer with no command (it needs a newer Studio)", () => {
		const view = versionViewOf(
			reading(resolved({ version: "0.12.0", support: "newer" })),
		);
		expect(view).toMatchObject({ version: "0.12.0", note: "newer" });
		expect("upgradeCommand" in view).toBe(false);
	});

	it("shows a constraint-only project's constraint, not installed, with no command", () => {
		const view = versionViewOf(
			reading(
				resolved({
					version: "0.10.0",
					source: "constraint",
					installed: false,
					constraint: ">=0.10",
				}),
			),
		);
		expect(view).toEqual({
			status: "known",
			constraint: ">=0.10",
			note: "notInstalled",
			source: "constraint",
			floor: "0.10",
			knownUpTo: "0.10.2",
		});
	});

	it("titles the banner for a version, and for a constraint, never 'uses OAK >=…'", () => {
		const version = versionViewOf(
			reading(resolved({ version: "0.9.3", support: "belowFloor" })),
		);
		const constraint = versionViewOf(
			reading(
				resolved({
					version: "0.9.0",
					source: "constraint",
					installed: false,
					constraint: ">=0.9",
					support: "belowFloor",
				}),
			),
		);
		if (version.status !== "known" || constraint.status !== "known")
			throw new Error("not known");
		expect(belowFloorTitle(version)).toBe(
			"This project uses OAK 0.9.3. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
		expect(belowFloorTitle(constraint)).toBe(
			"This project asks for OAK >=0.9 and it is not installed yet. OAK Studio supports 0.10 and later, so it opens read-only.",
		);
	});
});

describe("the Python item", () => {
	it.each([
		["ready", "passed", "Python environment ready"],
		["none", "not-set-up", "No Python environment"],
		["unreadable", "failed", "Python environment cannot be read"],
	] as const)("%s reads %s, %s", (environment, status, label) => {
		expect(
			pythonItemOf(reading(resolved({}), { pythonEnvironment: environment })),
		).toEqual({ status, label });
	});

	it("is not shown before the first answer", () => {
		expect(pythonItemOf(undefined)).toBeUndefined();
		expect(pythonItemOf(reading({ state: "resolving" }))).toBeUndefined();
	});

	it("names the Python version and .venv in the popover only when the environment answered", () => {
		expect(pythonDetail(reading(resolved({})))).toBe("3.12.8 (.venv)");
		expect(
			pythonDetail(reading(resolved({}), { pythonEnvironment: "none" })),
		).toBe("");
	});
});

describe("the file sync item", () => {
	it.each([
		["inSync", undefined, "passed", "Files in sync"],
		["reading", undefined, "running", "Reading changes"],
		["unreadable", "pyproject.toml", "failed", "pyproject.toml cannot be read"],
	] as const)("%s reads %s", (fileSync, unreadableFile, status, label) => {
		expect(
			fileSyncItemOf({
				fileSync,
				...(unreadableFile ? { unreadableFile } : {}),
			}),
		).toEqual({ status, label });
	});
});
