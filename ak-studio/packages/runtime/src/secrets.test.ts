// SecretMasker tests: known values (4 characters or more) become "••••" wherever they appear, overlapping values
// mask fully, and a removed value is shown again.
import type { CommandRecord, Job, Session } from "@ak-studio/contract";
import { describe, expect, it } from "vitest";
import {
	looksLikeSecretName,
	MASK,
	maskCommandRecord,
	maskJob,
	maskSession,
	SECRET_NAME_PARTS,
	SecretMasker,
} from "./secrets";

describe("SecretMasker", () => {
	it("masks every occurrence of each known value", () => {
		const masker = new SecretMasker();
		masker.add("hunter22");
		masker.add("s3cr3t");
		expect(masker.mask("pw=hunter22 again hunter22, key s3cr3t.")).toBe(
			"pw=•••• again ••••, key ••••.",
		);
		expect(MASK).toBe("••••");
	});

	it("leaves text alone when nothing is known, and returns empty text as is", () => {
		const masker = new SecretMasker();
		expect(masker.mask("nothing to hide")).toBe("nothing to hide");
		masker.add("abcd");
		expect(masker.mask("")).toBe("");
	});

	it("ignores values shorter than 4 characters", () => {
		const masker = new SecretMasker();
		masker.add("abc");
		masker.add("");
		expect(masker.mask("abc abcd")).toBe("abc abcd");
	});

	it("masks a value that contains another value fully (longest first)", () => {
		const masker = new SecretMasker();
		masker.add("abcd");
		masker.add("xxabcdyy");
		expect(masker.mask("[xxabcdyy] [abcd]")).toBe("[••••] [••••]");
	});

	it("masks two values that overlap in the text as one span", () => {
		const masker = new SecretMasker();
		masker.add("abcdef");
		masker.add("efghij");
		expect(masker.mask("<abcdefghij>")).toBe("<••••>");
	});

	it("matches values literally, not as patterns", () => {
		const masker = new SecretMasker();
		masker.add("a.b*c+(d)");
		expect(masker.mask("a.b*c+(d) aXbbbc(d)")).toBe("•••• aXbbbc(d)");
	});

	it("shows a value again once removed", () => {
		const masker = new SecretMasker();
		masker.add("hunter22");
		masker.remove("hunter22");
		masker.remove("never-added");
		expect(masker.mask("hunter22")).toBe("hunter22");
	});

	it("masks a StudioError's message, detail, file and action label, and keeps the rest", () => {
		const masker = new SecretMasker();
		masker.add("hunter22");
		const error = {
			code: "job.notFound",
			message: "pw hunter22",
			detail: "raw hunter22",
			file: "keys/hunter22.txt",
			line: 3,
			action: {
				label: "Rotate hunter22",
				commandId: "secrets.rotate",
				args: { n: 1 },
			},
		};
		expect(masker.maskError(error)).toEqual({
			code: "job.notFound",
			message: "pw ••••",
			detail: "raw ••••",
			file: "keys/••••.txt",
			line: 3,
			action: {
				label: "Rotate ••••",
				commandId: "secrets.rotate",
				args: { n: 1 },
			},
		});
		expect(error.message).toBe("pw hunter22"); // a copy, not changed in place
		expect(masker.maskError({ code: "c", message: "m" })).toEqual({
			code: "c",
			message: "m",
		});
	});
});

describe("looksLikeSecretName", () => {
	it("lists the parts a secret's name contains (the controller's list, verbatim)", () => {
		expect(SECRET_NAME_PARTS).toEqual([
			"KEY",
			"TOKEN",
			"SECRET",
			"PASSWORD",
			"PASSWD",
			"CREDENTIAL",
			"AUTH",
			"PRIVATE",
		]);
	});

	it("matches a name containing any part, in any case", () => {
		for (const name of [
			"OPENAI_API_KEY",
			"github_token",
			"ClientSecret",
			"DB_PASSWORD",
			"PASSWD",
			"GOOGLE_APPLICATION_CREDENTIALS",
			"AUTH_HEADER",
			"PRIVATE_PEM",
		])
			expect(looksLikeSecretName(name), name).toBe(true);
		for (const name of ["PATH", "HOME", "UV_CACHE_DIR", "LANG"])
			expect(looksLikeSecretName(name), name).toBe(false);
	});
});

