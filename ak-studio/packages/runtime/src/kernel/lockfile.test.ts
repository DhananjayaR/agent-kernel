// readLockedVersion's tests: the `agentkernel` package's version in `uv.lock` (P2 spec 2.4, source 2), from a lock
// shaped like the fixtures' (the runtime's tests may not touch the disk; projectOnDisk.test.ts reads the real ones),
// with nothing for a lock without it and LockUnreadableError for one that is not TOML.
import { describe, expect, it } from "vitest";
import { LockUnreadableError, readLockedVersion } from "./lockfile";

const lock = (version: string, name = "agentkernel") => `version = 1
revision = 3
requires-python = ">=3.12"

[[package]]
name = "${name}"
version = "${version}"
source = { registry = "https://pypi.org/simple" }

[package.optional-dependencies]
openai = [
    { name = "openai-agents" },
]

[[package]]
name = "support-triage"
version = "0.1.0"
source = { virtual = "." }
dependencies = [
    { name = "agentkernel", extra = ["openai"] },
]
`;

describe("readLockedVersion", () => {
	it("reads agentkernel's locked version", () => {
		expect(readLockedVersion(lock("0.10.2"))).toBe("0.10.2");
		expect(readLockedVersion(lock("0.9.3"))).toBe("0.9.3");
	});

	it("matches the name in any spelling PEP 503 treats as the same", () => {
		expect(readLockedVersion(lock("0.10.1", "AgentKernel"))).toBe("0.10.1");
	});

	it("answers undefined when the lock has no agentkernel package, or no packages", () => {
		expect(readLockedVersion(lock("1.0.0", "httpx"))).toBeUndefined();
		expect(readLockedVersion("version = 1\n")).toBeUndefined();
		expect(readLockedVersion("")).toBeUndefined();
	});

	it("throws LockUnreadableError for text that is not TOML", () => {
		expect(() => readLockedVersion("[[package]\nname =")).toThrow(
			LockUnreadableError,
		);
	});
});
