# P2 Open a Project and Know Its OAK Version: Execution Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Status:** Approved by the owner, 27 Nov 2026: decisions A to E on their defaults (C answered: About is kept
through P2 and deleted in P8), commit per task. See [below](#decisions-for-the-owner-before-task-1).

**Goal:** A person launches the Studio, sees whether their toolchain is ready, opens a folder, and is told: this
is an OAK project on version X, with these frameworks installed. Every command the app ran to learn that is in
the Commands panel. An older project opens read-only, and a feature its version lacks shows as unavailable.

**Architecture:** As built in P1b and taught by the three Studio skills. P2 adds the real ports on the desktop
(processes, the project folder, file watching), four runtime services (`CommandRunner`, `ToolchainService`,
`ProjectService`, `KernelService`) served by the app and the mock alike, the capability catalog's content with a
checker in both registries, and three renderer features (`welcome`, `commands`, `status`) on four shared
domains (`project`, `kernel`, `toolchain`, `commands`). P1b's final-review follow-ups come first, because they
change the seams the first project-scoped service is generated on.

**Tech Stack:** As P1b ([P1b-plan.md](P1b-plan.md#global-constraints)), plus a TOML parser in the runtime and a
file watcher on the desktop (rulings 12 and 13).

**Spec:** [P2-project-and-kernel-version.md](P2-project-and-kernel-version.md). Gate decisions:
[p2-design-gate-options.md](../research/technology/p2-design-gate-options.md) (rows a to c, approved 26 Nov
2026). Follow-ups: [P1b results and final review](P1b-data-layer-and-patterns.md#results). Process:
[design-process.md](design-process.md). Rules: `ak-studio/AGENTS.md` and the skills in
`ak-studio/.agents/skills/`.

## Global Constraints

- **Pinned versions.** No `^` or `~`. Every existing pin stays. A new package takes the latest release that is
  at least two weeks old (`pnpm view <pkg> time --json`), and the task that adds it records the version and date
  in a new "P2 additions" row of the [P0 decision record](P0-technology-selection.md#decision-record). The only
  new packages allowed are the two in rulings 12 and 13; any other needs a ruling in the ledger.
- **Layers** as in the `ak-studio-architecture` skill, with two changes: `packages/runtime` may import
  `@ak-studio/kernel-catalog` (ruling 9), and `packages/ui` may import neither `runtime` nor `kernel-catalog`
  (final review, minor 4a). `node:child_process` is imported in exactly two desktop files, the launcher and its tree kill (ruling 5).
- **Electron security baseline stays intact:** sender checks, CSP, no network, one `window.studio` global, no
  new preload surface. The window still opens no link and no window itself; links leave through one
  main-process operation with a fixed host list (Task 9).
- **The app installs nothing and never changes a project to learn about it.** Detection never calls `uv run`,
  `uv sync` or `pip` (ruling 15). A process is started only by `CommandRunner`, with an executable and an
  argument list, never a shell string.
- **Every input strict** (`z.strictObject`, with bounds); every output a plain `z.object`. No output or event has
  a `key`, `apiKey` or `token` field. A secret value never crosses the bridge.
- **The supported floor is OAK 0.10** (`0.10.0`). Below it the project opens read-only: the Studio writes
  nothing to the project. A version newer than the Studio knows is treated as the newest known, with a notice.
- **Copy rules** from the `ak-studio-ui` skill: sentence case, OAK's words, errors say what happened and then
  what to do, "Claude Agent" for the feature and "Claude Code" only for the installed program, "Stop" not
  "Cancel" on a running job. Strings live in each side's strings module.
- **Visual rules:** role tokens only, no arbitrary values, Tabler outline icons, state never by colour alone,
  mono text people may retype uses the mono-literal rule, every scroll container is `position: relative`.
- **Every screen passes the UX checklist** in [design-process.md](design-process.md#ux-checklist-every-screen),
  with a story for each state in both themes, and holds at 1100 px and at the window's minimum, 1000 px.
- **File header comments** on every new file. No secrets, local absolute paths or personal data in any file.
- **Commits** end with the session's attribution line. Nothing is committed until the owner agrees to commit
  per task for P2; nothing is pushed until the owner says so.
- **Verification** (from `ak-studio/`): `pnpm format`, then `pnpm lint`, `pnpm typecheck`, `pnpm test`,
  `pnpm test:storybook`, `pnpm test:e2e` and `pnpm test:visual`. All six pass at the end of every task, and the
  report gives the counts. A fix round reruns only the suites its change touches. Under load use
  `--maxWorkers=2` (Storybook) and `--workers=2` (visual).

## Decisions for the owner before Task 1

Each has a default the plan is written on. A different answer changes only the tasks named.

| # | Decision | Default in this plan | If changed |
|---|---|---|---|
| A | **Where the work happens.** This session's worktree was created from `develop`; its branch `claude/oak-studio-p2-planning-6ec82e` was fast-forwarded to the tip of `feature/950-agent-kernel-studio-phase-1` (`84815b7f`), which is checked out in the P1b worktree. | Work here and fast-forward the feature branch when the owner asks for a push. The ledger starts at `.superpowers/sdd/P2-plan/progress.md` in this worktree; P1b's stays where it is. Cost: this worktree has no `ak-studio/node_modules` (one `pnpm install --frozen-lockfile` and Playwright's Chromium), no `ak-py/.venv` (`pnpm check-kernel-probe` then only reports that it found none) and no `.superpowers/sdd/.gitignore` (the ledger's first step creates it, holding `*`, as in the P1b worktree). | Move this file to the P1b worktree and run there. No task changes. |
| B | **The first CI run.** The final review lists it as a P2 follow-up (three systems, screenshot baselines regenerated on CI's Linux). P1b deferred CI, and the README's re-entry point is "before the first build leaves the team, and before P6 at the latest". P2 adds roughly 150 to 200 screenshots to baselines made on WSL2. | Stay deferred (ruling 1). P2's baselines are made as P1b's were. | Add a task before Task 11: generate every baseline in the pinned Playwright Docker image, run the workflow once, fix what it finds. About a day, and it needs push access to run CI. |
| C | **About.** _Answered 27 Nov 2026: keep through P2, delete in P8._ The P1b plan says it is deleted when P2 lands its first real feature. The final review found it backs 18 of 35 end-to-end tests and every worked example in the skills, and P2 has no session and no revisioned write to take those over. | Keep About through P2. Its tab shows only outside production builds; the skills point at P2's real code for the query, command and job shapes and keep About for the session and the revisioned write (ruling 3, Task 16). | Delete it in Task 16: move its proofs to test-hook kinds and rewrite the skills' examples. Two to three more days, and every skill's sample task reruns. |
| D | **Python that `uv` manages.** The spec checks for Python 3.12 or 3.13 on the computer. A person who uses only `uv`'s own Python has none on `PATH`, yet `uv` can run a project. | Look on `PATH` first, then ask `uv python find` (it finds, it does not download). Found either way counts as found, and the row says which (ruling 16). | `PATH` only, as the spec is written. One step fewer in Task 7. |
| E | **Running a project's own Python on open.** The spec's first version source is the installed package, read by running the project's `.venv/bin/python`. Opening a folder from an untrusted source then runs its interpreter. | As the spec says: run it on open, visibly, in the Commands panel (ruling 15). | Read `uv.lock` and `pyproject.toml` on open, and ask the environment only when the person presses "Check the environment". Changes Task 9 and one state in Task 15. |

Also still open from earlier phases, and touched by P2: the **P1a sign-off** of the shell layout and base
components (Welcome and the status bar are built on them as they are; rework lands in Tasks 11 to 14 if the
shell changes), and the **minimum window width** (1000 px as built, or 800 px with icon-only chips). The status
bar's drop order in Task 11 is designed for 1100 px and checked at 1000 px; an 800 px minimum adds one more
step to that order.

## Pre-flight rulings (27 November 2026)

Each says what it costs if wrong. Rulings 1 to 4 are process; 5 to 11 settle P1b's follow-ups; 12 to 22 settle
places where the sources disagree or are silent.

1. **Linux only, CI not run** (owner decision B). As in P1b: each "fails" claim is proved by a local self-test,
   and CI rows are marked **Deferred**. The process kill and executable lookup are written for Windows, macOS
   and Linux and unit-tested with an injected platform, but run for real on Linux only; the spec's manual pass
   on three systems is **Deferred** to the re-entry point. Cost: one CI run and its fixes.
2. **No task waits for the design gate.** All three P2 rows were approved from the options note on 26 Nov 2026,
   as P1b's were. Each screen task still does gate steps 4 and 5: stories for every checklist state, walked
   against the checklist, with the result in the task report. The owner sees the screens in Storybook at
   close-out. Cost: rework of a screen the owner rejects on sight.
3. **About stays through P2** (owner decision C). `AboutService`, its contract and its end-to-end proofs are
   untouched. Its manifest joins `app/features.ts` only when `__STUDIO_DEV__` is true. That flag exists today
   in the main process only (true for the dev server and the end-to-end build, false for the production
   build); Task 12 defines it for the renderer the same way, and true in Storybook and unit tests. It is not
   `import.meta.env.PROD`, which is also true in the end-to-end build and would remove About from the tests
   that need it. So a packaged app has no About tab. The skills' "worked example" tables point at P2's code for the query, command and job shapes and
   keep About for the session and the revisioned write, each row saying which phase replaces it (P8 for the
   session, P4 for the write). Its deletion is a tracked item in P8 ([P4-P12.md](P4-P12.md#p8--run-chat-and-trace),
   "Removing About"). Cost: a throwaway feature in the tree until P8.
4. **Operations are named by domain, not by screen.** The spec names three features (`welcome`, `commands`,
   `status`) and three services (`ToolchainService`, `ProjectService`, `KernelService`). The generator ties an
   operation to one renderer feature, but `project.current` and `kernel.version` are read by the app, Welcome
   and the status bar. So the operations are `project.*`, `kernel.*`, `toolchain.*` and `commands.*`; their
   hooks live in `apps/renderer/src/shared/<domain>/api/`, and the three features hold screens only.
   `pnpm new:operation` gains `--shared` for this (Task 6). A job kind still has exactly one owning feature,
   named with `--owner`. Cost: moving hooks into a feature if a domain turns out to have one reader.
5. **`CommandRunner` is a runtime class over a `ProcessLauncher` port.** The spec wants one class that is the
   only place a process starts, with every run recorded. Recording, line assembly, masking and the stream do
   not need Node, so they live in `packages/runtime` and the mock gets them too. The port underneath only
   starts a process: `NodeProcessLauncher` on the desktop (with `killTree.ts`, the only files that import
   `node:child_process`, enforced by a boundary rule) and `FakeProcessLauncher` in tests and the mock. P1b's `CommandRunner` interface
   and `FakeCommandRunner` are replaced. Cost if wrong: folding the class back into the desktop.
6. **`ProjectFs` is per project** (final review I2). `FeatureDeps.projectFs` becomes a factory,
   `(root: string) => ProjectFs`; `ProjectService` builds one when it opens a scope, and handlers read
   `scopes.require(projectId).fs`. `commandRunner` and `watcher` become required in `FeatureDeps`: no
   `requirePort` helper. Cost: none known; the mock, the skill and the `--project` template change with it.
7. **One core factory** (final review, minor 11). `createCore(options)` in `packages/runtime` builds the
   capability checker, then the `ServiceRegistry` with it (the registry takes its checker when it is
   constructed, so the factory must own both; today `index.ts` builds the registry), then the event bus, stream
   hub, scopes, `CommandRunner`, `JobService` and `SessionService`, and registers the feature services. What
   only the host can give comes in as options: the ports, the home folder, and the answer to "close this
   project while jobs run?" (a native dialog on the desktop, a scripted answer in the mock). The desktop's `registerServices` and the mock's `createMockBackend` both
   call it, so they cannot drift. It also drops, at start-up, crash records whose kind is not in `jobKinds`
   (minor 5). Cost: none.
8. **Masking** (final review I4, and the phase doc's follow-up list, which places all of it in P2).
   - A line assembler sits inside `CommandRunner`: output is buffered per channel to a line break (or 64 KB),
     flushed at the end, and only whole lines reach `StreamHub.write`.
   - `JobService`, `SessionService` and `CommandRunner` mask the text they announce: progress labels, request
     title, summary and labels, string values in results and session info, and a record's arguments and folder.
   - Masking is not applied to every operation output. A file read in P3 must come back as it is on disk, or a
     later save would write the mask. Cost: a new text field that someone forgets to mask; the contract test
     that walks schemas for forbidden field names stays the backstop.
9. **The capability checker lives in the runtime** (final review I3). `packages/runtime` may import
   `@ak-studio/kernel-catalog`. `CatalogCapabilityChecker` holds each open project's version state, written by
   `KernelService`, and is passed to the registry by `createCore`, so the app and the mock both have one before
   any operation names a capability. The "every declared capability is in the catalog" test moves from the
   contract (which may import only zod) to `packages/runtime`. Cost: none.
10. **Unknown is not the same as no project.** With no project open nothing is gated, as today. With a project
    open whose version is not known yet or cannot be read, every gated operation is refused with a new code,
    `kernel.versionUnknown`, and every gate shows "OAK version unknown" with what to do. A version known only
    as a constraint (`>=0.10.2`, not installed yet) gates on the constraint's lower bound; with no lower bound
    it is unknown. A version above `KNOWN_UP_TO` gates as `KNOWN_UP_TO`. Cost: a project with an odd
    constraint sees every gate closed until it is installed.
11. **Read-only is enforced in one place.** A project below the floor has `scope.readOnly` set by
    `KernelService`, and the scope's `ProjectFs` refuses every write with a new code, `project.readOnly`. P2
    itself writes nothing into a project, so this is the guard later phases inherit; a later operation that
    changes the project through a command (P4's `uv add`) must check the same flag. Cost: none in P2.
12. **TOML is parsed by a library:** `smol-toml`, in `packages/runtime` (pure JavaScript, no dependencies, runs
    in the browser for the mock). It reads `pyproject.toml` and `uv.lock`. The dependency line itself
    (`agentkernel[openai,langgraph]>=0.10.2`) and the version comparison are our own small functions with
    table tests: OAK's releases are plain `X.Y.Z`, a pre-release or dev suffix sorts before its release, and
    local and post parts are ignored. `kernel-catalog` stays free of imports. Cost: an exotic version string
    compared wrongly.
13. **Files are watched with `chokidar`,** in `apps/desktop` (no native code in its current major). The ignore
    list is the spec's, except that `.git/HEAD` is let through so the branch stays right. Changes are debounced
    for 300 ms and handed to the services as paths relative to the root. Cost: swapping the library behind the
    `Watcher` port.
14. **The environment the tools are found in** is the app's own `PATH`, with `~/.local/bin` and `~/.cargo/bin`
    added when they exist (where `uv` installs itself). Asking the login shell for its environment is needed on
    macOS and joins that re-entry point. Cost: on Linux, a tool reachable only through a shell start-up file
    shows as missing when the app is started from the desktop; P4's "a tool that was not found automatically"
    field is the way out.
15. **Version sources: fast answer first, the spec's order for the truth.** On open the job reads `uv.lock` and
    `pyproject.toml` (milliseconds) and publishes that answer, then asks the environment. The environment's
    answer replaces it when it comes, so the final precedence is the spec's: installed package, then
    `uv.lock`, then the constraint. The environment is asked by running the project's own interpreter directly
    (`.venv/bin/python -I -c <script>`, `.venv\Scripts\python.exe` on Windows) with a 15-second limit: never
    `uv run`, which can create `.venv` and rewrite `uv.lock`. The script reads
    `importlib.metadata.version("agentkernel")`, the Python version, and which framework packages are present
    with `importlib.util.find_spec` (nothing is imported). Extras are the ones on the project's own dependency
    line. Cost: an environment outside `.venv` is not seen, and reads as "not installed yet". And opening a folder
    runs that folder's own `.venv/bin/python`, as the spec asks: a folder from an untrusted source can run code
    this way, as it can in any editor that activates a project's environment. The owner may prefer the lock
    and constraint only until the person presses "Check the environment"; that changes Task 9 and one state in
    Task 15.
16. **Toolchain rules.** Each tool is asked for its version with one visible command, at most four at a time,
    ten seconds each. "Wrong version" exists only for Python (not 3.12 or 3.13); the other tools are found or
    missing, since nothing in the repository states a minimum for them. Python is looked for as `python3.13`,
    `python3.12`, `python3`, `python`, then through `uv python find` (owner decision D). Sign-in to a cloud is
    not checked (a deploy prerequisite, P10). Install links are shown only on rows that need action, each an
    `https` page on a fixed host list; where the repository's docs name a page it is used, otherwise the
    vendor's own install page, and the task report lists every link for the owner. Cost: a wrong link.
17. **What a recorded command holds.** `commandRecordSchema` gains `cwd`, `source` (`"app"` or
    `"codingAgent"`; only `"app"` is written until P6), `state` (`running`, `ended`, `stopped`), `jobId` and
    `env`. `env` lists each extra variable by name; its value is recorded only when the name does not look like
    a secret and the masker does not know the value, so a secret shows as `NAME=[hidden]`, as the gate asks.
    Arguments also pass through the masker as a backstop. Records live in memory: those without a project for
    as long as the app runs, a project's until it closes, 500 at most. Cost: none.
18. **Output keeps the last 10,000 lines per command,** as the gate says, not the hub's default 5,000:
    `StreamHub.create` and `useStream` take the bound per stream. The 10,000-line frame-time check is repeated
    on the Commands panel. Cost: memory, about twice a default stream per selected command.
19. **"Stop" has one path.** `commands.stop` cancels the job that owns the command; a command with no job is
    stopped by its own abort signal (the gate's "a command with no job is its own job"). A stopped process gets
    a terminate signal for its whole tree, then a kill three seconds later. Cost: none.
20. **Welcome is outside the shell.** The root route shows Welcome when no project is open and the shell when
    one is. The main process owns which project is open (`project.current`), so a reload comes back to the same
    place. A feature route may declare `layout: "bare"`. Features reach the shell through three manifest slots
    (`statusBar`, `commandsPanel`, `shellBanner`), each filled by exactly one feature, so adding a feature
    still never edits the shell. On Welcome, "Show commands" opens the same Commands view in a new wide dialog
    size. Cost: a fourth slot when P3 needs one.
21. **Fixtures and determinism.** Three small projects join `support-triage` under `ak-studio/fixtures/`:
    `older-minor` (locked to OAK 0.9.3), `no-environment` (a constraint only) and `not-oak` (a Python project
    without OAK). They are not in brief 00, so `fixtures/README.md` says they exist for version tests only.
    `support-triage/uv.lock` is a 143-byte placeholder today and gets a real `agentkernel` entry. No fixture
    holds a `.venv`: the Electron tests copy a fixture to a temporary folder and add a stub interpreter (a
    shell script that prints the probe's JSON) and answer the folder dialog through the existing dialog stub.
    The app is launched with `PATH` set to a folder of stub tools and nothing else, and `HOME` set to a
    temporary folder, so no real tool, no `~/.local/bin` and no real `uv python find` can answer; the
    missing-tool case leaves a stub out. A separate script, `pnpm check-kernel-probe`, runs the real
    probe against `ak-py/.venv` when it exists; it is not part of `lint`. Cost: the stubs drift from real
    tools; the script is the check.
22. **Three copy points that depart from the approved note,** each small:
    - The "newer" notice says "This Studio knows OAK up to 0.10.2" (the full version, from `KNOWN_UP_TO`), not
      "up to 0.10", because a patch release adds features too (0.10.1 added the Pub/Sub queue).
    - The file sync item shows "Files in sync", "Reading changes" and "pyproject.toml cannot be read". The
      count form ("1 change from outside the app") waits for P3, when there is a view for a change to land in.
    - The catalog's `since` for a capability older than the changelog is the oldest version the changelog
      lists, with a comment saying so. Such a project is below the floor anyway and sees the banner.
    Cost: copy changes.

## File structure

New and changed files only.

```
ak-studio/
  packages/
    contract/src/
      domain.ts            (changed) commandRecordSchema grows (ruling 17); kernel and project domain types
      errors.ts            (changed) kernel.versionUnknown, project.readOnly, project.notFound,
                           project.unreadable, command.notFound, app.linkNotAllowed
      commands.ts          commands.list, commands.stop
      toolchain.ts         toolchain.status, toolchain.detect (job)
      project.ts           project.current, project.recent, project.removeRecent, project.chooseFolder,
                           project.open (job), project.close, project.status
      kernel.ts            kernel.version, kernel.resolve (job)
      operations.ts        (changed) app.openExternal; shell.showCommands' args
    kernel-catalog/src/
      version.ts           parseVersion, compareVersions, lowerBound
      entries.ts           the capability entries; FLOOR, KNOWN_UP_TO
      catalog.ts           createCatalog, APP_CATALOG's source
      drift.ts, drift.test.ts   the catalog against in-tree ak-py and ak-deployment
    runtime/src/
      core.ts              createCore (ruling 7)
      capabilities.ts      CatalogCapabilityChecker (ruling 9)
      commands/            CommandRunner, lineAssembler, CommandsService
      ports/processLauncher.ts   ProcessLauncher (replaces ports/commandRunner.ts)
      ports/projectFs.ts   (changed) list, stat; ports/fakes.ts (changed)
      toolchain/           ToolchainService, tools.ts (the tool table), strings.ts
      project/             ProjectService, detect.ts, recent.ts, strings.ts
      kernel/              KernelService, pyproject.ts, lockfile.ts, probe.ts, upgradeCommand.ts, strings.ts
  apps/
    desktop/src/main/
      infra/NodeProcessLauncher.ts, infra/resolveExecutable.ts, infra/killTree.ts
      infra/NodeProjectFs.ts, infra/ChokidarWatcher.ts, infra/NodeRecentStore.ts, infra/toolPath.ts
      services/ProjectDialogService.ts   project.chooseFolder (desktop-only)
      services/LinkService.ts            app.openExternal on a fixed host list
      closeGate.ts         the quit rule's prompts, generalised for closing a project
    renderer/src/
      app/Root.tsx         Welcome or the shell; mounts CatalogProvider
      shared/project/      currentProject.ts (store and accessor), api/ hooks
      shared/kernel/       api/ hooks, useKernelCatalog.ts
      shared/toolchain/    api/ hooks
      shared/commands-log/ commandStore.ts (records, selection, job filter), api/ hooks
      features/welcome/    WelcomeScreen and its parts
      features/commands/   CommandsView (panel and dialog)
      features/status/     ConnectedStatusBar, VersionItem, BelowFloorBanner
  packages/ui/src/components/
      toolchain-row.tsx, recent-project-row.tsx, version-item.tsx, commands-view.tsx
      modal.tsx (changed: size "xl"), status-bar.tsx (changed: the drop order)
  fixtures/older-minor/, fixtures/no-environment/, fixtures/not-oak/
  tests/e2e/projectSteps.ts, tests/e2e/stubs/
  tools/check-kernel-probe.mjs
  .agents/skills/ak-studio-kernel-capability/, ak-studio-testing/, ak-studio-design-gate/
```

## Tasks

### Task 1: Core seams: one factory, ports reshaped, enforcement holes closed

**Files:** `packages/runtime/src/{core,features,scope,index}.ts`, `ports/{processLauncher,projectFs,fakes}.ts`
(delete `ports/commandRunner.ts`), tests beside each; `apps/desktop/src/main/services/registerServices.ts` and
its test; `apps/renderer/src/shared/bridge/{mockTransport,client}.ts`; `.dependency-cruiser.cjs` and its
self-test fixtures; `tools/check-stories.mjs` and its fixtures; `packages/contract/src/{operations,jobs}.ts`.

**Consumes:** P1b's runtime as it is.

**Produces (exact names):**
- `createCore(options: CoreOptions): Core`. `CoreOptions = { contract?, app: AppIdentity, clock, log, records:
  JobRecordStore, launcher: ProcessLauncher, projectFs: (root: string) => ProjectFs, watcher: Watcher, catalog:
  CapabilityCatalog, recent: RecentStore, toolPath: () => string, home: string, confirmClose: ClosePrompt,
  jobKinds? }`. `Core = { registry, masker, events, streams, scopes, capabilities, commands, jobs, sessions,
  features }`. The factory constructs the registry (ruling 7): `registerServices(deps)` no longer takes one and
  returns `core.registry` for `index.ts` and the IPC server; the mock does the same. The caller still calls
  `registry.start()`, after adding its own handlers.
- `ClosePrompt = (plan: { toCancel: Job[], blocking: Job[] }) => Promise<"close" | "stay">`. `home` is the
  person's home folder: the working directory of a command run with no project open, and what `displayRoot`
  shortens to `~`. The desktop passes `os.homedir()` and (from Task 10) the native dialog; the mock passes
  `/home/studio` and an answer a test can script, `"close"` by default.
- In this task `capabilities`, `commands`, `recent`, `toolPath`, `home` and `confirmClose` are accepted and
  passed through; Tasks 3, 4 and 7 to 10 give them meaning.
- `ProcessLauncher`: `launch(request: LaunchRequest): Promise<LaunchResult>`, with `LaunchRequest = {
  executable, args, cwd, env?, signal, onOutput? }` and `LaunchResult = { exitCode: number | null, durationMs:
  number, notFound?: boolean }`. `FakeProcessLauncher` replaces `FakeCommandRunner`: it keeps `calls`, takes a
  script `(request) => { exitCode?, output?, notFound?, hang? }`, and honours `signal`.
- `ProjectFs` gains `list(path): Promise<FsEntry[]>` (`FsEntry = { name, kind: "file" | "folder" }`) and
  `exists(path): Promise<boolean>`; `FakeProjectFs` implements both, and can be told a path is unreadable.
- `ProjectScope` gains `readonly fs: ProjectFs` and `readOnly: boolean` (false until Task 9 sets it);
  `ProjectScopes.open(projectId, { root, fs })`.
- `FeatureDeps`: `projectFs` is the factory (ruling 6); `commandRunner` (typed in Task 4) and `watcher` are
  required; `recent`, `toolPath`, `home` and `confirmClose` are added.
- `createMockBackend` builds on `createCore` and returns `launcher: FakeProcessLauncher` and `projectFs: (root)
  => FakeProjectFs` in place of the single fakes. `MOCK_PROJECT_ROOT` stays the default project's root.

- [x] **Step 1:** Tests first. `createCore` builds each service once and registers every feature service; the
  desktop and the mock serve the same operation names (one test compares the two handler lists). A record whose
  kind is not in `jobKinds` is dropped at start-up and logged. A scope's `fs` is the one it was opened with, and
  two open projects never share one. `FakeProjectFs.list` and `exists`.
- [x] **Step 2:** Implement `createCore`; move the wiring out of `registerServices` and `createMockBackend`.
  Both keep their own parts only (`AppService`, `WindowService`, `NodeJobRecordStore`; the mock's fixtures).
- [x] **Step 3:** The production renderer no longer bundles the mock: `shared/bridge/client.ts` loads
  `mockTransport` with `import()` in the branch that has no `window.studio` (final review, minor 3). A test
  checks the app branch never loads it.
- [x] **Step 4:** Enforcement. `ui-no-apps-or-contract` also forbids `@ak-studio/runtime` and
  `@ak-studio/kernel-catalog` (minor 4a), with one planted file each in the self-test. `COMPONENT_GLOBS` also
  covers `apps/renderer/src/shared/patterns/` and `app/shell/` (minor 4b); existing files there get their
  stories or a `coveredBy` entry. `FeatureManifest.jobs` is typed `readonly JobKindName[]` (minor 6). Bounds on
  `app.setUnsaved`'s `items` and on `job.respond`'s `requestId` and `name` (minor 7).
- [x] **Step 5:** Fix the stale comment in `packages/runtime/src/services.test.ts` (minor 1). Verify (all six).
  Commit.

### Task 2: The capability catalog and the drift test

**Files:** `packages/kernel-catalog/src/{version,entries,catalog,drift,index}.ts` and tests;
`packages/kernel-catalog/package.json` (a `test` script).

**Consumes:** `Capability`, `CapabilityStatus`, `CapabilityCatalog` (P1b). Independent of Task 1.

**Produces (exact names):**
- `parseVersion(text): Version | undefined`, `compareVersions(a, b): -1 | 0 | 1`, `lowerBound(specifier):
  string | undefined` (`">=0.10.2,<0.11"` gives `"0.10.2"`; `"==0.9.3"` gives `"0.9.3"`; no lower bound gives
  `undefined`).
- `FLOOR = "0.10.0"`, `KNOWN_UP_TO` (the in-tree `ak-py` version, `"0.10.2"` today), `CAPABILITIES: readonly
  Capability[]`.
- `createCatalog(entries): CapabilityCatalog`, where `status(id, version)` answers `available`,
  `needs-upgrade` (version below `since`) or `removed` (version at or above `until`); and `KERNEL_CATALOG =
  createCatalog(CAPABILITIES)`.
- `supportOf(version): "supported" | "belowFloor" | "newer"` and `effectiveVersion(version)` (a newer version
  answers `KNOWN_UP_TO`).
- Ids: `framework.<name>` for the eight folders under `ak-py/src/agentkernel/framework/`;
  `config.<section>` for each top-level `AKConfig` field except `library_version`; `deploy.<cloud>.<mode>` for
  each folder under `ak-deployment/ak-<cloud>/` (`serverless`, `containerized`) and `deploy.k8s`.
  `deploy.azure.serverless` has `until: "0.10.2"`, `replacedBy: "deploy.azure.containerized"` and a `note`
  (Azure Functions, `docs/specs/957-retire-azure-functions/design.md`). `config.registry` has `since: "0.10.2"`.
  Every `since` and `until` comes from `CHANGELOG.md` or a release tag, never a guess (ruling 22); the report
  lists the source of each.
- `checkDrift({ repoRoot, catalog }): string[]`: the missing ids, read from the three places above, plus a
  mismatch between `KNOWN_UP_TO` and `ak-py/pyproject.toml`'s version.

- [x] **Step 1:** Tests first. A table for `compareVersions` (`0.9.3 < 0.10.0`, `0.10.0 < 0.10.2`,
  `0.11.0rc1 < 0.11.0`, `0.10.2 = 0.10.2+local`) and `lowerBound`. `status` for available, needs-upgrade and
  removed; an unknown id throws. `supportOf` at, below and above the floor and `KNOWN_UP_TO`.
- [x] **Step 2:** Implement. Write the entries from the tree and the changelog.
- [x] **Step 3:** The drift test: `checkDrift` answers nothing for the real catalog. Its self-test removes one
  framework entry, one config entry and one deploy entry in turn and expects each to be reported (the spec's
  "fails when an entry is removed"). `AKConfig`'s fields are read from `config.py` by a pattern on the class
  body; a test pins that the pattern finds `session` and `registry` and skips `library_version` and the
  class's private members.
- [x] **Step 4:** `packages/kernel-catalog` joins `pnpm test`. Verify. Commit.

### Task 3: Capability checking in both registries, and the unknown state

**Files:** `packages/runtime/src/{capabilities,registry,core}.ts` and tests; `packages/contract/src/errors.ts`
and `contract.test.ts`; `apps/renderer/src/shared/capability/{capability.tsx,strings.ts}`,
`shared/patterns/CapabilityGate.tsx`, `shared/errors/presentation.ts`; `.dependency-cruiser.cjs`; the
`ak-studio-architecture` skill's layer table.

**Consumes:** Task 1 (`createCore`), Task 2 (`KERNEL_CATALOG`, `effectiveVersion`).

**Produces (exact names):**
- `KernelVersionState`, in `packages/contract/src/domain.ts`: a union on `state`: `{ state: "resolving" }`,
  `{ state: "unknown", reason: string }`, or `{ state: "resolved", version: string, source: "environment" |
  "lock" | "constraint", installed: boolean, constraint?: string, support: "supported" | "belowFloor" |
  "newer", gateVersion?: string }`. `gateVersion` is what gates compare with (ruling 10): absent means unknown.
- `CatalogCapabilityChecker({ catalog })`: `set(projectId, state)`, `clear(projectId)`, and `status(capability,
  projectId?)`, which answers `"available" | "needs-upgrade" | "removed" | "unknown"`. No `projectId` on a gated
  operation is a bug and answers `"unknown"`.
- The registry answers `kernel.versionUnknown` for `"unknown"` and `kernel.capabilityUnavailable` for the other
  two, without calling the handler.
- Renderer: `APP_CATALOG = KERNEL_CATALOG`. `CatalogProvider` takes `version: string | undefined` and
  `versionKnown: boolean`. `capabilityGate` and `useCapability` answer a new status, `"unknown"`, when a
  provider is mounted with `versionKnown` false; with no provider (no project) nothing is gated, as today.
  `CapabilityGate` and `VersionNotice` already have the `tab`, `section` and `control` sizes (P1b Task 17);
  this task adds the unknown state to each ("OAK version unknown" and what to do).

- [x] **Step 1:** Tests first. The registry starts with gated operations when a checker is given, in the app
  and in the mock. Each of the four statuses gives the right answer. The capability-id test, moved to
  `packages/runtime` (ruling 9), fails for an operation naming an id the catalog lacks. `capabilityGate`: no
  project, known version, unknown version. `kernel.versionUnknown` has a presentation.
- [x] **Step 2:** Implement. Dependency-cruiser: `runtime` may import `kernel-catalog`, with a self-test file
  proving it and one proving `contract` still may not.
- [x] **Step 3:** Stories for the unknown state in the three sizes, in `story-requirements.json`.
- [x] **Step 4:** Verify. Commit.

### Task 4: `CommandRunner`, recorded commands and masking

**Files:** `packages/runtime/src/commands/{CommandRunner,lineAssembler,CommandsService}.ts` and tests;
`packages/runtime/src/{streams,jobs,sessions,secrets,core}.ts`; `packages/contract/src/{domain,commands,
operations,errors}.ts`.

**Consumes:** Task 1 (`ProcessLauncher`, `createCore`).

**Produces (exact names):**
- `commandRecordSchema` as in ruling 17: `id`, `projectId?`, `jobId?`, `source`, `executable`, `args`, `cwd`,
  `env: { name: string, value?: string }[]`, `state`, `startedAt`, `endedAt?`, `exitCode?`, `streamId?`.
- `CommandRunner({ launcher, streams, events, masker, clock, toolPath })`. `run(request: CommandRequest):
  Promise<CommandResult>`, with `CommandRequest = { executable, args, cwd, env?, signal?, projectId?, jobId?,
  timeoutMs? }` and `CommandResult = { commandId, exitCode: number | null, durationMs, stopped: boolean,
  notFound: boolean, stdout: string }` (`stdout` holds at most the first 64 KB, for callers that read an
  answer). It records at the start and at the end (`command.recorded` both times), writes output through the
  line assembler to a stream made with `backlogLines: 10_000`, and keeps its own abort signal per running
  command. `list(projectId?)`, `stop(commandId)`, `dropProject(projectId)`.
- `StreamHub.create(options?: { backlogLines?: number })`.
- `JobContext.run(request)`: runs a command with the job's signal and id and adds it to the job's `commandIds`.
- Operations: query `commands.list { projectId? } -> { records }` (the app's records and that project's);
  command `commands.stop { commandId }` (errors: `command.notFound`, `job.notCancellable`).
- `maskJob(job, masker)` and `maskSession(session, masker)` in `secrets.ts`, used before every announcement and
  in `jobs.list` and `sessions.list` (ruling 8).

- [x] **Step 1:** Tests first, on `FakeProcessLauncher` and a `FakeClock`.
  - Arguments reach the launcher as a list, untouched; exit status and duration are reported; a tool that is
    not found answers `notFound` and is still recorded.
  - The line assembler: a line split over two chunks is one row; a secret split over two chunks is masked; the
    last line without a line break is flushed; a 64 KB line is flushed.
  - A secret-looking variable is recorded as a name only; a plain one keeps its value; a known secret in an
    argument is masked.
  - Stop: with a job it cancels the job; without one it aborts the command; the record ends `stopped`. A
    timeout stops the command and says so in an info line.
  - The 500-record bound drops the oldest ended record and releases its stream. `dropProject` removes a
    project's records and keeps the app's.
  - A job's progress label, request text and result strings, and a session's info, are masked in events and
    lists.
- [x] **Step 2:** Implement. `CommandsService` registers the two operations. `createCore` builds the runner and
  gives it to `JobService` (for `ctx.run`) and `FeatureDeps`.
- [x] **Step 3:** Verify. Commit.

### Task 5: The real ports on the desktop

**Files:** `apps/desktop/src/main/infra/{NodeProcessLauncher,resolveExecutable,killTree,NodeProjectFs,
ChokidarWatcher,toolPath}.ts` and tests; `services/registerServices.ts`; `apps/desktop/package.json`;
`.dependency-cruiser.cjs` and `biome.json`; the P0 decision record's "P2 additions" row.

**Consumes:** Task 1 (the ports), Task 4 (`CommandRunner`).

**Produces:**
- `resolveExecutable(name, { path, pathExt, platform, exists })`: the first match on the search path; on Windows
  it tries each `PATHEXT` ending (`.exe`, `.cmd`), and a name with a path separator is refused.
- `NodeProcessLauncher`: `spawn` with `shell: false`, no terminal, the resolved executable, the request's `cwd`
  and environment (the app's, with `PATH` from `toolPath()` and the request's extras). On POSIX the child leads
  its own process group.
- `killTree(child, { platform })`: POSIX signals the group (terminate, then kill after three seconds); Windows
  runs `taskkill /pid <pid> /T /F`.
- `NodeProjectFs(root)`: `read` answers the content and its SHA-256 revision; `write` checks the base revision,
  writes a temporary file beside the target and renames it; every path is resolved, symbolic links included,
  and refused outside the root (`file.outsideProject`); `list`, `exists`.
- `ChokidarWatcher`: ruling 13's ignore list and debounce.
- `toolPath()`: ruling 14.

- [x] **Step 1:** Add `chokidar` (pinned, recorded). Tests first, in temporary folders: executable lookup per
  platform with an injected file check; a real child process on Linux that prints, exits non-zero, and one that
  starts a grandchild and is stopped (the grandchild is gone within four seconds); `NodeProjectFs` refuses
  `../x`, an absolute path outside the root and a link that points outside, writes atomically, and refuses a
  stale base; the watcher reports a change to `pyproject.toml` once after the debounce and nothing under
  `.venv/`, `.git/` (except `HEAD`), `node_modules/`, `.terraform/` or `.akstudio/runs/`.
- [x] **Step 2:** Implement, and pass the real ports to `createCore` in `registerServices`.
- [x] **Step 3:** A boundary rule and a Biome restriction: `node:child_process` is imported only by
  `NodeProcessLauncher.ts` and `killTree.ts`. One planted file in each self-test.
- [x] **Step 4:** Verify. Commit. The report marks the Windows and macOS paths **Deferred** (ruling 1).

### Task 6: Generators for shared domains

**Files:** `tools/generators/{new-operation,new-feature,lib}.mjs`, `templates/{operation,feature}.mjs`,
`generators.test.mjs`; the `ak-studio-new-feature` skill (the flags only; the full revision is Task 17).

**Consumes:** Task 1 (`scope.fs`, the factory in `FeatureDeps`).

**Produces:**
- `pnpm new:operation <domain> <name> --shape ... --shared [--owner <feature>] [--project] [--desktop]`: the
  contract file, the runtime service and its test as today; the hook under
  `apps/renderer/src/shared/<domain>/api/` with a `keys.ts` created on the first operation; no manifest edit,
  except that a job's kind joins the `jobs` of `--owner`, which is required for a job.
- The `--project` template reads the file system from `this.#deps.scopes.require(projectId).fs`, and the hook
  it writes takes its `projectId` from the caller, as today.
- `pnpm new:feature <name>` no longer writes `model/store.ts`; `--store` adds it, without the "any working
  copy" phrase (final review, minor 2).

- [x] **Step 1:** Tests first, in a temporary copy of the workspace: a shared query, command and job each pass
  `biome check`, the boundary rules and typecheck; a shared job without `--owner` is refused and writes
  nothing; a feature made without `--store` has no store and passes `check-stories`.
- [x] **Step 2:** Implement. Verify (`pnpm test:generators` and the six suites). Commit.

### Task 7: `ToolchainService`

**Files:** `packages/contract/src/toolchain.ts`; `packages/runtime/src/toolchain/{ToolchainService,tools,
strings}.ts` and tests; `apps/renderer/src/shared/toolchain/api/`; mock scripts in
`apps/renderer/src/shared/bridge/`.

**Consumes:** Task 4 (`ctx.run`), Task 6 (`--shared`). Generated with
`pnpm new:operation toolchain status --shape query --shared` and
`pnpm new:operation toolchain detect --shape job --shared --owner welcome` (the `welcome` feature folder is
created here with `pnpm new:feature welcome`; its screen is Task 13).

**Produces (exact names):**
- `ToolId`: `python`, `uv`, `git`, `claude`, `terraform`, `docker`, `aws`, `az`, `gcloud`. `ToolTier`:
  `required` (Python, `uv`), `feature` (Claude Code, Terraform, Docker, the three cloud tools), `optional`
  (git).
- `toolStateSchema`: `{ id, tier, state: "found" | "missing" | "wrongVersion", version?, path?, via?: "path" |
  "uv", installUrl? }`. `installUrl` is present only when the state is not `found`.
- Job `toolchain.detect {} -> { tools: ToolState[] }` (cancellable, does not survive quit); query
  `toolchain.status {} -> { tools: ToolState[], checkedAt?: number }` (empty before the first check). The job
  ends by emitting `domain.changed` for `toolchain`.
- `TOOLS` in `tools.ts`: per tool, the command that asks its version, the pattern that reads it, the tier and
  the install page (ruling 16).

- [x] **Step 1:** Tests first, scripting `FakeProcessLauncher`: every tool found; `uv` missing; Python 3.11
  only (wrong version); no Python on the path but `uv python find` answers (found, `via: "uv"`); a tool that
  hangs is stopped at ten seconds and reads as missing; at most four commands run at once; cancel stops the
  running ones; every command is in `commands.list` with the job's id; one version line per tool parsed from a
  captured real output (the captures are in the test file, with the tool's version noted).
- [x] **Step 2:** Implement. The mock's launcher answers from a default script (everything found) that a story
  or test can replace.
- [x] **Step 3:** Verify. Commit. The report lists every install link (ruling 16).

### Task 8: `ProjectService`, part 1: detect, open, recent

**Files:** `packages/contract/src/project.ts`; `packages/runtime/src/project/{ProjectService,detect,recent,
strings}.ts` and tests; `apps/desktop/src/main/infra/NodeRecentStore.ts`,
`services/ProjectDialogService.ts`; `apps/renderer/src/shared/project/`; `fixtures/{older-minor,
no-environment,not-oak}/`, `fixtures/README.md`, `fixtures/support-triage/uv.lock`, `tools/fixture-tree.test.mjs`;
`shared/bridge/{fixtures,desktopFixtures}.ts`.

**Consumes:** Tasks 1, 4 and 6.

**Produces (exact names):**
- `detectProject(fs): Promise<Detection>`, with `Detection = { kind: "oak", signal: "dependency" |
  "configAndApp" | "configAndModule" } | { kind: "python" } | { kind: "empty" } | { kind: "other" }`. The
  signals are the spec's, in that order. The third reads only the Python files at the folder's top level (50
  at most, 256 KB each) for an `agentkernel` import. A folder that cannot be listed fails with
  `project.unreadable`; one that does not exist with `project.notFound`.
- `projectSchema`: `{ id: ProjectId, root, name, signal }`. The id is the first 16 hex characters of the
  SHA-256 of the root path.
- Job `project.open { path } -> { outcome: "opened", project } | { outcome: "notAProject", kind: "python" |
  "empty" | "other" }` (owner `welcome`; cancellable). Steps: "Reading the folder", then "Finding the OAK
  version" (the step calls `KernelService.resolve` from Task 9; until then it is a named seam with a test
  double). On "opened" it has closed any project already open, opened the scope with its `ProjectFs`, written
  the recent entry and emitted `domain.changed` for `project`.
- Queries `project.current {} -> { project?: Project }` and `project.recent {} -> { projects: RecentProject[]
  }`, with `RecentProject = { root, name, lastOpenedAt, version?: string, versionNote?: "readOnly" | "newer" |
  "notInstalled", frameworks: string[], missing: boolean }`. `missing` is the only thing checked on disk
  (ruling: Welcome reads no project files). Command `project.removeRecent { root }`.
- `RecentStore` port (`read()`, `write(entries)`): `NodeRecentStore` writes `<userData>/recent-projects.json`
  atomically, 20 entries at most; the mock keeps it in memory.
- Desktop-only query `project.chooseFolder {} -> { path?: string }` (the native folder dialog; the mock answers
  `MOCK_PROJECT_ROOT`).
- Renderer: `useCurrentProject()` and `useCurrentProjectId()` in `shared/project/currentProject.ts` (the
  accessor the `--project` hooks' callers use), fed by `project.current`.

- [x] **Step 1:** The fixtures (ruling 21), with `fixtures/README.md` and the tree test updated, and a real
  `agentkernel` entry in `support-triage/uv.lock`.
- [x] **Step 2:** Tests first. Detection: each fixture, each signal alone, an empty folder, a folder with only
  a README (`other`), an unreadable one. Open: each outcome; opening a second project closes the first; the
  recent list is ordered by last opened, capped, and survives a restart of the service on the same store; a
  recent folder that is gone reads `missing`; cancel during the first step opens nothing.
- [x] **Step 3:** Implement, with the generators (`--shared`, `--owner welcome`; `--desktop` for
  `chooseFolder`).
- [x] **Step 4:** Verify. Commit.

### Task 9: `KernelService`, the read-only flag and the link opener

**Files:** `packages/contract/src/{kernel,operations,errors}.ts`; `packages/runtime/src/kernel/{KernelService,
pyproject,lockfile,probe,upgradeCommand,strings}.ts` and tests; `packages/runtime/package.json` (`smol-toml`);
`packages/runtime/src/scope.ts`; `apps/desktop/src/main/services/LinkService.ts`, `security.ts`;
`apps/renderer/src/shared/kernel/`; `tools/check-kernel-probe.mjs`; the P0 decision record.

**Consumes:** Tasks 2, 3, 4 and 8. The `status` feature folder is created here with `pnpm new:feature status`
(it owns `kernel.resolve`); its screen is Task 15. The `commands` feature folder is created in Task 14.

**Produces (exact names):**
- `readDependency(pyprojectText): { extras: string[], specifier: string, line: string } | undefined` (the
  project's `agentkernel` line in `[project].dependencies`); `readLockedVersion(lockText): string | undefined`.
- `PROBE_SCRIPT` and `parseProbe(stdout): { version?: string, python: string, frameworks: string[] }`. The
  script's module names for the eight frameworks are taken from the imports in
  `ak-py/src/agentkernel/framework/<name>/`, and the report lists them.
- `KernelService.resolve(projectId, ctx?)`: ruling 15. It writes each answer to the capability checker and to
  `scope.readOnly`, and emits `domain.changed` for `kernel`.
- Query `kernel.version { projectId } -> { version: KernelVersionState, pythonVersion?: string,
  pythonEnvironment: "ready" | "none" | "unreadable", frameworks: string[], extras: string[], upgradeCommand?:
  string, knownUpTo: string, floor: string }`. Job `kernel.resolve { projectId }` (owner `status`), for the
  re-read after a change.
- `upgradeCommand(dependency, since)`: `uv add "agentkernel[openai,langgraph,adk]>=0.10"`, keeping the
  project's extras in their order, in the form `docs/docs/installation.md` uses.
- `project.readOnly`: `ProjectFs.write` on a read-only scope fails with it (ruling 11); it has a presentation.
- Command `app.openExternal { url }` (desktop-only): `https` only, the host on a fixed list in `security.ts`
  (the OAK docs and release notes, and the install pages from Task 7); anything else answers
  `app.linkNotAllowed`. The mock records the call and opens nothing.

- [x] **Step 1:** Add `smol-toml` (pinned, recorded). Tests first.
  - Each source alone: the environment (installed), the lock (not installed), the constraint (not installed,
    gating on its lower bound), none (`unknown`, with the reason).
  - The fast answer is published before the environment's and replaced by it.
  - `support`: 0.9.3 is below the floor and sets `readOnly`; 0.12.0 is newer and gates as `KNOWN_UP_TO`.
  - A `pyproject.toml` that does not parse: `unknown`, `pythonEnvironment` unchanged, and the reason names the
    file.
  - A probe that prints nothing, prints something that is not JSON, or runs past 15 seconds falls back to the
    lock.
  - `upgradeCommand` for the fixture's line, a line with no extras, and a line with a marker.
  - A write on a read-only scope is refused; a read is not.
  - `app.openExternal`: an allowed page, `http:`, another host, a `javascript:` URL, an allowed host inside a
    longer host name.
- [x] **Step 2:** Implement. `project.open`'s second step now calls `resolve`.
- [x] **Step 3:** `pnpm check-kernel-probe`: runs `PROBE_SCRIPT` with `ak-py/.venv/bin/python` when it exists
  and checks the answer names `agentkernel`'s own version; says so and passes when there is no such
  environment. Not part of `lint` (ruling 21).
- [x] **Step 4:** Verify. Commit.

### Task 10: `ProjectService`, part 2: watching, git, status and closing

**Files:** `packages/runtime/src/project/ProjectService.ts` and tests; `packages/contract/src/project.ts`;
`apps/desktop/src/main/{closeGate,quit,index,strings}.ts` and tests;
`apps/renderer/src/shared/jobs/interrupted.ts`.

**Consumes:** Tasks 5, 8 and 9.

**Produces (exact names):**
- On open, the service watches the root through the `Watcher` port, for as long as the scope lives. A batch
  that names `pyproject.toml` or `uv.lock` starts `kernel.resolve`; one that names `.git/HEAD` re-reads the
  branch; every batch emits `domain.changed` for `files` with the project's id. No path crosses the bridge.
- Query `project.status { projectId } -> { root, displayRoot, gitBranch?: string, fileSync: "inSync" |
  "reading" | "unreadable", unreadableFile?: string }`. `displayRoot` shortens the home folder to `~`. The
  branch comes from `git rev-parse --abbrev-ref HEAD`, run through `CommandRunner` only when git was found and
  the folder is a repository.
- Command `project.close { projectId }`, served by the runtime's `ProjectService`, which asks through the
  `confirmClose` port from Task 1. On the desktop the port is `closeGate`, the prompt logic lifted out of
  `quit.ts`: with cancellable jobs running it asks (a native dialog, as quitting does). On "close" the service
  cancels them and stops the sessions,
  waits up to `QUIT_WAIT_MS`, then disposes the scope whatever is left and logs it (the close timeout carried
  from P1b). A job that survives quit blocks the close with "Wait" as the default. Closing drops the project's
  command records and clears its version from the capability checker.
- The interrupted-job banner shows only records of the open project, or of no project (final review).

- [x] **Step 1:** Tests first, with `FakeWatcher` and a `FakeClock`: each kind of batch; the watch ends when the
  scope closes; the close prompt's three cases; a runner that never ends is abandoned after the wait and the
  scope still closes; the quit rule's own tests pass unchanged on the shared logic; the interrupted filter.
- [x] **Step 2:** Implement. Verify. Commit.

### Task 11: Components for the three screens (`packages/ui`)

**Files:** `packages/ui/src/components/{toolchain-row,recent-project-row,version-item,commands-view}.tsx` (made
with `pnpm new:component`), `modal.tsx`, `status-bar.tsx`, `version-notice.tsx`, stories and tests for each;
`packages/ui/src/strings.ts`; `tools/story-requirements.json`.

**Consumes:** P1a and P1b components. Presentational only: no contract import. Independent of Tasks 1 to 10, so
it may run early if the owner wants to see the screens sooner.

**Produces (exact names):**
- `ToolchainRow`: the tool, what it is needed for, `path · version` in mono, the state chip ("Found",
  "Missing", "Wrong version" as failed for a required tool; "Not installed" or "Wrong version" as not set up
  for the others; "Checking" as running), and an install link only when action is needed. `ToolchainCard`
  groups rows under "Needed for everything", "Needed by some features" and "Optional", with "Recheck" and "Show
  commands".
- `RecentProjectRow`: name, `PathChip`, framework marks, the version as text with its icon and word
  (`OAK 0.10.2`; `OAK 0.9.3 · read-only`; `OAK 0.12.0 · newer`; `OAK >=0.10 · not installed`), last opened; and
  its "Folder not found" form with "Remove from list".
- `VersionItem`: the status bar's pressable item in its four states, and `VersionPopover` (source, Python,
  frameworks, extras; in an off state the reason, the upgrade command in a `CodeBlock` with copy, and the
  release notes link).
- `CommandsView`: the list on the left (about 360 px) of `CommandRow`s, the selected command's header on the
  right (status, command, folder, duration, "Stop" while it runs, "Copy", "Clear") over one
  `StreamingListView`; a filter row holding the job filter as a removable chip; its empty state. A new command
  never takes the selection.
- `Modal` gains `size="xl"` (a new `w-dialog-xl` token, 1080 px, never wider than the window less its margin).
- `StatusBar` implements the drop order: the path shrinks, then the Studio version hides, then the file sync
  and coding agent chips go icon-only (`StatusChip iconOnly`, with a tooltip); the version item never hides.
- `VersionNotice`'s `control` size, built in P1b, is checked against gate row c and brought into line where it
  differs: the control stays in place with a "Needs {since}" tag, and pressing it (or Enter) opens a popover
  with the version sentence, the upgrade command and the docs link. This is the palette-tile precedent; the
  tile itself is P5.

- [x] **Step 1:** Stories first, for every state the gate note lists, in dark and light, with play checks:
  the three tool tiers with each state; the recent row's five forms; the version item's four states with the
  popover open; `CommandsView` with a running, an ended, a failed and a stopped command, a long output, an
  empty list and a job filter; the status bar at 1440, 1100 and 1000 px (`At1100`, `At1000`); the control-size
  notice for needs-upgrade, removed and unknown.
- [x] **Step 2:** Implement. Keyboard: the command list is one tab stop with arrow keys; the popovers return
  focus to their trigger.
- [x] **Step 3:** Walk each against the UX checklist; record the result in the report (ruling 2).
- [x] **Step 4:** Verify, with new baselines. Commit.

### Task 12: Renderer wiring: the current project, Welcome or the shell, slots, the command store

**Files:** `tests/e2e/{projectSteps.ts,stubs/}` and the existing specs; `apps/desktop/src/main/index.ts` (the
dialog stub) and the renderer's build config (`__STUDIO_DEV__`); `apps/renderer/src/test/`;
`apps/renderer/src/app/{Root.tsx,App.tsx,registry.ts,features.ts}`, `app/routes/router.tsx`,
`app/shell/{Shell.tsx,shellActions.ts,manifest.ts}`; `shared/commands/feature.ts`;
`shared/commands-log/{commandStore.ts,api/}`; `shared/events/reattach.ts`; `shared/kernel/useKernelCatalog.ts`;
tests beside each.

**Consumes:** Tasks 3, 4, 8, 9 and 10.

**Produces (exact names):**
- `FeatureRoute.layout?: "shell" | "bare"` and `FeatureManifest.slots?: { statusBar?, commandsPanel?,
  shellBanner? }`, each `() => ReactNode`. The registry exposes `registry.slots`; a test fails when two
  features fill one slot.
- `Root`: reads `project.current`. No project: the bare routes (Welcome at `/welcome`), and any shell path
  redirects there. A project: the shell, with `CatalogProvider` mounted above it from `useKernelCatalog()`
  (`catalog`, `version`, `versionKnown`, `upgradeCommand`, `openDocs` through `app.openExternal`), and
  `/welcome` redirects to the first tab.
- `useCommandStore`: records by id, filled by `commands.list` on connect and by `command.recorded` events
  (`storeEventHandlers` gains `onCommand`, which P1b left unwired), newest wins by `startedAt` and `state`;
  `selectedId`; `jobFilter`. `useCommands(projectId?)`.
- `shell.showCommands` takes `{ jobId?: string }`: in the shell it opens the bottom panel on Commands with the
  filter set; on Welcome it opens the Commands dialog. `JobProgress`'s "Show commands" passes its job's id.
- The shell renders the three slots in place of its own status bar and Commands empty state, shows the open
  project in `ProjectSwitcher`, and has a "Close project" app command (`project.close`).

- [x] **Step 1:** Tests first: the redirects both ways; a reload with a project open comes back to the shell;
  the store reattaches after a reconnect and a late event never overwrites an ended record with a running one;
  `shell.showCommands` with and without a job; a slot filled twice fails; a gate under the provider reads the
  project's version, and reads "unknown" while it is resolving.
- [x] **Step 2:** Implement. The slots are empty until Tasks 13 to 15 fill them, so the shell shows its P1b
  not-yet states meanwhile. Until Task 13, `/welcome` is a plain screen with one "Open folder" button.
- [x] **Step 3:** Keep every existing test green, since they all start at the shell today.
  - `__STUDIO_DEV__` is defined for the renderer (ruling 3), and About's manifest is listed under it.
  - The mock takes `project?: "support-triage" | "older-minor" | "no-environment" | null`: the project open
    when it starts. `MockApp`, `connectMock` and the stories of shell screens pass `"support-triage"`; the
    browser app passes none and starts at Welcome.
  - `tests/e2e/projectSteps.ts` gets `openFixtureProject(page, name)`: it presses "Open folder" and waits for
    the shell. In Electron the folder dialog is answered by the dialog stub (extended here, behind
    `AK_STUDIO_TEST_HOOKS`) with a temporary copy of the fixture; in the browser by the mock's
    `project.chooseFolder`. The tool stubs and the launch environment of ruling 21 are set up here too.
  - Every existing end-to-end test that needs the shell opens `support-triage` first. A reload keeps the
    project open (main owns it), so "a reload mid-job reattaches" needs no more. "Killing the app mid-job"
    reopens the project from the recent list after the relaunch, then looks for the interrupted banner.
- [x] **Step 4:** Verify: the end-to-end count is unchanged and every test passes. Commit.

### Task 13: The Welcome screen

**Files:** `apps/renderer/src/features/welcome/` (screen, parts, strings, stories, tests).

**Consumes:** Tasks 7, 8, 11 and 12.

- [x] **Step 1:** Stories first, on the mock, one per approved state: returning person; first launch; first
  launch with a required tool missing (the banner names only the missing required tools, "Open folder" stays
  primary and enabled, "New project" is disabled with its reason); Python the wrong version; checking; a
  recent folder missing; the recent rows' version forms; opening (the inline job with "Stop" and "Show
  commands"); the four not-a-project modals (as drawn: empty and Python offer "Create a project here", shown
  not yet available until P4, "Choose another folder" and "Cancel"; unreadable offers "Try again" and "Choose
  another folder"); the Commands dialog open on the detection job.
- [x] **Step 2:** Implement. Detection starts once when Welcome first shows with no result, and on "Recheck".
  "Open folder" asks `project.chooseFolder`, then starts `project.open`; a recent row starts it directly. The
  job shows inline after one second. "New project" and "Describe a project" stay in place, not runnable, with
  the not-yet caption; "Toolchain settings" is left out until P4; the header's settings control opens P1a's
  settings dialog.
- [x] **Step 3:** Tests through the mock: each open outcome reaches its state; cancel returns to Welcome;
  "Remove from list"; keyboard order follows reading order.
- [x] **Step 4:** Walk the checklist at 1440, 1100 and 1000 px. Verify. Commit.

### Task 14: The Commands panel

**Files:** `apps/renderer/src/features/commands/` (view, manifest, strings, stories, tests).

**Consumes:** Tasks 4, 11 and 12.

- [x] **Step 1:** Stories and tests on the mock: the list in run order; selecting a command shows its output
  and keeps the selection when new commands arrive; "Stop" calls `commands.stop` and the row reads "Stopped";
  "Copy" and "Clear"; the job filter as a chip that can be removed; a masked variable reads
  `OPENAI_API_KEY=[hidden]`; the first output line says how many earlier lines were dropped; the empty state.
- [x] **Step 2:** Implement `CommandsView`'s connected form once, used by the `commandsPanel` slot and by the
  Welcome dialog. The feature has no tab; its `show` command is `shell.showCommands`.
- [x] **Step 3:** Verify. Commit.

### Task 15: The status bar, the version popover and the below-floor banner

**Files:** `apps/renderer/src/features/status/` (connected bar, banner, manifest, strings, stories, tests).

**Consumes:** Tasks 9, 10, 11 and 12.

- [x] **Step 1:** Stories and tests on the mock, one per state: supported; not installed; below the floor
  (the item, the popover and the full-width warning banner under the top bar, with the upgrade command to copy
  and the release notes link, not dismissible); newer (the item and popover only: no banner, no toast);
  unknown; resolving. The Python item's three states and the file sync item's three (ruling 22). The banner
  goes when the version re-resolves above the floor.
- [x] **Step 2:** Implement, filling the `statusBar` and `shellBanner` slots. The working directory reveals and
  copies through the existing `PathChip` actions; the branch shows only for a repository.
- [x] **Step 3:** Verify. Commit.

### Task 16: End-to-end verification, and About's place

**Files:** `tests/e2e/{projectSteps.ts,browser.spec.ts,electron.spec.ts}`, `tests/e2e/stubs/` (the helpers and
stubs come from Task 12; this task adds the P2 cases).

**Consumes:** every task above.

- [x] **Step 1:** Extend Task 12's stubs: a stub interpreter added to a fixture copy, a tool that hangs, a tool
  that prints 10,000 lines, and a launch with one required tool left out.
- [x] **Step 2:** Electron and browser, sharing steps:
  - launch with no recent project: Welcome, the toolchain check, the detection commands in the dialog;
  - open `support-triage` with a stub environment: the shell, "OAK 0.10.2" in the status bar with source
    "Installed in `.venv`", the frameworks in the popover, and the detection and opening commands in the
    Commands panel (the spec's end-to-end line);
  - open it with no environment: the version from `uv.lock`, "No Python environment";
  - `older-minor`: the read-only banner with the upgrade command;
  - `no-environment`: "not installed";
  - `not-oak`, and an empty folder: the right modal, and "Choose another folder" works;
  - a required tool missing: the banner, and "Open folder" still opens a project;
  - quit and relaunch: the project is in the recent list with its version;
  - Electron only: change `pyproject.toml` on disk and the version item follows; stop a hanging stub tool and
    its row reads "Stopped"; a 10,000-line burst from a stub tool keeps the frame times within P1b's limits and
    the last line shows; closing a project with a job running asks first.
- [x] **Step 3:** About (ruling 3): confirm its end-to-end proofs still pass unchanged since Task 12, and that
  the production renderer bundle holds no About screen.
- [x] **Step 4:** `pnpm package` and `pnpm test:packaged`, since both were last run before the test kinds
  landed (final review, minor 8): the packaged app has no test kind and no About tab.
- [x] **Step 5:** Three stable runs of the whole end-to-end suite. Verify. Commit.

### Task 17: Skills from real code

**Files:** `ak-studio/.agents/skills/{ak-studio-architecture,ak-studio-new-feature,ak-studio-ui}/`, new
`ak-studio-kernel-capability/`, `ak-studio-testing/`, `ak-studio-design-gate/`, each with `SKILL.md` and
`sample-task.md`; `ak-studio/AGENTS.md`, `ak-studio/CLAUDE.md`; `.agents/skills/ak-dev-review-pr/`.

- [x] **Step 1:** Revise `ak-studio-architecture`: `createCore`, the per-project `ProjectFs`, `CommandRunner`
  and `ctx.run`, the capability checker and the unknown state, read-only, the layer table with
  `kernel-catalog`, shared domains. Revise `ak-studio-new-feature` against what Welcome, Commands and the
  status bar took: `--shared` and `--owner`, slots, bare routes, the worked-example table (ruling 3). Revise
  `ak-studio-ui` for the new components and the `control` size.
- [x] **Step 2:** Write `ak-studio-kernel-capability` (add, change or retire a catalog entry; gate an
  operation, a command and a view on it; the drift test; what does not belong in the catalog). Sample task:
  add an entry and gate one control.
- [x] **Step 3:** Write `ak-studio-testing` (which suite proves what; service tests with `serve()` and the
  fakes; hook and screen tests on the mock; stub tools and fixtures end to end; running under load) and
  `ak-studio-design-gate` (the six steps, the options note, the checklist walk, where a sign-off is recorded).
  Each with a sample task.
- [x] **Step 4:** The Studio section of `ak-dev-review-pr` gains the catalog line: a PR that adds a framework,
  an `AKConfig` section or a deploy target updates the catalog (the spec's risk table).
- [x] **Step 5:** Verify (`pnpm check-skill-refs` checks the skills' links; `pnpm lint` does not read Markdown, and
  the check is not part of it: run it by hand, as `ak-dev-review-pr` and the testing skill say). Commit.

### Task 18: Skill tests and close-out

- [x] **Step 1:** Each of the six skills' sample tasks run three times by a fresh agent in a scratch worktree,
  using only the skills: 18 runs. A run passes when lint, typecheck, tests, stories and review pass with no
  hand edit. A skill that fails is revised and its three runs repeated. Tell each agent to fast-forward its
  worktree to the phase branch first.
- [x] **Step 2:** P1b's parked minors that no task recorded (final review, "not verified"): Task 9's minors 2,
  9 and 10; Task 16 to 17's three; Task 17 to 18's three; Task 8 to 9's M2 and M4. Confirm each in the code or
  fix it; the ledger records which.
- [x] **Step 3:** Docs. Tick the P2 doc and add its Results; the README progress row and decision log (the
  floor, the rulings that changed a design record, owner decisions A to E); the freeze note in
  `architecture.md` gains the P2 differences; fix the stale lines the final review lists (minor 9); record
  every Deferred item (CI, the three-system manual pass).
- [ ] **Step 4:** A final whole-branch review of P2's range, then the six suites on the final tree. Stop and
  report: P3 does not start without the owner's go-ahead.

## Order

```mermaid
flowchart LR
  T1[1 Core seams] --> T3[3 Capability checker]
  T2[2 Catalog and drift] --> T3
  T1 --> T4[4 CommandRunner] --> T5[5 Real ports]
  T1 --> T6[6 Generators]
  T4 --> T7[7 Toolchain]
  T6 --> T7
  T6 --> T8[8 Project: open] --> T9[9 Kernel version]
  T3 --> T9
  T5 --> T10[10 Project: watch, close]
  T9 --> T10
  T11[11 Components] --> T12[12 Renderer wiring]
  T10 --> T12
  T7 --> T13[13 Welcome]
  T12 --> T13
  T12 --> T14[14 Commands]
  T12 --> T15[15 Status]
  T13 --> T16[16 End to end, About]
  T14 --> T16
  T15 --> T16
  T16 --> T17[17 Skills] --> T18[18 Skill tests, close-out]
```

Tasks run one at a time, in number order. Tasks 2 and 11 depend on nothing before them and may move earlier.

## Follow-ups from P1b, and where each lands

| Follow-up (P1b results and final review) | Where |
|---|---|
| I1 About's removal | Kept through P2 (ruling 3, Tasks 16 and 17; owner decision C); deleted in P8, tracked in P4-P12.md |
| I2 One `ProjectFs` per project scope | Ruling 6, Task 1 |
| I3 A `CapabilityChecker` in main and the mock; the capability-id test moved; boundary rules | Ruling 9, Tasks 1 and 3 |
| I4 A line assembler; masking of progress, request, result, info and command records | Ruling 8, Task 4 |
| I5 Baselines and the first CI run | Owner decision B; Deferred by default (ruling 1) |
| Recorded-command store and reattach; `shell.showCommands` filtered to a job | Tasks 4, 12 and 14 |
| Closing a project with running jobs asks, with a timeout | Task 10 |
| A current-project accessor | Task 8 |
| Interrupted-job records filtered by project | Task 10 |
| The unsaved list per window | **Parked.** Phase 1 has one window, so the app-wide list is the window's. It returns with a second window |
| `CatalogProvider` mounted with `upgradeCommand` and a docs opener | Tasks 9 and 12 |
| Real ports on the desktop; required ports or a helper | Rulings 5 and 6, Tasks 1 and 5 |
| Use the generators' `--project` flag; real services emit `domain.changed` | Tasks 6 to 10 |
| The catalog's content | Task 2 |
| Minor 1 stale comment; 3 mock in the production bundle; 4a, 4b; 5 orphan records; 6; 7; 11 core factory | Task 1 |
| Minor 2 the generated store | Task 6 |
| Minor 4c (the `project.notOpen` test on job kinds is vacuous) | Task 9: `kernel.resolve` is the first job with a `projectId`, so the test now has a subject; add its self-test there |
| Minor 4d (`check-fixture` not in lint) | **Parked** with CI: it needs Python on the runner |
| Minor 8 `package` and `test:packaged` | Task 16 |
| Minor 9 stale text | Task 18 |
| Minor 10 orphan validators | **Carried to P3** with the other `SchemaForm` items; Task 18 adds it to that list |
| The parked minors "not verified" | Task 18 |
| Ledger: the `Card` story on OAK 0.6.2 | Already gone from the stories; nothing to do |
| Ledger: team feedback for the canvas (AWS sign-in row, Docker caption, the 55% fade, colour-only status) | Done on the canvas on 26 Nov 2026 (`p2-canvas-report.md`); the stories in Task 11 follow the fixed boards |

## Self-review against the spec

| P2 requirement | Task |
|---|---|
| Design gate, three rows | Signed off 26 Nov 2026; steps 4 and 5 in Tasks 11 and 13 to 15 (ruling 2) |
| 2.1 `CommandRunner`: argument list, working directory, streams, exit status, duration | 4, 5 |
| 2.1 Cancel and process-tree kill on three systems | 4, 5 (Linux run; Windows and macOS **Deferred**, ruling 1) |
| 2.1 Executable lookup per platform | 5 |
| 2.1 Every run recorded and pushed to the renderer; secrets masked in the record | 4, 12, 14 |
| 2.2 Detect each tool with path and version; three states; install links where needed | 7, 11, 13 |
| 2.2 Required and optional tiers; the app installs nothing; detection is visible | 7, 13, 14 |
| 2.3 Open a folder; recent projects in the app's data folder | 8 |
| 2.3 Detection signals, recorded; the four states | 8, 13 |
| 2.3 Open creates the scope, close disposes it; one project per window | 8, 10, 12 |
| 2.3 Watching, the ignore list, debounce, domain events, no raw paths | 5, 10 |
| 2.3 Git branch | 10 |
| 2.4 Three sources in order, the source recorded | 9 (ruling 15) |
| 2.4 Extras, frameworks, the Python version; re-resolve on change | 9, 10 |
| 2.5 The catalog package, `status` and `get` | 2 |
| 2.5 No version versus an unknown version | 3 (ruling 10) |
| 2.5 `CatalogProvider` mounted; `upgradeCommand`; `openDocs` through main | 9, 12 |
| 2.5 The floor and read-only; newer than known | 2, 9, 15 (rulings 10 and 11) |
| 2.5 Seed entries; the drift test | 2 |
| 2.5 The `ak-studio-kernel-capability` skill; the rule for what goes in the catalog | 17 |
| 2.6 Welcome, the status bar, the Commands panel; recent rows; version and source in the bar | 11, 13, 14, 15 |
| 2.7 Revise `ak-studio-new-feature`; write `ak-studio-testing` and `ak-studio-design-gate`; three runs each | 17, 18 |
| Verification: unit tests | 2, 4, 9 |
| Verification: four fixture projects, each to the right state | 8, 16 |
| Verification: the drift test passes and fails when an entry is removed | 2 |
| Verification: end to end, the version and the detection commands | 16 |
| Verification: manual pass on three systems | **Deferred** (ruling 1) |

**Cost note.** Eighteen tasks, about the size of P1b. Task 18 is 18 agent runs, plus three more for each skill
that has to be rewritten. Tasks 4, 9 and 11 are the largest; each may split in two at dispatch if its review
package grows past one reviewer's sitting. Tasks 1 and 3 change files every later task builds on, so a late
finding there is the expensive kind: their reviews get the most care.
