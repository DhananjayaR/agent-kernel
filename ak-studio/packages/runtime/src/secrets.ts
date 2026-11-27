// SecretMasker: hides known secret values in text before it leaves a service: error messages and details (the
// registry) and stream output (StreamHub). Values arrive through `add` (from P4 the SecretStore calls it;
// until then tests and fakes do, ruling 10). Masking is plain text matching: a value split across two writes
// is not caught. `maskError` masks every free-text field of a StudioError, for errors that leave a service.
// `maskJob`, `maskSession` and `maskCommandRecord` mask what JobService, SessionService and CommandRunner announce
// and list (P2 ruling 8), each in one place; `looksLikeSecretName` decides which environment variables a command
// record names without their value (ruling 17).
import type {
	CommandRecord,
	Job,
	Session,
	StudioError,
} from "@ak-studio/contract";

/** What a known value becomes. */
export const MASK = "••••";

/** Values shorter than this are not masked: too short to be a secret, too likely to match ordinary text. */
export const MIN_SECRET_LENGTH = 4;

export class SecretMasker {
	readonly #values = new Set<string>();

	/** Starts masking `value` (ignored when shorter than 4 characters). */
	add(value: string): void {
		if (value.length >= MIN_SECRET_LENGTH) this.#values.add(value);
	}

	/** Stops masking `value`. */
	remove(value: string): void {
		this.#values.delete(value);
	}

	/**
	 * Replaces each known value in `text` with "••••". Every occurrence of every value is found first, longest
	 * values first, and overlapping or nested occurrences are merged into one masked span, so no part of a
	 * secret shows when two secrets overlap.
	 */
	mask(text: string): string {
		if (this.#values.size === 0 || text.length === 0) return text;
		const spans: Array<[start: number, end: number]> = [];
		const longestFirst = [...this.#values].sort((a, b) => b.length - a.length);
		for (const value of longestFirst) {
			for (
				let at = text.indexOf(value);
				at !== -1;
				at = text.indexOf(value, at + 1)
			) {
				spans.push([at, at + value.length]);
			}
		}
		if (spans.length === 0) return text;
		spans.sort((a, b) => a[0] - b[0]);
		let out = "";
		let cursor = 0;
		let open: [number, number] | undefined;
		for (const span of spans) {
			if (open && span[0] <= open[1]) {
				open[1] = Math.max(open[1], span[1]);
				continue;
			}
			if (open) {
				out += MASK;
				cursor = open[1];
			}
			out += text.slice(cursor, span[0]);
			open = [span[0], span[1]];
		}
		if (open) {
			out += MASK;
			cursor = open[1];
		}
		return out + text.slice(cursor);
	}

	/**
	 * A copy of `error` with known values masked in every text a user sees or a log keeps: `message`, `detail`,
	 * `file` and `action.label`. The code, line and action's command are left alone.
	 */
	maskError(error: StudioError): StudioError {
		const masked: StudioError = { ...error, message: this.mask(error.message) };
		if (error.detail !== undefined) masked.detail = this.mask(error.detail);
		if (error.file !== undefined) masked.file = this.mask(error.file);
		if (error.action !== undefined) {
			masked.action = { ...error.action, label: this.mask(error.action.label) };
		}
		return masked;
	}
}

/**
 * A variable whose name contains one of these (in any case) is taken for a secret: a command record names it and
 * never keeps its value. Broad on purpose: hiding a harmless value costs less than showing a secret.
 */
export const SECRET_NAME_PARTS = Object.freeze([
	"KEY",
	"TOKEN",
	"SECRET",
	"PASSWORD",
	"PASSWD",
	"CREDENTIAL",
	"AUTH",
	"PRIVATE",
] as const);

/** Whether an environment variable's name looks like it holds a secret (SECRET_NAME_PARTS). */
export function looksLikeSecretName(name: string): boolean {
	const upper = name.toUpperCase();
	return SECRET_NAME_PARTS.some((part) => upper.includes(part));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null) return false;
	const proto = Object.getPrototypeOf(value);
	return proto === Object.prototype || proto === null;
}

/** `value` with every string in it masked, at any depth; keys and other values are kept. Plain data only. */
function maskStrings(value: unknown, masker: SecretMasker): unknown {
	if (typeof value === "string") return masker.mask(value);
	if (Array.isArray(value))
		return value.map((item) => maskStrings(item, masker));
	if (isPlainObject(value)) {
		return Object.fromEntries(
			Object.entries(value).map(([name, item]) => [
				name,
				maskStrings(item, masker),
			]),
		);
	}
	return value;
}

/**
 * A copy of `job` with known values masked in what a person reads: its title, progress label, the request's title,
 * summary, affected items and option labels, and every string in its result. Ids, kinds and the request's
 * `expectedName` (what the person must type to confirm) are left alone; its error is masked when it is stored.
 */
export function maskJob(job: Job, masker: SecretMasker): Job {
	const masked: Job = { ...job, title: masker.mask(job.title) };
	if (job.progress)
		masked.progress = {
			...job.progress,
			label: masker.mask(job.progress.label),
		};
	if (job.request) {
		const { request } = job;
		masked.request = {
			...request,
			title: masker.mask(request.title),
			summary: masker.mask(request.summary),
			affects: request.affects.map((item) => masker.mask(item)),
		};
		if (request.options)
			masked.request.options = request.options.map((option) => ({
				...option,
				label: masker.mask(option.label),
			}));
	}
	if (job.result !== undefined) masked.result = maskStrings(job.result, masker);
	return masked;
}

/** A copy of `session` with every string in its info masked; its error is masked when it is stored. */
export function maskSession(session: Session, masker: SecretMasker): Session {
	if (session.info === undefined) return { ...session };
	return { ...session, info: maskStrings(session.info, masker) };
}

/**
 * A copy of `record` with known values masked in its executable, arguments and folder, and the value of any
 * variable the masker now knows dropped (its name stays, shown as `NAME=[hidden]`).
 */
export function maskCommandRecord(
	record: CommandRecord,
	masker: SecretMasker,
): CommandRecord {
	return {
		...record,
		executable: masker.mask(record.executable),
		args: record.args.map((arg) => masker.mask(arg)),
		cwd: masker.mask(record.cwd),
		env: record.env.map((variable) =>
			variable.value === undefined ||
			masker.mask(variable.value) !== variable.value
				? { name: variable.name }
				: { ...variable },
		),
	};
}
