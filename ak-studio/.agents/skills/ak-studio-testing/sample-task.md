# Sample task: a job that runs a command, tested on the fakes and the mock

Start from the phase branch you were given (fast-forward your worktree to it first, if it was made from another
branch).

This task tests the `ak-studio-testing` skill (with `ak-studio-new-feature` and `ak-studio-architecture` for the
generator and the runner). Run it in a scratch branch or worktree, from `ak-studio/`, using only the skills. The tests
are the point: the code under them is small.

## The task

Add a feature named `uv-pythons` with one job that asks `uv` which Pythons it knows, in the open project's folder.

1. Generate it: `pnpm new:feature uv-pythons`, then `pnpm new:operation uv-pythons list-pythons --shape job --project`.
2. The job `uv-pythons.listPythons`: input `{ projectId }`; result `{ found, count }` (a boolean and a whole number);
   title "List uv's Pythons"; cancellable; does not survive quit; read-only, so it does not ask before it is stopped
   (`askBeforeStopping: false`). `packages/contract/src/contract.test.ts` pins the exact list of kinds that stop
   without asking, so add `uv-pythons.listPythons` to that test's expected list, as `ak-studio-new-feature` says:
   making a job stop silently is a reviewed decision, and the pin is how a reviewer sees it.
   Its runner runs `uv python list` once through `ctx.run`, in the project's folder (its scope's `root`), and answers
   `found: false, count: 0` when `uv` was not found, otherwise `found: true` and the number of non-empty lines `uv`
   printed. No screen beyond the generated one.
3. Service tests (`UvPythonsService.test.ts`), with the generated `serve()` and the fakes, scripting its
   `FakeProcessLauncher`:
   - three lines of output answer `{ found: true, count: 3 }`, and `launcher.calls` shows `uv` with
     `["python", "list"]` in the project's folder;
   - a missing `uv` (`notFound`) answers `{ found: false, count: 0 }`, and its recorded command says it was not found;
   - a `uv` that hangs, cancelled with `job.cancel`, ends the job `cancelled` and its recorded command `stopped`;
   - a project that is not open is refused with `project.notOpen`.
4. The hook test (`useUvPythonsListPythons.test.tsx`), on the mock, with a `launcherScript` that wraps
   `defaultMockLauncherScript` and answers `uv python list` with two lines: the job started through the hook ends
   with `{ found: true, count: 2 }`.
5. Run `pnpm test` in the background with its output in `.logs/` and an exit line, as the skill says, and wait for
   the exit line.

## Done means

All of these, from `ak-studio/`, with no edits beyond what the skills tell you to do (running `pnpm format` is one
of them):

- `pnpm lint` and `pnpm typecheck` pass.
- `pnpm test` passes, with the new service and hook tests among them; the run's report quotes the last
  `Test Files` and `Tests` lines and the `exit code 0` line from the log. When the no-bail route of "Running under
  load" was used instead, it quotes the renderer's last `Test Files` and `Tests` pair from the members log, the
  `test:generators` pair and the `exit code 0` from the tail log, and each failure's rerun alone.
- No test starts a real process or touches the disk; no test uses `vi.useFakeTimers()`; no second helper sits beside
  `serve()` (anything more a test needs is returned from it).
- The declaration sets `askBeforeStopping: false`; the runner uses `ctx.run`, never `commandRunner` directly.
- If any test failed once and passed when rerun alone, the report names it and how it was rerun.
- `git status` shows only the generated files, the strings module if one was added, and the edits the steps name
  (`contract.test.ts`'s expected list among them).

Out of scope: a screen, stories, visual baselines and end-to-end tests (the stub `uv` answers only `--version`).
