---
name: ak-studio-testing
description: >
  How Open Agent Kernel Studio (OAK Studio, `ak-studio/`) is tested: which suite proves what (unit tests per
  member, Storybook with axe, visual baselines, end to end in the browser and in Electron, and the scripts outside
  them), service tests through a real registry with `serve()` and the fakes (FakeProcessLauncher, FakeWatcher,
  FakeClock, FakeProjectFs, InMemoryRecentStore), hook and screen tests on the mock transport (connectMock, MockApp,
  the mock's `project`, `launcherScript`, `recentProjects` and `closeAnswer` options), end-to-end tests with the
  fixture projects, stub tools and stub interpreters under an isolated PATH and HOME, and running the long suites
  under load (logs in `.logs/`, fewer workers, the known flakes, and how to tell a flake from a failure). Use this
  skill when writing or fixing any Studio test, choosing where a test belongs, or when a suite fails or times out.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# Testing OAK Studio

Paths are relative to `ak-studio/`; commands run from `ak-studio/`. Related skills: `ak-studio-architecture`
("Testing a service": the generated `serve()` and moving its clock), `ak-studio-new-feature` (the generated tests to
update, and the stories and screen tests a feature ships with), `ak-studio-ui` (stories, axe and visual baselines in
detail) and `ak-studio-kernel-capability` (testing a gated operation and a gated view).

## Which suite proves what

| Command               | What it runs                                                                                                                                                                     | It proves                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm lint`           | Biome, check-classes, check-palette, check-stories, compile-schemas, depcruise and their self-tests                                                                              | The static rules: boundaries, the child_process rule, tokens, every component has its stories             |
| `pnpm typecheck`      | `tsc -b` over every member                                                                                                                                                       | Types, including the contract's handler and hook types and the error presentation map                     |
| `pnpm test`           | Each member's vitest run (`packages/contract`, `packages/runtime`, `packages/kernel-catalog`, `packages/ui`'s unit project, `apps/renderer`, `apps/desktop`), the tools' tests and the generator test | Contract rules; every service through a real registry on the fakes; the catalog and the drift test; hooks and screens on the mock (happy-dom); the main process (quit rule, close gate, the Node ports on real temporary folders and real processes) |
| `pnpm test:storybook` | Every story in headless Chromium, dark and light, with axe and the icon-size check                                                                                               | Each state renders, its `play` reaches it, and it is accessible as far as axe can tell                    |
| `pnpm test:visual`    | Builds Storybook, then photographs every story against `tests/visual/__screenshots__/linux/`                                                                                     | Nothing changed that nobody meant to change                                                               |
| `pnpm test:e2e`       | `build:e2e`, then Playwright's two projects: `browser` (the renderer on the mock in Chromium, `tests/e2e/browser.spec.ts`) and `electron` (the built app, `tests/e2e/electron.spec.ts`) | The app as a person uses it: real main process, IPC, native dialogs (stubbed), processes (stub tools), quit and close |

Outside these: `pnpm check-kernel-probe` runs the real version probe against `ak-py/.venv` when it exists (the stub
interpreters' check; not in lint); `pnpm test:packaged` starts the packaged app (after `pnpm package`);
`pnpm check-skill-refs` checks that the skills name only real paths and identifiers.

**Where a test goes.** Logic in a service: a service test. What a hook sends and how a screen shows each state: a
hook or screen test on the mock, and a story per state. A real file system, process or timer: the desktop's tests of
its Node port (`apps/desktop/src/main/infra/`). A path through the app that crosses main and the renderer, or needs a
real process tree or a native dialog: end to end, in Electron. A behaviour both sides share is proved on both:
`apps/desktop/src/main/infra/projectFsContract.test.ts` runs the same cases against `FakeProjectFs` and
`NodeProjectFs`, so a service tested on the fake behaves the same on a real folder.

## Service tests

The generated `<Feature>Service.test.ts` has a `serve()` helper: a started `ServiceRegistry` serving the feature's
operations and the shared job, session and stream operations, over real core services. How to call an operation,
spy on a domain event, run a job with `runUntil` and `stepOnce`, cancel it and read its output is in "Testing a
service" in `ak-studio-architecture`. Extend `serve()` (return what a test needs) rather than writing a second
helper. The fakes (`packages/runtime/src/ports/fakes.ts`, exported by `@ak-studio/runtime`):

| Fake                    | Use                                                                                                                                                                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FakeProcessLauncher`   | Starts nothing. Built with a script, `(request) => FakeLaunchScript`: `{ output: [["stdout", "uv 0.8.4\n"]], exitCode, executablePath }` (each entry is a raw chunk, and `ctx.run`'s `stdout` is the chunks joined as written, so end each line with `\n`), `{ notFound: true }` for a missing program, `{ hang: true }` for one that runs until stopped. Every request is kept in `launcher.calls`. It honours the signal as a real process does. `ToolchainService.test.ts` scripts a whole machine with a table (`world`) |
| `FakeClock`             | Moves only on `advance(ms)`; `sleeping` counts the sleeps waiting. Every wait in a service goes through `clock.sleep(ms, signal)`. Do not combine it with `vi.useFakeTimers()` (`advance` waits on a real `setTimeout(0)`)                                               |
| `FakeWatcher`           | Reports only what a test announces: `watcher.change(root, ["pyproject.toml"])`; `watching(root)` says whether a project's watch is on                                                                                                                                  |
| `FakeProjectFs`         | A folder in memory: `new FakeProjectFs(root, files)`, then `setFile`, `deleteFile`, `setUnreadable(path)`, `setMissing()` and `snapshot()`. Its revisions are not SHA-256: take them from its own `read`                                                                |
| `InMemoryRecentStore`   | The recent list; pass one store's `data` to a new one to model a restart                                                                                                                                                                                              |
| `InMemoryJobRecordStore`| Crash records in memory                                                                                                                                                                                                                                               |

- A job's commands: script the launcher before starting the job; assert on `launcher.calls` (program, arguments,
  folder) and on the recorded commands, not on how the service built them. The recorded commands of a project
  job are `commandRunner.list(projectId)`: a bare `list()` answers only the records with no project.
- **Scripting the launcher.** The generated `serve()` builds `new FakeProcessLauncher()` with no script, and the
  script is a constructor argument only. Give `serve()` a `script` parameter and pass it on, as
  `ToolchainService.test.ts` does:
  `function serve(script: (request: LaunchRequest) => FakeLaunchScript | Promise<FakeLaunchScript> = () => ({}))`,
  then `new FakeProcessLauncher(script)` (`LaunchRequest` from `../ports/processLauncher`, `FakeLaunchScript` from
  `../ports/fakes`). A test then calls `serve((r) => r.executable === "uv" ? { notFound: true } : {})`.
- **A program not found** (`{ notFound: true }`): `ctx.run` answers `notFound: true` rather than throwing, and its
  record ends `ended` with `notFound: true`. The job's own state is what the runner does next: a runner that returns
  a result ends `succeeded`.
- **What a runner gets back.** `ctx.run(...)` answers `{ commandId, exitCode, durationMs, stopped, notFound, stdout }`;
  `stdout` is the raw text as the program wrote it (up to 64 KB), so split it on `"\n"` and drop empty lines yourself.
  Each entry of `launcher.calls` is the `LaunchRequest`: `executable`, `args`, `cwd` (and `env`, `signal`), so
  `expect(launcher.calls[0]).toMatchObject({ executable: "uv", args: ["python", "list"], cwd: root })`.
- **A command that hangs, cancelled** (`{ hang: true }`, as `jobs.test.ts` does in "running a command (ctx.run)"):
  start the job, wait until its command runs,
  `await vi.waitFor(() => expect(commandRunner.list(projectId)[0]?.state).toBe("running"))`, cancel with
  `await registry.request("job.cancel", { jobId })`, then
  `await vi.waitFor(() => expect(jobs.list()[0]?.state).toBe("cancelled"))`; the record is then `stopped`
  (`expect(commandRunner.list(projectId)[0]?.state).toBe("stopped")`).
- A project: open its scope by hand (`scopes.open(id, { root, fs: new FakeProjectFs(root, files) })`) unless the
  test is about opening; `ProjectService.test.ts` drives `project.open` itself with a version resolver it supplies.
  The generated `--project` case opens it inline; with several tests, return an opener from `serve()` instead of a
  second helper: `const open = () => scopes.open(projectId, { root, fs: new FakeProjectFs(root) });` and add `open`
  to what `serve()` returns. The service reads the project's folder as `this.#deps.scopes.require(projectId).root`
  (the `cwd` for its commands), so `launcher.calls[0]?.cwd` is the `root` the test opened.
- Every error code an operation lists: one test each, matching the whole answer (`toEqual({ ok: false, error: ... })`).
- Runtime tests never touch the disk or start a process: that is what the fakes are for, and the boundary rules
  refuse a Node import in `packages/runtime`.

## Hook and screen tests on the mock

The renderer's tests run on the mock transport: the same `createCore` registry the app runs, over the fakes, so a
hook or screen test goes through the real services.

- `connectMock(options)` (`apps/renderer/src/test/connectedMock.tsx`) answers `{ backend, wrapper, dispose }`:
  render a hook with `{ wrapper }`; dispose it in `afterEach`. `MockApp` (`apps/renderer/src/test/MockApp.tsx`) is the
  same for a screen, inside a router, with the patterns' clock set to the mock's.
- Both start with `support-triage` open (`TEST_START_PROJECT`), opened by the real `project.open` job before the first
  answer, so a shell screen sees a project. That project's id is derived from its folder, not its name: read it with
  `(await backend.transport.request("project.current", {})).project?.id`, as `StatusBarSlot.test.tsx` does. A
  generated `--project` hook test does it the other way: `createMockBackend()` (no project open) and a scope opened
  by hand under the id `"support-triage"` at `MOCK_PROJECT_ROOT`; pass that backend its options
  (`createMockBackend({ launcherScript })`) and keep the generated scope. `project: null` starts at Welcome; `"older-minor"` (OAK 0.9.3, below the
  floor) and `"no-environment"` (a constraint only) stage the other version states.
- The other options (`MockTransportOptions` in `apps/renderer/src/shared/bridge/mockTransport.ts`):

  | Option           | Use                                                                                                                                                   |
  | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `clock`          | A `FakeClock` (import it from `shared/bridge/mockTransport`): steps and ticks run only when the test moves it                                          |
  | `launcherScript` | What the mock's processes do; wrap `defaultMockLauncherScript` (exported by `apps/renderer/src/shared/bridge/mockToolchain.ts`) to change one tool or the probe and keep the rest: `(r) => r.executable === "uv" && r.args[0] === "python" ? { output: [...] } : defaultMockLauncherScript(r)`. `features/status/testing/scripts.ts` wraps it this way |
  | `recentProjects` | The recent list the mock starts with                                                                                                                  |
  | `closeAnswer`    | The scripted answer to "close this project while jobs run?" (`"close"` by default); change it later with `backend.closePrompt.answer`                 |
  | `handlers`       | Replace one operation's answer (a refusal, a slow answer) when the real service cannot stage it                                                       |
  | `latencyMs`      | A delay before every answer, for pending states                                                                                                       |

- The backend holds the fakes to drive: `backend.launcher`, `backend.projectFs(root)` (the same `FakeProjectFs` each
  time for a root: `setFile` then `backend.watcher.change(root, paths)` to stage an outside edit), `backend.recent`,
  `backend.openedLinks` (what `app.openExternal` was asked to open) and `backend.closePrompt.asked`.
- A file a test changes in the fixture: `backend.projectFs(MOCK_PROJECT_ROOT)`, then announce it on the watcher, as
  the status bar's tests do for `pyproject.toml`.
- Two patterns need care in happy-dom: `JobProgress` writes its step line twice (visibly and for screen readers), so
  read the job's region by name; `StreamingList` is virtualised and renders no rows without layout, so assert output
  through the stream store. Both are in "Stories and tests" in `ak-studio-new-feature`.
- Before each `clock.advance(ms)`, wait until something sleeps (`clock.sleeping` above 0, or the step on screen).

## End to end

- Steps both projects share live in a steps file (`tests/e2e/projectSteps.ts`, `tests/e2e/aboutSteps.ts`), written
  in the app's words (labels and roles, never imports from the renderer). A shell screen's test opens a project
  first: `openFixtureProject(page, "support-triage")` (presses "Open folder") or `openRecentProject`.
- **The browser project** runs the renderer on the mock: its folder dialog always answers `support-triage`, and it
  covers only what the default mock can stage. Anything else is proved in Electron.
- **The Electron project** runs the built app (`pnpm build:e2e`, which keeps main's test hooks) with:
  - **an isolated PATH and HOME** (P2 ruling 21): `PATH` is `tests/e2e/stubs/bin` only and `HOME` a temporary
    folder, so no real tool, no `~/.local/bin` and no real `uv python find` can answer. A test that needs a tool
    missing launches with it left out.
  - **stub tools** (`tests/e2e/stubs/bin`: `python3.12`, `uv`, `git`), shell scripts that answer their version
    check (and `git` the branch, as "main") with the same versions as the mock, and refuse anything else;
  - **fixture copies**: each test opens a temporary copy of a fixture in `fixtures/` (`support-triage`,
    `older-minor`, `no-environment`, `not-oak`), answered through the stubbed folder dialog (`chooseFixtureFolder`).
    No fixture holds a `.venv`;
  - **stub interpreters** (`tests/e2e/stubs/interpreters`): put at `.venv/bin/python` in the copy. `python` answers
    the version probe with OAK 0.10.2; `python-hang` never answers (Stop); `python-burst` writes 10,000 lines (the
    frame-time check);
  - **stubbed native dialogs**: every message box is answered from a queue (`answerDialogs`), and a dialog no test
    queued fails the test;
  - **test-only job kinds** (`apps/desktop/src/main/testJobs.ts`), started through main's test hooks, for what no
    P2 job can stage (a job that survives quit, a project job that asks before stopping). Never in a production or
    packaged build.
- Run one project or one test: `pnpm test:e2e --project electron -g "older-minor"`. After a build, rerun without
  building: `node tools/e2e.mjs --project browser`. On Linux with no display it runs under `xvfb-run -a` by itself.

## Running under load

Run the long suites in the background with output to `.logs/` (committed empty: git ignores everything in it but
its `.gitkeep`), named for your run so parallel runs never share a file. End the command with an exit line and wait
for that line: `pnpm test` runs several vitest runs, each with its own `Test Files` summary, so the first summary is
not the end, and a run that crashes prints none.

```bash
( pnpm test:storybook; echo "exit code $?" ) > .logs/<worktree>-storybook.log 2>&1 &
until grep -q '^exit code ' .logs/<worktree>-storybook.log; do sleep 15; done
tail -n 25 .logs/<worktree>-storybook.log
```

Then read the summary: vitest's `Test Files  1 failed | 105 passed (106)` and `Tests  ...` (the last pair is the last
run's), Playwright's `120 passed (5.2m)` with any `failed` count above it, and `exit code 0`. In `pnpm test`'s log
each member's lines are prefixed (`packages/contract test:`), and the last unprefixed pair is only
`test:generators`'s, so a member's failure shows only in its prefixed lines: `grep -n "FAIL\|failed" <log>` and
the `exit code` line are the answer. A failure only in `test:generators` (which runs the generators in a copy of
the workspace and then the workspace's checks there, so a load failure in a desktop or hook test surfaces as a
generators failure): rerun `pnpm test:generators` alone. To see each story by name (to confirm your stories ran),
add `--reporter=verbose` to `pnpm test:storybook`.

**`pnpm test` stops at the first failing member** (it is `pnpm -r --if-present test && ...`): after a flake in
`apps/desktop`, the renderer and the tail steps never ran, and the log has no summary for them. `pnpm test` has no
workers flag. Under load, or after one such failure, run every member without stopping, then the tail steps on their
own, each with its exit line:

```bash
( pnpm -r --no-bail --if-present test; echo "exit code $?" ) > .logs/<worktree>-members.log 2>&1
( pnpm check-palette:test && pnpm compile-schemas:test && pnpm fixture-tree:test && pnpm check-renderer-bundle:test && pnpm test:generators; echo "exit code $?" ) > .logs/<worktree>-tail.log 2>&1
```

It counts as a pass when every member and every tail step ran, and each failure in them passed when rerun alone
(named in your report with how it was rerun). One clean `pnpm test` after that is better still, but is not required
when the machine stays loaded.

**In an agent's harness**, start a long run with the harness's own background option and no trailing `&` (drop the
`&` from the examples above: with both, the wrapper can end at once having run nothing), and poll for the exit line
with waits shorter than the harness's foreground limit (some move a command to the background after about 3
minutes). Run one plain command per call and write files with the harness's file tool, not a heredoc: some
harnesses refuse a command that chains `cd`, `&&`, heredocs and git or pnpm, and run nothing.

**When the load rises during a run** (it was low when you checked, and stories or tests you never touched then
fail), do not start the whole suite again: rerun only those, alone and with fewer workers, as "A flake or a
failure" below says, and report them.

| Command                       | Quiet (12 cores, nothing else running) | Loaded (other runs share the machine) |
| ----------------------------- | -------------------------------------- | ------------------------------------- |
| `pnpm lint`, `pnpm typecheck` | 5 to 30 seconds each                   | up to 1.5 minutes each                |
| `pnpm test`                   | 45 seconds to 2 minutes                | 3 to 5 minutes (`test:generators` alone: 2 to 3 minutes) |
| `pnpm test:storybook`         | 1 to 2 minutes (`--maxWorkers=2` too)  | 4 to 10 minutes with `--maxWorkers=2` (seen at loads of 11 to 24) |
| `pnpm build-storybook`        | under 10 seconds                       | under 30 seconds                      |
| `pnpm test:visual:run`        | 5 to 6 minutes                         | about 7 minutes with `--workers=4` at a load of 4 to 10; about 20 minutes with `--workers=2` at 11 to 24 (`pnpm test:visual`, build included) |
| `pnpm test:e2e`               | about 75 seconds with `--workers=2`, after the build | two to three times that      |

**Before committing**, after `pnpm format`, `pnpm lint`, `pnpm typecheck` and `pnpm test`: when a skill changed,
or code a skill names (a renamed file, function, operation or field), also run `pnpm check-skill-refs` from
`ak-studio/`. It is not part of lint or test (CI runs it on every pull request); it must report 0 unresolved.
Locally, run Storybook, visual and e2e only for the stories and specs you touched: CI runs them in full.

**Check `uptime` before a long suite.** Above a load average of about 10 (on 12 cores), start with fewer workers
rather than finding out: `pnpm test:storybook --maxWorkers=2`, `pnpm test:visual --workers=2`. At the default
under load, Storybook times out in a dozen or more stories you never touched (seen at loads of 25 to 44).

**When many tests time out at once**, the machine is overloaded: check `uptime` (a load average well above the core
count, `nproc`) and rerun with fewer workers. From `ak-studio/`, arguments after a script name reach vitest or
Playwright (no `--`): `pnpm test:storybook --maxWorkers=2`, `pnpm test:visual --workers=2`,
`pnpm test:e2e --workers=2`. A background run left over from earlier work (a forgotten Storybook or e2e run) is a
common cause: look for it before blaming the tests.

**A flake or a failure.** A test that fails once is rerun alone before anything is concluded: a renderer test with
`pnpm --filter @ak-studio/renderer exec vitest run <file>`, a desktop test the same way with `@ak-studio/desktop`
(`pnpm --filter @ak-studio/desktop exec vitest run src/main/infra/projectOnDisk.test.ts`), a story with
`pnpm test:storybook <file>` (vitest matches the argument as part of the file's path, so a renderer story's file name
is enough: `pnpm test:storybook Welcome.stories.tsx`; or one story by its test name, the export spaced into words:
`pnpm test:storybook --maxWorkers=2 -t "Recent List Full"`), a screenshot with `pnpm test:visual:run -g <story id>`
(a story you did not touch that fails a confirming full `pnpm test:visual` by a few pixels is rerun this way and
reported; a third full visual run is not needed for it), an e2e test with `-g "<title>"`. It is a flake when it passes alone and again in a full run (while the machine stays loaded, passing alone with everything else run is enough: the pass rule for `pnpm test` above, and a visual story as just said), and its failure says nothing about what you changed (a
timeout, a pixel difference of a percent or so in a story you did not touch). It is a failure when it fails again
alone, or names what you changed. Never retry until green, and never raise a timeout to make a flake pass. The flakes
seen so far, each passing alone:

| Where                         | What                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Renderer unit tests           | `useStudioMutation`'s 300 ms tests, under load (seen inside `test:generators`). The Shell, `Root.test.tsx`, `ShellBanner.test.tsx` and `CommandsPanel.test.tsx` timeouts were Testing Library's 1 s wait on the whole App (up to 4.1 s under load); Testing Library's waits (`findBy*`, `waitFor`) in DOM tests now get 5 s (`src/test/domSetup.ts`; `vi.waitFor` keeps its 1 s), so such a timeout is no longer a known flake |
| Desktop unit tests            | `NodeProcessLauncher` tests, inside `test:generators` (their budgets, `until` among them, now time themselves with `performance.now()` too). `ChokidarWatcher.test.ts`'s debounce test timed itself on the wall clock, which stepped back (an elapsed time of -300 ms); it now uses `performance.now()`. `projectOnDisk.test.ts`'s "expected [...] to include 'running'" was a 1 s poll on a job that writes to disk, with each test's services left running into the next; it now awaits the job and closes them, so it is no longer a known flake |
| `pnpm test:storybook`         | `unsaved-changes-dialog--saving` (a visibility check), once; at default workers under load, timeouts across many stories (Welcome, combobox, input, modal, toast, tree, `CommandsPanel`, desktop shell); Welcome's "Opening 1000" (light), once, at `--maxWorkers=2` and a load of 16 to 24; `patterns-streaming-list--scrolled-up` (light), once, in a full run at a load of about 0.3, then passed alone twice and in the next full run |
| `pnpm test:visual`            | `patterns-streaming-list--following` in the light theme, about 1% of pixels, under load; `patterns-commands-view--dropped-first-line`, dark and light, under load; connected-patterns-commands-panel--selection-kept-while-commands-arrive (dark), 19 pixels, in a second full run |
| `pnpm test:e2e` (Electron)    | A quit test, once; a launch that crashed with "X connection error" under xvfb, once |

Report a flake you see (where, how often, that it passed alone) rather than leaving it out; a new one goes in this
table.

## Common mistakes

- A test helper beside `serve()` instead of returning more from it.
- A runtime test that starts a real process or reads the disk.
- A `FakeClock` moved before the code under test sleeps, or combined with `vi.useFakeTimers()`.
- A screen test that waits for `StreamingList` rows, or `getByText` on a job's step line.
- Scripting the mock's launcher from scratch instead of wrapping `defaultMockLauncherScript`.
- An e2e test that depends on a real tool, the real home folder or a real dialog.
- Waiting for the first `Test Files` line of `pnpm test` instead of the exit line.
- Calling a failure a flake without rerunning it alone, or rerunning a whole suite until it passes.
