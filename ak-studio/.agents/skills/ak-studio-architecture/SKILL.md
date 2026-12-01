---
name: ak-studio-architecture
description: >
  The architecture of Open Agent Kernel Studio (OAK Studio, `ak-studio/`, Electron and React): the layers and
  the boundary rules (the child_process rule among them), who owns each kind of data and the working-copy rule,
  one project per window (scopes, the per-project ProjectFs, read-only), the contract's four shapes (query,
  command, job, session), shared domains and the events, processes (CommandRunner, ctx.run, recorded commands),
  jobs (states, the JobContext API, commit, askBeforeStopping, the quit rule, crash records) and sessions, errors
  and their presentations, safe writes with revisions, capability gating and the unknown version state, feature
  services, FeatureDeps and createCore, and why the browser's mock transport serves what the app serves. Use this
  skill before changing anything under `ak-studio/packages/contract`, `packages/runtime`, `apps/desktop` or the
  renderer's `shared/`, before declaring an operation, and when a lint, boundary or contract test fails and you
  need to know which rule it enforces.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# OAK Studio architecture

This skill is the maintained source for the Studio's architecture. The design record it grew from,
`docs/specs/950-agent-kernel-studio-phase-1/implementation/architecture.md`, is frozen: where the two differ,
this skill and the code win. A change to a rule is made here, in the same PR as the code and the generator that
follow it.

Paths below are relative to `ak-studio/` unless they start with `docs/`. Commands run from `ak-studio/`.

Related skills: `ak-studio-new-feature` (adding a feature with the generators), `ak-studio-ui` (ground rules,
patterns and `packages/ui`), `ak-studio-kernel-capability` (the catalog and gating on it), `ak-studio-testing`
(which suite proves what, the fakes, the mock, end to end) and `ak-studio-design-gate` (before a screen is built).

## The workspace

| Member                    | What it is                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contract`       | Every operation and stream, its shape and schemas, the domain types and the error catalog. Imports only zod.                                                                                                                                                                                                                                                                                                                       |
| `packages/runtime`        | The browser-safe services core: `ServiceRegistry`, `ProjectScopes`, `SecretMasker`, `EventBus`, `StreamHub`, `CommandRunner`, `JobService`, `SessionService`, `CatalogCapabilityChecker`, the ports (`ProcessLauncher`, `ProjectFs`, `Watcher`, `RecentStore`, `JobRecordStore`, `Clock`) with in-memory fakes, the feature services (`packages/runtime/src/features.ts`) and `createCore` (`packages/runtime/src/core.ts`), the one factory the desktop and the mock build them with. |
| `packages/kernel-catalog` | The capability catalog: the entries (`CAPABILITIES`, `FLOOR`, `KNOWN_UP_TO`, `UNRELEASED` in `entries.ts`), `KERNEL_CATALOG`, the version comparison (`parseVersion`, `compareVersions`, `lowerBound`), `supportOf`, `effectiveVersion`, `upgradeCommand` and the drift check (`drift.ts`). Pure: it imports nothing outside itself. See `ak-studio-kernel-capability`.                                                                  |
| `packages/ui`             | The design system: presentational components only. See `ak-studio-ui`.                                                                                                                                                                                                                                                                                                                                                             |
| `apps/desktop`            | The Electron main process and preload: the IPC server, `AppService`, `WindowService`, `LinkService` (`app.openExternal`), `ProjectDialogService` (`project.chooseFolder`), the Node implementations of the ports in `src/main/infra/` (`NodeProcessLauncher` with `killTree.ts`, `NodeProjectFs`, `ChokidarWatcher`, `NodeRecentStore`, `NodeJobRecordStore`, and `toolPath`), desktop-only feature services, the quit rule and `closeGate`. |
| `apps/renderer`           | The React app: `app/` (`Root`, the shell, router, feature registry), `shared/` (bridge, query, stores, patterns, and the shared domains' hooks), `features/<name>/`.                                                                                                                                                                                                                                                              |

## Layers and boundaries

Arrows mean "may import": `app` → `features` → `shared` → `contract`; `app`, `features` and `shared` → `ui`;
runtime services → `contract`; desktop → `runtime`, `contract`.

| Layer                            | May import                                                                    | Must not import                                                           |
| -------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `packages/ui`                    | React, React Aria, Tailwind, its own `lib/`                                   | `@ak-studio/contract`, `@ak-studio/runtime`, `@ak-studio/kernel-catalog`, anything under `apps/`, anything that fetches data |
| `packages/contract`              | zod                                                                           | anything else, `@ak-studio/kernel-catalog` included (tests may also import vitest) |
| `packages/runtime`               | `@ak-studio/contract`, `@ak-studio/kernel-catalog`, zod, `smol-toml`, itself  | Node built-ins, `electron`, the renderer, `apps/desktop`                  |
| `apps/renderer/src/shared`       | `contract`, `ui`, `kernel-catalog`; `runtime` only inside `shared/bridge/` (the mock transport) | `features/`, `app/`                                                       |
| `apps/renderer/src/features/<a>` | `shared`, `ui`, `contract`                                                    | any other feature, `app/`, `electron`, Node built-ins, `runtime`          |
| `apps/renderer/src/app`          | everything in the renderer                                                    | `electron`, Node built-ins                                                |
| `apps/desktop`                   | `contract`, `runtime`, `kernel-catalog`, Node, Electron                       | nothing imports `apps/desktop` but itself                                 |

- Electron's values are imported only in `apps/desktop/src/main/index.ts` and `apps/desktop/src/preload/index.ts`
  (a type-only import is allowed anywhere in desktop). Everything else in main (services, the quit rule, the menu)
  takes Electron's values as arguments, so it is tested without Electron.
- **Processes start in one place.** `node:child_process` (either spelling) is imported only by
  `apps/desktop/src/main/infra/NodeProcessLauncher.ts` and its tree kill, `killTree.ts`. Everything else runs a
  process through `CommandRunner` ("Processes" below). Enforced twice: the dependency-cruiser rule
  `child-process-only-in-launcher` and Biome's restricted imports.
- Unit tests in the renderer may import `@ak-studio/runtime` (for its constants); nothing else in the renderer
  outside `shared/bridge/` may, stories included. So every renderer test and story imports `FakeClock` from
  `shared/bridge/mockTransport`, which re-exports the runtime's: one import that works in both, as
  `AboutScreen.test.tsx` and `AboutScreen.stories.tsx` do.
- Enforced by dependency-cruiser (`.dependency-cruiser.cjs`, `pnpm depcruise`, proved by `pnpm depcruise:selftest`)
  and Biome's `noNodejsModules` and restricted imports (`biome.json`). Both run in `pnpm lint`. A rule broken
  means the design is wrong; do not add an exemption.

## Where each kind of data lives

Every piece of data has one owner. The renderer never keeps a second copy that can silently disagree.

| Kind of data                                                          | Owner                          | How the renderer holds it                                            |
| --------------------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------- |
| Project and machine state (files, config, toolchain, recent projects) | Main-process services          | The query cache (TanStack Query), through `useStudioQuery`           |
| Streams (command output, logs, agent events)                          | `StreamHub`                    | The stream store: `useStream(streamId)`                              |
| Jobs and sessions                                                     | `JobService`, `SessionService` | The job and session stores, filled by events: `useJob`, `useSession` |
| UI state (selection, open panel)                                      | The renderer                   | The feature's Zustand store in `model/store.ts`                      |
| Working copies (a form or note being edited)                          | The renderer, briefly          | `useWorkingCopy`, under the working-copy rule                        |
| Preferences (theme, layout)                                           | `AppService`                   | Query cache; written by a command (`app.setTheme`, `app.setLayout`)  |
| Secrets                                                               | The project's secret provider  | Names and resolve state only; a value never travels to the renderer  |

Rules:

1. **No optimistic writes.** A save shows a pending state until the main process confirms it.
2. **A feature store holds UI state, not server data.** The only exception is a working copy.
3. **The working-copy rule.** A view may hold an editable copy of server data only while it is edited. The copy
   records the revision it was taken from, is written back by one command with that `baseRevision`, and is dropped
   once the write is confirmed and re-read. If the source changes underneath it, the copy is kept and flagged as
   conflicting, and the user chooses. Use `useWorkingCopy` (`apps/renderer/src/shared/working-copy/useWorkingCopy.ts`);
   never write your own. A view that holds a working copy mounts `UnsavedChangesGuard`
   (`apps/renderer/src/shared/patterns/UnsavedChangesGuard.tsx`); it never calls `useUnsavedBlocker` or
   `useUnsavedLabel` itself. The app has exactly one router blocker, so one dialog names every unsaved view.
4. **Every query key comes from the feature's key factory**, `keys("<feature>")` in `api/keys.ts`
   (`apps/renderer/src/shared/query/keys.ts`): `.app(...parts)` for app-level data (`[domain, ...parts]`),
   `.detail(projectId, ...parts)` for project data (`[domain, projectId, ...parts]`). Give each query its own parts.
5. **Invalidation is by domain event.** A service that changes something emits
   `events.emit({ type: "domain.changed", domain: "<feature>" })` (with `projectId` for project data). The renderer
   (`shared/events/connectEvents.ts`, wired once by the app) invalidates the queries under `[domain]` or
   `[domain, projectId]`. The renderer never reasons about file paths, and a feature never subscribes to events
   itself.
6. **Secret values never travel from main to the renderer.** Raw output and error detail are masked by
   `SecretMasker` before they cross the bridge. No output, job result, session info or event may have a field named
   `key`, `apiKey` or `token` (a contract test).

## One project per window

- `projectId` identifies the open project in every project-scoped operation. `ProjectScopes`
  (`packages/runtime/src/scope.ts`) holds one scope per open project; closing it disposes the project's watchers,
  sessions and jobs.
- A handler for a project-scoped operation calls `this.#deps.scopes.require(projectId)`, which throws
  `project.notOpen`. JobService does it for a job whose input has `projectId`. The scope's `root` is the project's
  folder (the `cwd` of a command run in it): `const { root } = this.#deps.scopes.require(projectId);`.