describe("maskJob and maskSession", () => {
	const masker = new SecretMasker();
	masker.add("hunter22");
	const job: Job = {
		id: "job-hunter22",
		kind: "t.job",
		title: "Deploy hunter22",
		state: "waiting-for-user",
		progress: { step: 1, steps: 2, label: "Using hunter22" },
		request: {
			id: "request-1",
			kind: "confirm-by-name",
			title: "Use hunter22?",
			summary: "It sends hunter22",
			affects: ["hunter22 account"],
			expectedName: "hunter22",
			options: [
				{ id: "approve", label: "Send hunter22" },
				{ id: "deny", label: "Deny" },
			],
		},
		result: { line: "got hunter22", nested: [{ hunter22: "hunter22" }], n: 3 },
		commandIds: ["hunter22"],
		cancellable: true,
		survivesQuit: false,
		seq: 1,
	};

	it("masks a job's title, progress label, request words and every string in its result", () => {
		const masked = maskJob(job, masker);
		expect(masked.title).toBe(`Deploy ${MASK}`);
		expect(masked.progress?.label).toBe(`Using ${MASK}`);
		expect(masked.request?.title).toBe(`Use ${MASK}?`);
		expect(masked.request?.summary).toBe(`It sends ${MASK}`);
		expect(masked.request?.affects).toEqual([`${MASK} account`]);
		expect(masked.request?.options?.map((o) => o.label)).toEqual([
			`Send ${MASK}`,
			"Deny",
		]);
		// String values are masked, deeply; keys, numbers and ids are left alone.
		expect(masked.result).toEqual({
			line: `got ${MASK}`,
			nested: [{ hunter22: MASK }],
			n: 3,
		});
		expect(masked.id).toBe("job-hunter22");
		expect(masked.commandIds).toEqual(["hunter22"]);
		// The name the person types to confirm is what they must type: it is not masked.
		expect(masked.request?.expectedName).toBe("hunter22");
		// Values that are not plain objects (a Date, a Map) are kept as they are, not flattened.
		const at = new Date(0);
		const kept = maskJob(
			{ ...job, result: { at, set: new Set(["x"]) } },
			masker,
		);
		expect((kept.result as { at: Date }).at).toBe(at);
		expect((kept.result as { set: Set<string> }).set).toBeInstanceOf(Set);
		// The job itself is not changed.
		expect(job.title).toBe("Deploy hunter22");
	});

	it("masks a session's info, deeply", () => {
		const session: Session = {
			id: "s1",
			kind: "t.session",
			state: "running",
			info: { url: "http://x/?k=hunter22", list: ["hunter22"], port: 8 },
			commandIds: [],
			seq: 1,
		};
		expect(maskSession(session, masker).info).toEqual({
			url: `http://x/?k=${MASK}`,
			list: [MASK],
			port: 8,
		});
		expect(session.info).toEqual({
			url: "http://x/?k=hunter22",
			list: ["hunter22"],
			port: 8,
		});
	});

	it("masks a command record's executable, arguments and folder, and drops a value the masker now knows", () => {
		const record: CommandRecord = {
			id: "c1",
			source: "app",
			executable: "tool",
			args: ["--pw", "hunter22"],
			cwd: "/home/hunter22",
			env: [
				{ name: "PLAIN", value: "1" },
				{ name: "LATER", value: "hunter22" },
			],
			state: "running",
			startedAt: 1,
		};
		expect(maskCommandRecord(record, masker)).toEqual({
			...record,
			args: ["--pw", MASK],
			cwd: `/home/${MASK}`,
			env: [{ name: "PLAIN", value: "1" }, { name: "LATER" }],
		});
	});
});