- Each scope holds its project's own `ProjectFs` (`scope.fs`, built by the host's factory `deps.projectFs(root)`;
  two open projects never share one; `scope.holds(fs)` says which it was opened with) and a `readOnly` flag.
  KernelService sets `readOnly` for a project below the OAK floor; `scope.fs` is a guard that then refuses every
  write with `project.readOnly` (reads go through). A write that does not go through `scope.fs` (a command that
  changes the project, P4's `uv add`) checks `scope.readOnly` itself.
- `ProjectService` (`packages/runtime/src/project/`) opens scopes: `project.open` builds the folder's ProjectFs with
  `deps.projectFs(root)`, detects it, opens the scope with that same ProjectFs, then closes the project that was
  open. The project's id is the first 16 hex characters of the SHA-256 of its root. While a project is open its
  folder is watched (the `Watcher` port; the watch ends with the scope): every batch emits
  `domain.changed { domain: "files", projectId }` (never a path), a batch naming the top-level `pyproject.toml` or
  `uv.lock` starts one `kernel.resolve` job (one more after a running one, never a parallel one; KernelService also
  runs one project's resolves one at a time), and one naming `.git/HEAD` reads the branch again. `project.status`
  answers the folder (`displayRoot`, home as `~`), the git branch (`git rev-parse` through CommandRunner, only when
  the toolchain found git and the folder has `.git`; read again for a project with none when `toolchain.detect` ends)
  and `fileSync`. A declined or cancelled open drops the new project's command records with its scope. `project.close` (and switching to another
  project) asks first when the project has jobs running, through `FeatureDeps.confirmClose` (the desktop's
  `closeGate`); then the scope is disposed within `QUIT_WAIT_MS`, whatever is left, and its command records and
  capability state are dropped. `project.close` closes only the window's project: any other id, including a folder
  whose open has not committed yet, is refused with `project.notOpen`, and an open whose project was closed during its
  version step ends cancelled. Tests that need a scope
  without the job still open one by hand
  (`scopes.open("support-triage", { root: "/projects/support-triage", fs: new FakeProjectFs("/projects/support-triage") })`).
- The main process owns which project is open (`project.current`), so a reload comes back to the same place. The
  renderer reads it with `useCurrentProject` (`apps/renderer/src/shared/project/currentProject.ts`); the app's
  `Root` (`apps/renderer/src/app/Root.tsx`) shows Welcome (the bare layout) with none and the shell with one, and
  `closeCurrentProject` (the shell's `shell.closeProject` command) sends `project.close`.

## The contract

`packages/contract` declares every operation once. There are four shapes and only four.

| Shape   | Use for                                                                   | Builder                                                                                | Renderer side                               |
| ------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| query   | Reading state; no side effects                                            | `query({ name, input, output, errors?, capability? })`                                 | `useStudioQuery`                            |
| command | One write that normally finishes in under a second                        | `command({ ... })`                                                                     | `useStudioMutation`                         |
| job     | Finite work that is slow, cancellable or has steps; it ends with a result | `job({ name, input, result, title, cancellable, survivesQuit, askBeforeStopping?, errors?, capability? })` | `useStartJob`, then `useJob`                |
| session | Something long-lived that runs until stopped; it has no result            | `defineSessionKind({ kind, args, info, errors? })`                                     | `useSession`, `startSession`, `stopSession` |

A feature's operations live in `packages/contract/src/<feature>.ts` (or `<domain>.ts` for a shared domain, below).
The worked example for a query and a job is `packages/contract/src/toolchain.ts`:

```ts
import "./zodConfig";
import { z } from "zod";
import { job, query } from "./shapes";

export const toolchainStatus = query({
	name: "toolchain.status",
	input: z.strictObject({}),
	output: z.object({
		tools: z.array(toolStateSchema).max(MAX_TOOLS),
		/** Milliseconds since the epoch when the last check ended. */
		checkedAt: z.number().int().nonnegative().optional(),
	}),
});

export const toolchainDetect = job({
	name: "toolchain.detect",
	input: z.strictObject({}),
	result: z.object({ tools: z.array(toolStateSchema).max(MAX_TOOLS) }),
	title: "Check the toolchain",
	cancellable: true,
	survivesQuit: false,
	// Read-only: quitting or closing the project stops it without asking.
	askBeforeStopping: false,
});
```

A command that writes on a revision has no P2 example yet (P4's config writes replace it); until then it is
About's, in `packages/contract/src/about.ts`:

```ts
export const aboutSetNote = command({
	name: "about.setNote",
	input: z.strictObject({
		note: z.string().max(10_000),
		baseRevision: Revision,
	}),
	output: z.object({ revision: Revision }),
	errors: [ERROR_CODES.fileChangedOnDisk],
});
```

Rules the tests hold you to:

- **A feature's contract file imports `./shapes`, `./domain` and `./errors`, never `./operations`** (that is an
  import cycle). `operations.ts` imports the feature's declarations and lists them. The generated file imports
  only `zod` and `./shapes`: add `import { Revision } from "./domain";` (or `ProjectId`, ...) and
  `import { ERROR_CODES } from "./errors";` yourself when the declarations use them.
- **Inputs are `z.strictObject` at every level** (an unknown key is `bridge.invalidInput`). **Outputs are plain
  `z.object`**, so undeclared fields are stripped before they cross the bridge. Bound what you can
  (`z.string().max(...)`, `z.int().min(...)`).
- The operation's `name` is `<feature>.<camelCaseVerb>`; its declaration is `<featureCamel><Name>`. Every request
  operation is in the `operations` map in `packages/contract/src/operations.ts`, sorted by name, keyed by its own
  name. `jobKinds` is derived from it. Session kinds go in `sessionKinds` by hand.
- `errors` lists only domain codes from `ERROR_CODES` (`packages/contract/src/errors.ts`). The bridge's own
  codes (`bridge.*`) and `internal.unexpected` are implicit and must not be listed. A job whose input has
  `projectId` lists `ERROR_CODES.projectNotOpen`.
- `capability` names a catalog id (`packages/runtime/src/capabilities.test.ts` checks every declared id exists), and
  an operation that names one has `projectId` in its input: the capability is checked against that project's
  version, and `ServiceRegistry.start()` refuses a gated operation without one.
- Types for handlers and hooks come from the contract, all imported from `@ak-studio/contract`:
  `HandlerInputOf<Operations["x.y"]>`, `HandlerResultOf<Operations["x.y"]>`, `JobResultOf<"x.y">`,
  `SessionArgsOf<"x.y">`, `SessionInfoOf<"x.y">`, `InputOf<"x.y">`, `OutputOf<"x.y">`, and `Revision`; so are the
  values `StudioFailure` and `ERROR_CODES`.
- Use `pnpm new:operation` to add a query, command or job (see `ak-studio-new-feature`). It writes the declaration,
  the map entry, the service method, the hook and their tests. Session kinds are written by hand.

**Shared domains.** Operations are named by domain, not by screen. Data that several renderer features read
(`project.*`, `kernel.*`, `toolchain.*`, `commands.*`) is a shared domain: its contract file
(`packages/contract/src/project.ts`) and runtime service (`ProjectService` in `packages/runtime/src/project/`) look
like a feature's, but its hooks live in `apps/renderer/src/shared/<domain>/api/` (`useProjectRecent`,
`useToolchainStatus`, `useKernelVersion`), keyed by `shared/<domain>/api/keys.ts`, and the features that show it
(`welcome`, `status`, `commands`) hold screens only. A shared job still has exactly one owning feature, which lists
it in its manifest's `jobs` (Welcome owns `toolchain.detect` and `project.open`; Status owns `kernel.resolve`).
`pnpm new:operation <domain> <name> --shared [--owner <feature>]` makes one.

**Events.** The `events` stream carries one union, `StudioEvent` (`packages/contract/src/domain.ts`):
`job.updated`, `session.updated`, `command.recorded` and `domain.changed { domain, projectId? }`. There is one
domain event type with a `domain` field, not one type per domain. `stream.read` carries one stream's chunks,
backlog first. The app subscribes once; features read the stores.

## Feature services

A feature's operations are served by one class: `packages/runtime/src/<feature>/<Feature>Service.ts`, built from
`FeatureDeps` (`packages/runtime/src/features.ts`) passed to its constructor:

| `FeatureDeps` field                                         | What it is                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `app`                                                       | `{ version, platform }`: the app's identity (`"browser"` under the mock)                      |
| `clock`                                                     | `Clock` (`now()`, `sleep(ms, signal?)`). Every wait goes through it, so tests use `FakeClock` |
| `projectFs`, `watcher`, `recent`                            | The ports (`recent`: the recent-projects list, `RecentStore`). `projectFs` is a factory, `(root) => ProjectFs`: a handler reads `scopes.require(projectId).fs`. The mock passes fakes (`FakeProjectFs`, `FakeWatcher`, `InMemoryRecentStore`); the desktop the real ones (`NodeProjectFs`, `ChokidarWatcher`, `NodeRecentStore`) |
| `commandRunner`, `home`, `toolPath`                         | `CommandRunner` runs, records and streams every process (`run({ executable, args, cwd, env?, timeoutMs? })`); a job's runner uses `ctx.run`, which adds the job's signal and id. `home` is the `cwd` of a command run with no project; `toolPath()` the PATH commands get |
| `jobs`, `sessions`, `streams`, `events`, `scopes`, `masker` | The core services                                                                             |
| `capabilities`                                              | The registry's `CatalogCapabilityChecker`: KernelService writes each open project's `KernelVersionState` into it |
| `log`                                                       | Where a service reports a failure it carries on from (masked by `createCore`)                 |
| `confirmClose`                                              | The host's answer to "close this project while these jobs run?" (`ClosePrompt`: `"close"` or `"stay"`): the desktop's `closeGate`, the mock's scripted `closePrompt.answer` |

`ToolchainService` (`packages/runtime/src/toolchain/ToolchainService.ts`) is the worked example:

```ts
export class ToolchainService implements FeatureService {
	readonly #deps: FeatureDeps;

	constructor(deps: FeatureDeps) {
		this.#deps = deps;
	}

	status(): HandlerResultOf<Operations["toolchain.status"]> {
		// ...
	}

	async detect(
		_input: HandlerInputOf<Operations["toolchain.detect"]>,
		ctx: JobContext,
	): Promise<JobResultOf<"toolchain.detect">> {
		// ...
	}

	register(registry: RequestRegistrar<Operations>): void {
		registry.handle("toolchain.status", () => this.status());
		this.#deps.jobs.define("toolchain.detect", (input, ctx) =>
			this.detect(input, ctx),
		);
		registry.handle(
			"toolchain.detect",
			this.#deps.jobs.handler("toolchain.detect"),
		);
	}
}
```

- Each operation's handler is a method. `register` is the class's **last member** (the generator inserts there
  and refuses otherwise).
- For a query or command without `--project`, the generator writes a handler with no input,
  `x(): HandlerResultOf<...>`, wired as `registry.handle("x.y", () => this.x())`. Once the operation has input,
  the method takes it and the `register` line passes it on; a handler that awaits (a Web Crypto digest) is
  `async` and answers a `Promise`. As `ProjectService.close` does for `project.close`, and `AboutService` for
  `about.setNote` (the revisioned write, kept until P4):

```ts
import {
	ERROR_CODES,
	type HandlerInputOf,
	type HandlerResultOf,
	type Operations,
	type Revision,
	StudioFailure,
} from "@ak-studio/contract";

	async setNote({
		note,
		baseRevision,
	}: HandlerInputOf<Operations["about.setNote"]>): Promise<
		HandlerResultOf<Operations["about.setNote"]>
	> {
		// ...
	}

	// in register:
	registry.handle("about.setNote", (input) => this.setNote(input));
```
- The service's factory, `(deps) => new XService(deps)`, is listed in `FEATURE_SERVICES` in
  `packages/runtime/src/features.ts`. `createCore` (`packages/runtime/src/core.ts`) builds the registry, the core
  services and every feature service; the desktop's `registerServices` (`apps/desktop/src/main/services/registerServices.ts`)
  and the mock transport both build on it and add only their own handlers, so the browser serves exactly what the
  app serves.
- To fail with a code, throw `new StudioFailure({ code: ERROR_CODES.x, message })`; `StudioFailure` and
  `ERROR_CODES` are imported from `@ak-studio/contract`. Anything else thrown becomes `internal.unexpected`.
  Exceptions never cross the bridge: the registry converts them.
- Runtime code is browser-safe: no `node:*` import. For a hash use Web Crypto (`crypto.subtle.digest`), as
  `AboutService` does. Processes, files and watching go through the ports.
- A query or command whose handler needs Node or Electron goes in a desktop-only service,
  `apps/desktop/src/main/services/<Feature>Service.ts` (`pnpm new:operation ... --desktop`), registered in
  `registerServices.ts` with `registry.register(new XService(core.deps))`. The mock answers it from a fixture in
  `apps/renderer/src/shared/bridge/desktopFixtures.ts`. A job is never desktop-only.
- Copy a service needs (error messages, step labels, output lines, a job's question) lives in
  `packages/runtime/src/<feature>/strings.ts`, exporting `<featureCamel>Strings` (`scratchPadStrings`). About does
  this: `packages/runtime/src/about/strings.ts` exports `aboutStrings`, the demo job's steps, its output line and
  question, and the note's stale-write message; `packages/runtime/src/project/strings.ts` exports `projectStrings`
  (the open job's step labels). The renderer feature's own `strings.ts` takes the same name for the copy its screen
  shows; the two never meet, since a renderer feature cannot import the runtime. The module's shape, as the
  renderer's generated `strings.ts` and `aboutStrings` have it: one object, keys named for what the text is, each
  error message named for its situation (the stale write is `noteChanged` in About, so `padChanged` for a pad), a
  function for text built from values, and a top comment saying whose copy it is:

  ```ts
  // The Scratch pad service's copy: the stale-write error's message.
  export const scratchPadStrings = {
  	padChanged:
  		"The pad changed since you opened it. Your text is kept: compare it with the new text and save again.",
  } as const;
  ```

  Do not import anything from `about/`: the About feature is a throwaway slice, kept through P2 for the session
  and the revisioned write it alone shows (owner decision C) and deleted in P8. Its tab exists only in development and e2e builds
  (`__STUDIO_DEV__`).
- `ServiceRegistry.start()` fails when a declared operation has no handler, so a missing registration fails at
  start-up and in `apps/desktop/src/main/services/registerServices.test.ts`.

### Testing a service

The generator writes `<Feature>Service.test.ts` with a `serve()` helper. It builds the service on real core
services and a `FakeClock`, and starts a registry serving the feature's operations, the shared job and session
operations (`job.cancel`, `job.respond`, `jobs.list`, ...) and `stream.read`. It returns
`{ registry, jobs, sessions, streams, events, scopes, clock, launcher, commandRunner, lines, runUntil, stepOnce, names }`
(`launcher` is the FakeProcessLauncher behind `commandRunner`: script it for a command the service runs). **`serve()` is the
helper to extend**:
when a test needs something more, return it from `serve()` rather than writing a second helper.

- Call an operation as the renderer does: `await registry.request("<feature>.<name>", input)`, which answers
  `{ ok: true, value }` or `{ ok: false, error }` (`BridgeResult`). The registry is untyped, so `value` is
  `unknown` and `read.value.revision` fails the typecheck (TS18046). Narrow on `ok`, then cast `value`, as
  `ToolchainService.test.ts` and `jobs.test.ts` do:
  `if (!read.ok) throw new Error(read.error.code);` then
  `const { revision } = read.value as OutputOf<"<feature>.<name>">;` (`OutputOf` from `@ak-studio/contract`; an
  inline shape such as `as { jobId: string }` is the same). A whole-answer assertion
  (`expect(answer).toEqual({ ok: true, value: {...} })`) needs no cast.
- The generated case per operation ("answers `<op>`", "runs one `<op>` job ... to its result") expects `value: {}`
  or `result: {}`, and fails once the schemas are filled in. Change it in place to the real answer (or replace it
  with the real tests); never leave it asserting `{}`. A test of the service's copy imports the strings module
  from `./strings` (`import { <featureCamel>Strings } from "./strings";`).
- A domain event: `const emit = vi.spyOn(events, "emit")`, then
  `expect(emit).toHaveBeenCalledWith({ type: "domain.changed", domain: "<feature>" })`.
- A runner that sleeps: `await runUntil("succeeded")` moves the clock a second at a time until the job (the oldest
  listed, or `runUntil(state, jobId)`) reaches the state, and returns the job; `runUntil("waiting-for-user")` stops
  at its question. For one step exactly, `await stepOnce(ms)`: it waits until the runner sleeps on the clock, then
  moves it `ms`. A bare `clock.advance(ms)` straight after starting a job can run before the runner reaches its
  sleep, and then moves nothing. A runner that never sleeps (one that only awaits `ctx.run`) ends by itself and
  needs no clock move: `runUntil("succeeded")` returns as soon as the job has finished.
- A cancel: `await registry.request("job.cancel", { jobId })`.
- A job's output: `await lines(jobs.list()[0]?.streamId)` answers the lines written so far.
- A command the service runs: script `launcher` (a `FakeProcessLauncher`) before the call. Which fake to use for
  what, the mock and end to end are in `ak-studio-testing`.
- After your edits, `pnpm format` then `pnpm lint`; "No fixes applied" from `pnpm format` is normal when your code
  is already formatted. On a loaded machine (`uptime` well above `nproc`, about 10 on 12 cores) start
  `pnpm test:storybook` with `--maxWorkers=2`: at the default it times out in stories you never touched.
  `pnpm test` stops at the first failing member, so one flake hides every member after it: under load run
  `pnpm -r --no-bail --if-present test` and then the tail steps. The commands, and the rest of running the suites,
  are in "Running under load" in `ak-studio-testing`. Biome's `pnpm format` also sorts the import lines you add.

## Processes

Every process the Studio starts is run by `CommandRunner` (`packages/runtime/src/commands/CommandRunner.ts`),
over the `ProcessLauncher` port (`NodeProcessLauncher` on the desktop, `FakeProcessLauncher` in tests and the
mock), so recording, line assembly and masking are the same in both.

- `run({ executable, args, cwd, env?, timeoutMs?, signal?, projectId?, jobId? })` answers
  `{ commandId, exitCode, durationMs, stopped, notFound, stdout }`. The arguments go to the process as a list,
  never through a shell. `cwd` is the project folder, or `FeatureDeps.home` with no project. The PATH comes from
  `toolPath()` on every run (the app's own PATH plus `~/.local/bin` and `~/.cargo/bin` on the desktop). `stdout`
  holds the first 64 KB for a caller that reads an answer (a version); it is not masked, so it never crosses the
  bridge as it is.
- In a job, use `ctx.run(request)`: it adds the job's signal, id and project, notes the command in the job's
  `commandIds`, and stops it when the job is cancelled. A program that is not found does not throw: `run` answers
  `notFound: true` (exit code `null`) and the record ends `ended` with `notFound: true`, so the job ends however the runner goes on
  (`succeeded` when it returns a result, `failed` only if it throws). Outside a job (ProjectService reading the git branch) call
  `this.#deps.commandRunner.run(...)` with a signal of your own.
- Each run is a recorded command (`CommandRecord`, `packages/contract/src/domain.ts`), announced as
  `command.recorded` when it starts and ends and listed by `commands.list`: its program, arguments, folder, extra
  variables by name (a value only when it cannot be a secret: `NAME=[hidden]` otherwise), `state` (`running`,
  `ended`, `stopped`), `notFound` when the program was not found, and its output on its own stream (the last
  `COMMAND_BACKLOG_LINES`, 10,000). At most `COMMAND_RECORDS_KEPT` (500) are kept; a project's are dropped when it
  closes.
- **"Stop" has one path.** `commands.stop` cancels the job that owns the command, so the job ends `cancelled`; a
  command with no job is stopped on its own. A stopped process tree gets a terminate signal, then a kill three
  seconds later.
- Something that changes the project by running a command (P4's `uv add`) checks `scope.readOnly` first: the
  read-only guard covers only writes through `scope.fs`.

## Jobs

`Job` (`packages/contract/src/domain.ts`) has `state`: `queued`, `running`, `waiting-for-user`, then `succeeded`,
`failed` or `cancelled`. JobService (`packages/runtime/src/jobs.ts`) owns it and announces every change as
`job.updated` with a rising `seq`.

A runner is `(input, ctx: JobContext) => Promise<result>`. `JobContext`:

| Member                                                                                          | Use                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jobId`, `projectId`                                                                            | The job's id; the project from the input's `projectId`                                                                                                        |
| `signal`                                                                                        | Aborted on cancel (by the user, quit or project close). Pass it to every wait: `this.#deps.clock.sleep(ms, ctx.signal)`                                       |
| `step(step, steps, label)`                                                                      | Progress: step `step` of `steps`, labelled. The job then carries `progress: { step, steps, label }` (`JobProgress` in `domain.ts`), so a test reads `jobs.list()[0]?.progress?.label` |
| `stream.write(channel, text)`                                                                   | A line of output (`"stdout"`, `"stderr"` or `"info"`), masked by StreamHub                                                                                    |
| `confirm({ title, summary, affects?, destructive?, expectedName?, approveLabel?, denyLabel? })` | Asks approve or deny; resolves `true` or `false`. With `expectedName` it is `confirm-by-name`; `destructive` needs it. Labels say what happens ("Apply plan") |
| `ask(request)`                                                                                  | Any `UserRequest` (`permission`, `choice`); one open at a time                                                                                                |
| `cancel()`                                                                                      | Ends the job `cancelled` from inside the runner (a denied confirm). It throws, so nothing after it runs                                                       |
| `commit()`                                                                                      | The point of no return (`project.open` before it switches projects): from here `job.cancel` is refused (`job.notCancellable`, "finishing") and the job is announced not cancellable; on a job already cancelled it throws the cancel instead. Quitting and closing the project never cancel it: they wait for it (the plan's `finishing`) |
| `run({ executable, args, cwd, env?, timeoutMs? })`                                               | Runs a process through `CommandRunner` with the job's signal and id: recorded, noted in `commandIds` as it starts, stopped when the job is cancelled. Answers `{ commandId, exitCode, durationMs, stopped, notFound, stdout }` |
| `addCommand(commandId)`                                                                         | Notes a recorded command; `run` calls it for you. It is written to the crash record                                                                          |

P2's runners show `ctx.run` (`ToolchainService.detect`: one command per tool, four at a time) and `ctx.commit()`
(`ProjectService.open`: it commits before it closes the open project and switches). No P2 job asks the user, so the
approval example is still About's demo job (P8 deletes it):

```ts
async demoJob(ctx: JobContext): Promise<JobResultOf<"about.demoJob">> {
	const { steps, stepLine, confirm } = aboutStrings;
	for (const [index, label] of steps.entries()) {
		const step = index + 1;
		if (step === steps.length && !(await ctx.confirm(confirm))) ctx.cancel();
		ctx.step(step, steps.length, label);
		ctx.stream.write("stdout", stepLine(step, steps.length, label));
		await this.#deps.clock.sleep(ABOUT_STEP_MS, ctx.signal);
	}
	return { steps: steps.length };
}
```

- Register a kind with `this.#deps.jobs.define(name, (input, ctx) => this.x(input, ctx))`, then
  `registry.handle(name, this.#deps.jobs.handler(name))`. The handler answers `{ jobId }` at once.
- **Answering** is only `job.respond` (the approval pattern sends it). A denied `confirm` should end the job with
  `ctx.cancel()`: the user stopped it, nothing failed.
- **Serialising.** Jobs of one kind on one project run one at a time, in order.
- **Reload.** A reloaded window calls `jobs.list` and reattaches to running jobs and their streams; it also lists
  `commands.list` (the app's records and the open project's) into the recorded-command store
  (`shared/commands-log/commandStore.ts`: `useCommandStore`, `useCommands(projectId?)`, newest wins by state then
  `startedAt`, the selection and the job filter). The store drops a closed project's records itself when
  `project.current` moves away (no final event comes for them), and reads a stream the main process no longer keeps
  as "output no longer kept" (`outputKept`), not as an error.
- **Quit rule** (`apps/desktop/src/main/quit.ts`, native dialogs from `index.ts`). Unsaved work is asked about
  first. Jobs with `survivesQuit: false` are cancelled after asking. A started job with `survivesQuit: true` blocks
  quit (Wait, or a warned "quit anyway"). A job that has committed is neither asked about nor cancelled: quit waits
  for it. A job whose kind says `askBeforeStopping: false` (a read-only detection the app starts by itself:
  `toolchain.detect`, `kernel.resolve`) loses nothing when stopped, so it is cancelled without a question (the plan's
  `cancelSilently`); the default is `true`. Set `survivesQuit: true` only where killing the process risks damage
  (`terraform apply`). Cancelling and stopping get 5 seconds (`QUIT_WAIT_MS`, exported by the runtime). Closing a
  project follows the same rule for that project's jobs: `closeGate` (`apps/desktop/src/main/closeGate.ts`) asks
  with the same questions (`askAboutJobs`, shared with the quit rule), and `JobService.projectPlan(projectId)`
  splits them as `quitPlan()` does. In the mock, the answer is scripted (`closeAnswer`, then
  `backend.closePrompt.answer`).
- **Crash records.** JobService writes a record when a job starts and removes it when it ends
  (`NodeJobRecordStore`, one file per job in `<userData>/jobs/`). A record left at the next launch is listed by
  `jobs.interrupted` and shown by the owning feature's screen with `<InterruptedJobs kinds={[...]} />`, which shows
  only the records of the open project or of no project.
- **Ownership.** The feature that owns a job kind lists it in its manifest's `jobs` and names a `show` command; the
  background job notice uses both. A registry test fails unless every contract job kind has exactly one owner.
- Renderer: `useStartJob("x.y").start(input)` (or `startJob` outside React) answers the id; read the job with
  `useJob(jobId)` or `useJobStore`, and a screen's jobs with `useJobIdsToShow(kinds)` (`shared/jobs/jobStore.ts`);
  show them with `JobProgress` / `JobProgressList`, which also renders the question.

## Sessions

`Session.state`: `starting`, `running`, `stopping`, then `stopped` or `failed`. One per kind per project.

- Declare the kind with `defineSessionKind` in the feature's contract file and add it to `sessionKinds` in
  `operations.ts` by hand (`args` is an input, so strict; `info` is an output, so plain).
- Give its starter in the service's `register`: `this.#deps.sessions.define(kind, (args, ctx) => this.start(args, ctx))`.
  The starter answers a `SessionHandle`: `{ info, stop() }`. `SessionContext` has `sessionId`, `projectId`,
  `signal` (a stop while starting), `stream.write`, `addCommand` and `fail(error)` (it stopped by itself).
- Renderer: `useSession(kind)`, `startSession({ kind, args })`, `stopSession(id)`
  (`shared/sessions/sessionStore.ts`), shown with `SessionControl`. `features/about/api/useAboutTicker.ts` is the
  hand-written hook to copy.
- All sessions stop when their project scope is disposed; sessions alone are stopped at quit without asking.

## Streams

- A stream belongs to a job, a session or a recorded command and is addressed by `streamId`.
- StreamHub batches chunks (one message per stream per frame at most), keeps a bounded backlog
  (`DEFAULT_BACKLOG_LINES`, 5,000) and masks secrets. A late subscriber gets the backlog first.
- The renderer's stream store keeps 5,000 lines per stream (`STREAM_BUFFER_LINES`); `useStream(streamId)` reads it
  and `StreamingList` shows it.

## Errors

`StudioError` (`packages/contract/src/errors.ts`): `code` (from `ERROR_CODES`), `message` (what to do next,
sentence case), optional `detail` (raw, masked, collapsed), `file` and `line`, and `action` (an app command to run
next).

- A failure crosses the bridge as a value. In the renderer it arrives as a `StudioFailure` whose `.error` is the
  `StudioError`.
- **Adding a code** means three edits: the code in `ERROR_CODES`, its title in `errorStrings.titles`
  (`apps/renderer/src/shared/errors/strings.ts`) and its entry in `ERROR_PRESENTATIONS`
  (`apps/renderer/src/shared/errors/presentation.ts`), with a placement. The map's type fails the typecheck when one
  is missing. Prefer an existing code when it says what happened.
- Placement: `inline` for a field or a control, `banner` for a view, `toast` only for something that finished in
  the background.
- Show any error with `<ErrorView error={...} />` (`shared/patterns/ErrorView.tsx`). Never render raw error text
  yourself, and never "Something went wrong".

## Safe writes and revisions

- Every read of a file-backed resource answers a `revision`: the SHA-256 of the content as 64 lowercase hex
  characters (`Revision` in `packages/contract/src/domain.ts`).
- Every command that writes carries the `baseRevision` it was edited from. If the current revision differs, it
  fails with `file.changedOnDisk`. **The error carries no content**: the renderer re-reads the query for the new
  content and revision, and the working copy keeps the user's edits, flagged as conflicting.
- Files go through `ProjectFs` (`packages/runtime/src/ports/projectFs.ts`): `read(path)` answers
  `{ content, revision }`, `write(path, content, baseRevision)` answers `{ revision }` or throws
  `FileChangedOnDiskFailure`. Its `current` content stays in the main process; let it propagate and the registry
  sends only the `StudioError`. Writes are atomic (temporary file, then rename).
- **Test that the error carries no content** by matching the whole answer exactly, so no extra field can pass, and
  by checking the refused text is nowhere in it, as `AboutService.test.ts` does for `about.setNote`:
  `expect(stale).toEqual({ ok: false, error: { code: "file.changedOnDisk", message: strings.padChanged } })` and
  `expect(JSON.stringify(stale)).not.toContain("<the refused text>")`.
- A revision over something held in memory (as `about.setNote` does) is computed with Web Crypto by a helper in the
  feature's own service file, `packages/runtime/src/<feature>/<Feature>Service.ts`. There is no shared helper.
  Write it as `noteRevision` in `packages/runtime/src/about/AboutService.ts` is written (read it; do not import it),
  named for your feature, and export it so the service test can use it:

```ts
export async function padRevision(text: string): Promise<Revision> {
	const bytes = new TextEncoder().encode(text);
	const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
	return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
```

Await the digest first, then compare `baseRevision` and write with no `await` in between, so two writes on one
base cannot both win. Emit `domain.changed` after the write. The starting (empty) value's revision is a constant
beside the helper, `EMPTY_<X>_REVISION`, as `EMPTY_NOTE_REVISION` is in `AboutService.ts`; the service starts on it
(`#revision: Revision = EMPTY_PAD_REVISION`), and it is the one digest written out:

```ts
/** The revision of the empty pad: the SHA-256 of "" (a test checks the helper against it). */
export const EMPTY_PAD_REVISION: Revision =
	"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
```

- **Revisions in tests.** In the service test, compute each expected revision with the same helper
  (`await padRevision("hello")`) rather than hard-coding a digest, and check the helper once against the constant:
  `expect(await padRevision("")).toBe(EMPTY_PAD_REVISION)`. A renderer hook test cannot import the helper
  (`@ak-studio/runtime` does not export feature services' helpers): take the base revision from a read through the
  mock's typed transport, `const { revision } = await backend.transport.request("<feature>.<read>", {})`
  (`backend` from `createMockBackend()`, or `connectMock().backend`), and check the write's answered revision
  against the next read's. Type the write's answer with `OutputOf`, adding
  `import type { OutputOf } from "@ak-studio/contract";` to the hook test (the generated one does not import it):
  `let written: OutputOf<"<feature>.<write>"> | undefined;`, then
  `await act(async () => { written = await result.current.mutateAsync({ ...input, baseRevision }); });`. (About's
  own hook test writes the two digests out; do not copy that.)
- **The read hook's test** asserts the content and the revision's form, never a digest written out. The generated
  test expects `data` to equal `{}`; replace that with:

  ```ts
  await waitFor(() => expect(result.current.data?.text).toBe(""));
  expect(result.current.data?.revision).toMatch(/^[0-9a-f]{64}$/);
  ```

  That form holds for a revision the service computes with Web Crypto (an in-memory value). A file read on the mock
  goes through `FakeProjectFs`, whose revisions are not SHA-256: there, compare with a second read through the
  transport (`(await backend.transport.request("<feature>.<read>", input)).revision`).

- In the view: `useWorkingCopy({ value, revision, write, reread })`, with `ChangedOnDisk` and
  `UnsavedChangesGuard` over it (see `NoteSection` in `features/about/screens/AboutScreen.tsx`).

## Capability gating

- An operation that needs a kernel feature names its catalog id in `capability`. The registry refuses it with
  `kernel.capabilityUnavailable` when the project's version lacks it, and fails closed when no checker is set.
  `createCore` builds the checker (`CatalogCapabilityChecker`, `packages/runtime/src/capabilities.ts`) over the
  catalog the host passes (`KERNEL_CATALOG`); KernelService (`packages/runtime/src/kernel/`) writes each open project's
  `KernelVersionState` into it: from `uv.lock` and `pyproject.toml` first, then from the project's own interpreter
  (`kernel.version` answers the last; `kernel.resolve` reads it again). Show `version.version`, gate on
  `version.gateVersion`: they differ for a version newer than the Studio knows.
- Unknown is not "no project": with a project open whose version is not known yet or cannot be read, the registry
  answers `kernel.versionUnknown` and every gate shows "OAK version unknown" (`CatalogProvider`'s `versionKnown`
  false). When the version state says why (`unknown` with a `reason`: no lower bound, `pyproject.toml` unreadable),
  the refusal's message and every gate carry that reason, which says what to do (`CapabilityChecker.unknownReason`,
  the provider's `unknownReason`); only while it is still being read do they say to wait. With no project open nothing
  is gated.
- The app's `Root` (`apps/renderer/src/app/Root.tsx`) mounts the `CatalogProvider` above the shell from
  `useKernelCatalog(projectId)` (`shared/kernel/useKernelCatalog.ts`): `version` is what notices show (a
  constraint-only project's constraint, `>=0.10`, never its padded lower bound), `gateVersion` what gates compare
  (KNOWN_UP_TO for a newer project); `upgradeCommand` is kernel-catalog's `upgradeCommand(dependency, since)` only
  when `kernel.version` has a `dependency` and the project is not newer; `openDocs` goes through `app.openExternal`.
- In the renderer: `useCapability(id)` answers `available`, `needs-upgrade`, `removed` or `unknown`
  (`shared/capability/capability.tsx`); wrap the tab, section or control in
  `<CapabilityGate id="..." size="tab | section | control">` (`shared/patterns/CapabilityGate.tsx`). No feature
  writes its own version check, and nothing is hidden.
- A manifest lists the capabilities it uses in `capabilities`; an app command may name one in `capability` (the
  palette lists it with the gate's reason and `runCommand` refuses it). A test checks each id is in the catalog
  (for operations, `packages/runtime/src/capabilities.test.ts`; for manifests and commands,
  `apps/renderer/src/app/registry.test.ts`).
- **Below the floor** (`FLOOR`, OAK 0.10.0) a project opens read-only: KernelService sets `scope.readOnly`, every
  write through `scope.fs` fails with `project.readOnly`, and the status feature shows the banner with the upgrade
  command. A project newer than `KNOWN_UP_TO` gates as `KNOWN_UP_TO` and shows "Studio update available".
- How to add, change or retire a catalog entry, gate an operation, a command or a view, and what belongs in the
  catalog at all: `ak-studio-kernel-capability`.

## The mock transport

`apps/renderer/src/shared/bridge/mockTransport.ts` runs a real `ServiceRegistry` from `@ak-studio/runtime`, built by
`createCore` as the desktop's is: the runtime feature services (over the ports' fakes: `backend.launcher`, the
factory `backend.projectFs(root)`, the support-triage fixture at `MOCK_PROJECT_ROOT`, and `backend.watcher`),
JobService and SessionService over `InMemoryJobRecordStore`; then fixtures for `app.*` and `window.*`, and
`desktopFixtureHandlers` for desktop-only operations. Inputs and outputs are parsed as in the app. The app's
renderer loads this module only when there is no `window.studio` (`client.ts` imports it lazily). So:

- The renderer runs in a browser (`pnpm --filter @ak-studio/renderer dev`, the browser e2e project, Storybook)
  with no Electron and no Python.
- A feature behaves the same in the browser and the app. If it does not, the bug is in the feature, not the mock.
- The mock's `project` option (`"support-triage" | "older-minor" | "no-environment" | null`) is the project open when
  it starts, opened by the real `project.open` job before the transport answers its first request
  (`backend.ready`). `createMockBackend` defaults to none (the browser app starts at Welcome); `connectMock` and
  `MockApp` default to `"support-triage"`, so a shell screen sees a project: pass `project: null` for Welcome.
- Tests and stories pass `clock: new FakeClock(...)` to run steps and ticks at once (`connectMock` in
  `apps/renderer/src/test/connectedMock.tsx`, `MockApp` in `apps/renderer/src/test/MockApp.tsx`), importing
  `FakeClock` from `shared/bridge/mockTransport`. The other options (`launcherScript`, `recentProjects`,
  `closeAnswer`, `handlers`) are in `ak-studio-testing`.

## What enforces what

| Rule                                                                                                       | Enforced by                                           |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Layer boundaries; no feature imports another                                                               | `pnpm depcruise`, Biome (`pnpm lint`)                 |
| Every operation has a handler                                                                              | `ServiceRegistry.start()`; `registerServices.test.ts` |
| Inputs strict, outputs plain, no `key`/`apiKey`/`token` field, codes exist                                 | `packages/contract/src/contract.test.ts`              |
| Every capability an operation names is in the catalog                                                      | `packages/runtime/src/capabilities.test.ts`           |
| A gated operation has `projectId` in its input, and the registry has a checker                             | `ServiceRegistry.start()`                             |
| Every error code has a presentation                                                                        | the `ERROR_PRESENTATIONS` type and its test           |
| Every job kind has one owning feature; command ids sit in their feature's namespace; shortcuts never clash; each slot has one feature; manifest capabilities are in the catalog | `apps/renderer/src/app/registry.test.ts`              |
| Processes start only in `NodeProcessLauncher.ts` and `killTree.ts`                                         | `pnpm depcruise` (`child-process-only-in-launcher`), Biome |
| The catalog names every framework, `AKConfig` section and deploy target in the tree                        | `packages/kernel-catalog/src/drift.test.ts`           |
| Every component and screen has its stories                                                                 | `pnpm check-stories`                                  |
| No arbitrary values or inline colours                                                                      | `pnpm check-classes`, `pnpm check-palette`            |
| The skills name only paths and identifiers that exist                                                      | `pnpm check-skill-refs` (run by hand; not in lint)    |

Before committing a change here, from `ak-studio/`: `pnpm format` (Biome writes its formatting and safe fixes into
anything you edited by hand), then `pnpm lint`, `pnpm typecheck` and `pnpm test`. `pnpm lint` stops at the first
check that fails, so fix that one and run it again.

## Common mistakes

- Importing `node:crypto` (or any `node:*`) in `packages/runtime`. Use Web Crypto.
- Hard-coding a SHA-256 digest in a service test instead of computing it with the feature's revision helper (or
  using `EMPTY_<X>_REVISION`).
- Moving the `FakeClock` right after starting a job, before its runner sleeps: use `runUntil` or `stepOnce`.
- Writing a second test helper beside `serve()` instead of returning what the test needs from it.
- Declaring an operation in `operations.ts` itself, or importing `./operations` from a feature's contract file.
- A plain `z.object` input, or a `z.strictObject` output.
- Listing `bridge.invalidInput` in `errors`.
- Holding server data in the feature store, or updating the query cache optimistically.
- Building a query key by hand instead of with the feature's `keys(...)`.
- Subscribing to `events` in a feature, or invalidating queries by hand after a command, instead of emitting
  `domain.changed` from the service.
- Putting content in a `file.changedOnDisk` error.
- Waiting with `setTimeout` in a service instead of `this.#deps.clock.sleep(ms, ctx.signal)`.
- A job runner that ignores `ctx.signal`: cancel and quit then wait for it.
- Importing from `packages/runtime/src/about/` or `apps/renderer/src/features/about/`: About is throwaway.
- Starting a process anywhere but `CommandRunner` (in a job, `ctx.run`), or reading a project's files through
  anything but `scopes.require(projectId).fs`.
- Changing a project by running a command without checking `scope.readOnly` first.
- Naming a `capability` on an operation whose input has no `projectId`, or writing a version check in a feature
  instead of `CapabilityGate` or `useCapability`.
- Treating an unknown version as "no project": with a project open, an unknown version closes every gate.
- Leaving a read-only detection job at the default `askBeforeStopping`, so quitting asks about it for nothing.
