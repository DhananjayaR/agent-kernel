# P2 · Open a project and know its Open Agent Kernel version

| | |
|---|---|
| Status | Built 1 Dec 2026 on Linux; final review pending. Windows, macOS and CI are Deferred ([Results](#results)) |
| Business aspect | Getting into a project: open a folder, see what is installed, know which OAK features apply |
| PRD milestone | 1 (Open and read), first half |
| Depends on | [P1b](P1b-data-layer-and-patterns.md) |
| Unlocks | Every later phase. All of them ask this phase "what does this project's version support?" |
| Screens | Welcome, the shell's status bar, the Commands panel |
| Claude Design | [`Start-Welcome`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Main), [`Start-Welcome-FirstLaunch`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-FirstLaunch), [`Start-Welcome-ToolchainMissing`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-ToolchainMissing), [`Start-Welcome-NotAProject`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-NotAProject), [`Start-Welcome-PythonMissing`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-PythonMissing), [`Start-Welcome-FolderMissing`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-FolderMissing), [`Start-Welcome-Opening`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-Opening), [`Start-Welcome-Commands`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-Commands), [`Start-Welcome-NotAProject-Empty`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-NotAProject-Empty), [`Start-Welcome-NotAProject-Python`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-NotAProject-Python), [`Start-Welcome-NotAProject-Unreadable`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-NotAProject-Unreadable), [`Start-Welcome-RecentVersions`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-RecentVersions); [`StatusBar`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-StatusBar), [`BottomPanel`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-BottomPanel), [`StatusBar-Version`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-StatusBar-Version), [`StatusBar-BelowFloor`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-StatusBar-BelowFloor), [`BottomPanel-Commands`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-BottomPanel-Commands), [`VersionUnavailable`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-VersionUnavailable); [`Start-Welcome-Settings`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Start-Welcome-Settings), [`Settings-AgentPermissions`](https://claude.ai/artifact/HxwXUwENoUhpnjKdQb1k8j#artboard-Settings-AgentPermissions) (pages Start, System and Settings). The P2 states were drawn on 26 Nov 2026 from the signed-off decisions |

## Outcome

A person launches the Studio, sees whether their toolchain is ready, opens a folder, and the app says: this is
an OAK project on version X, with these frameworks installed. Every command the app ran to learn that
is listed in the Commands panel. Opening a project on an older version works, and features that version lacks
are marked unavailable instead of failing.

## Scope

**In**

- Welcome screen: open a folder, recent projects, toolchain check, first-launch state. The entry points
  "New project" and "Describe a project" (the AI entry) show their not-yet states until P4 and P6 fill them.
- Project detection and the "not an Open Agent Kernel (OAK) project" state, with "Create a project here" (wired in P4),
  "Choose another folder" and "Cancel".
- Toolchain detection.
- The command runner and the Commands panel.
- File watching and the "changed on disk" notice.
- OAK version detection and the capability catalog.

**Out**

- Showing the project's agents (P3). Creating a project (P4). Settings pages (P4; the "Coding agents" section
  in P6).

## Design gate

Follow [design-process.md](design-process.md). Existing input: briefs 00, 01 and 02 on the feature branch.
Options and recommendations, with the review of each artboard:
[research/technology/p2-design-gate-options.md](../research/technology/p2-design-gate-options.md).

| Screen | Requirements (from the PRD and brief 02) | Questions to settle |
|---|---|---|
| Welcome | Open a folder. See recent projects. See a toolchain check. Start a new project, or describe one to the coding agent (entry points only in this phase). | What a first-time user with nothing installed sees first. Whether a missing optional tool (Terraform, Docker) looks different from a missing required one (Python, `uv`). Where the OAK version of each recent project is shown. |
| Status bar | Working directory, git branch, Python environment state, file sync state. | Where the project's OAK version lives, and what it looks like when the version is below the supported floor. |
| Commands panel | Every command with its output and exit status. | How a long output is shown. How a running command is cancelled. How commands run by the app differ from those run by the coding agent (later). |
| Version states | Not in the PRD; needed by the versioning requirement. | One shared pattern for "this needs OAK ≥ X": on a tab, on a form section, on a palette tile. An upgrade hint that shows the command and never runs it silently. |

**Sign-off**

| Screen | Options explored | Decision | Approved by | Date |
|---|---|---|---|---|
| Welcome | 2–3 per question ([options](../research/technology/p2-design-gate-options.md), row a) | As recommended: first launch and missing tools in one view, a banner naming only missing required tools; "Open folder" primary, the two other entry points with a not-yet caption, "Toolchain settings" left out until P4; tools in three tiers, red only for Python and `uv`; each recent project's OAK version as text in its row; "Show commands" opens the Commands view in a dialog | Dhananjaya Rajasinghe | 26 Nov 2026 |
| Status bar and Commands panel | 2–3 per question ([options](../research/technology/p2-design-gate-options.md), row b) | As recommended: the version in the built slot, pressable, with a popover (source, Python, frameworks, extras); below the floor a warning banner under the top bar with the upgrade command; newer than known a notice in the item and popover only; a drop order at narrow widths; commands as master and detail with one streaming list, "Stop" in the output header, a `source` field on each record for the coding agent's rows from P6 | Dhananjaya Rajasinghe | 26 Nov 2026 |
| Version-unavailable pattern | 2–3 per question ([options](../research/technology/p2-design-gate-options.md), row c) | As recommended: tab and form section as P1b approved; a palette tile stays in place with a "Needs {since}" tag, does not drag, and opens a popover with the version, the upgrade command and the docs link (the precedent for one control); the upgrade command built from the project's own dependency line, shown and never run | Dhananjaya Rajasinghe | 26 Nov 2026 |

## Work packages

Built as feature slices on the [architecture](architecture.md) with the `ak-studio-new-feature`
skill: features `welcome`, `commands`, `status`; services `ToolchainService`,
`ProjectService`, `KernelService`.

### 2.1 Command runner (main process)

- [x] One class, `CommandRunner`, is the only place the app starts a process. P1b defined its interface and
      a fake; this is the real implementation.
  - Takes an executable and an argument list. Never a shell string.
  - Runs in the working directory. Streams stdout and stderr as events. Reports exit status and duration.
  - Supports cancel. Kills the process tree on Windows, macOS and Linux. _Written for all three and unit-tested
    with an injected platform; run for real on Linux only. **Deferred** (the manual pass)._
  - Resolves executables per platform (`PATH`, `.exe` and `.cmd` on Windows). _Lookup is done; **not done:** a
    Windows `.cmd` tool is found but cannot be launched without a shell, which the "never a shell string" rule
    forbids. **Deferred** to the Windows pass; the fix needs an owner exception (see Results)._
- [x] Every run is recorded and pushed to the renderer for the Commands panel.
- [x] Environment values that hold secrets are masked in the recorded command.

### 2.2 Toolchain service

- [x] Detect, with path and version: Python (3.12 or 3.13), `uv`, git, Claude Code, Terraform, Docker, and the
      AWS, Azure and Google Cloud command-line tools.
- [x] Three states per tool: found, missing, wrong version. A missing or wrong-version tool shows an install
      link; a found tool does not (decided 26 Nov 2026).
- [x] Required for everything: Python and `uv`. All others are required only by the feature that uses them.
      Docker is needed only by targets that ship a container image: both containerized targets and Google
      Cloud serverless; AWS serverless needs it only when the Lambda is packaged as an image.
- [x] The app installs nothing. Detection reads the user's own shell environment; a missing tool shows its
      install link. (The environment is the app's own `PATH` plus `~/.local/bin` and `~/.cargo/bin`, ruling 14.
      Asking the login shell for it, needed on macOS, is **Deferred**.)
- [x] Detection runs through `CommandRunner`, so it is visible.

### 2.3 Project service

- [x] Open a folder; keep a recent-projects list in the app's own data folder (not in the project).
- [x] Detect an OAK project: `pyproject.toml` depends on `agentkernel`, or `config.yaml` and `app.py` exist,
      or (the team's signal, brief 02) `config.yaml` and a Python file that registers an OAK module. Record
      which signal matched.
- [x] States: OAK project, Python project without OAK, empty folder, unreadable folder.
- [x] Open creates the project scope from the [architecture](architecture.md); close disposes it. One
      project per window.
- [x] Watch the folder for changes. Ignore `.venv/`, `.git/`, `node_modules/`, `.terraform/`,
      `.akstudio/runs/`. Debounce, then pass the changed paths to the services, which emit domain events
      (`files.changed`, `kernel.changed`). The renderer never sees raw paths for invalidation. (Built as one
      `domain.changed` event with a `domain` field, as in P1b; `.git/HEAD` is let through so the branch stays
      right, ruling 13.)
- [x] Read git branch when the folder is a repository. git is optional.

### 2.4 Kernel version service

- [x] Resolve the project's OAK version, in this order, and record which source answered:
  1. The installed package in the project's environment (`importlib.metadata.version("agentkernel")`, the same
     call the package uses in `ak-py/src/agentkernel/__init__.py`).
  2. The `agentkernel` entry in `uv.lock`.
  3. The constraint in `pyproject.toml` (a range, shown as "not installed yet").
- [x] Report the installed extras and frameworks (which of the eight framework packages import).
- [x] Report the project's Python version.
- [x] Re-resolve when `pyproject.toml` or `uv.lock` changes on disk.

### 2.5 Capability catalog

The catalog answers one question for the whole app: **does this project's OAK version support
feature F?**

- [x] A data package in `ak-studio/` holding one entry per capability:

  ```ts
  type Capability = {
    id: string;               // "deploy.azure.serverless", "config.schedule", "framework.maf"
    title: string;
    since: string;            // first version that has it
    until?: string;           // first version that no longer has it
    replacedBy?: string;      // capability id to point the user to
    docs?: string;            // link to the versioned docs page
    note?: string;            // one line shown in the UI for a breaking change
  };
  ```

- [x] One API: `catalog.status(id, version)` returns `available`, `needs-upgrade` (with `since`) or `removed`
      (with `until` and `replacedBy`); `catalog.get(id)` gives the entry those come from (added in P1b Task 16
      for the command palette's "Needs OAK x.y").
- [x] **No version versus an unknown version.** Until P2, a command's capability is not gated when there is no
      project version (`capabilityGate`, P1b Task 16): right for "no project open". A project whose OAK version is
      not known yet, or cannot be read, must not take that path: gate it with its own reason (such as "OAK version
      unknown") rather than let every capability through.
- [x] One renderer hook and one component for the version-unavailable pattern from the design gate. Built in P1b
      Task 17: `useCapabilityNotice` and `CapabilityGate` (`tab`, `section`, `control`; `CapabilityTag` for a
      section list). P2 mounts `CatalogProvider` with the catalog, the project's version, `upgradeCommand(since)`
      (built from the project's own dependency line, keeping its extras) and `openDocs(url)`. The window opens no
      links itself (`security.ts` denies window-open and navigation), so `openDocs` needs a main-process operation
      (`shell.openExternal` on an allow-listed docs host); until then the notice shows no docs link. `useCapability`
      throws in development for a gate with no provider above it, or under a provider with no project version
      (Welcome): mount `CatalogProvider` above every gate, and keep gates out of no-project screens.
- [x] **Supported floor.** Studio declares the oldest OAK version it opens with full support.
      Decided 26 Nov 2026: **0.10** (the current minor; `ak-py` is 0.10.2). Below the floor the project opens
      read-only with a banner. **Read-only** (decided 26 Nov 2026) means the Studio writes nothing to the project:
      no config edits, canvas additions, templates, coding-agent changes or Terraform files. Viewing, running
      locally and running tests still work. The floor is recorded in the README decision log.
- [x] **Seed entries**, enough to prove the mechanism in this phase:
  - The eight frameworks under `ak-py/src/agentkernel/framework/`.
  - The Terraform targets under `ak-deployment/`, with Azure Functions as the worked example of a removal
    (`docs/specs/957-retire-azure-functions/design.md`).
  - The top-level `AKConfig` sections (`ak-py/src/agentkernel/core/config.py`).
- [x] **Drift test.** Because the Studio lives in this repository, a test compares the catalog with the
      in-tree `ak-py`: every framework folder and every top-level `AKConfig` section has a catalog entry. A
      feature PR that adds a section fails the test until the catalog is updated. This is what keeps the
      catalog honest.
- [x] Write the `ak-studio-kernel-capability` skill: how to add, change or retire a catalog entry and gate
      the UI on it.
- [x] **Rule for what goes in the catalog:** only what cannot be read from the installed package. Config
      fields, defaults and descriptions come from the installed version's own schema (P3), so they are always
      right for that version without a catalog entry.

### 2.6 Welcome screen, status bar, Commands panel

- [x] Build the screens approved at the design gate, on the P1a shell and components and the P1b patterns.
- [x] Recent projects show name, path, OAK version and last opened.
- [x] The status bar shows the resolved version and its source.

## How later phases use the version

| Phase | Uses the version for |
|---|---|
| P3 | Config form generated from the installed version's schema; canvas node kinds gated by the catalog |
| P6, P7 | Which bundled skills exist; whether `ak rules check` exists in the installed version |
| P4 | New project wizard picks the OAK version; templates are chosen by version range |
| P5 | Palette tiles gated by the catalog |
| P8, P9 | Which stream event types and tracing options exist |
| P10, P11 | Which deploy targets exist; which module version matches the package version |

### 2.7 Skills from real code

These are the first real features, so the skills are checked against them.

- [x] Revise `ak-studio-new-feature` against what building `welcome`, `commands` and `status` actually took.
- [x] Write `ak-studio-testing` and `ak-studio-design-gate` from this phase's tests and design gate.
- [x] Run each skill's sample task three times, as in [conventions-and-skills.md](conventions-and-skills.md).

## Verification

- [x] Unit tests: `CommandRunner` (arguments, cancel, exit status), version resolution from each of the three
      sources, `catalog.status` for available, needs-upgrade and removed.
- [x] Fixture projects: one current, one on an older minor, one with no environment yet, one that is not an
      OAK project. Each opens to the right state.
- [x] The drift test passes against in-tree `ak-py` and fails when an entry is removed.
- [x] End-to-end (Playwright): launch, open a fixture folder, see the version in the status bar and the
      detection commands in the Commands panel.
- [ ] Manual pass on Windows, macOS and Linux for executable lookup and process cancel. **Not done. Deferred**
      to the re-entry point in the README; Linux was run by the end-to-end suite and the unit tests.

## Open decisions

- The supported floor version. **Decided 26 Nov 2026:** 0.10.
- Whether the catalog later moves into the `agentkernel` package itself (for example an `ak` subcommand that
  prints it), so the kernel owns its own feature list. Older versions would still need the Studio-side
  catalog. Decide after P3, when the catalog's real shape is known.
- How the Studio handles a project whose version is **newer** than the Studio knows. Proposed: treat unknown
  newer versions as the latest known, with a "Studio update available" notice. **Decided 26 Nov 2026:** as
  proposed.
- Windows and macOS. **Decided 26 Nov 2026:** stay deferred to the re-entry point in the README; the manual
  pass under Verification is marked Deferred until then.

## Results

Built on Linux on 27 November to 1 December 2026, in 70 commits, `81b1551a..41a887bc` (`81b1551a` is the
approved plan). The plan is [P2-plan.md](P2-plan.md); its 22 pre-flight rulings and the owner's decisions A to E
are there. Not pushed.

**What P2 delivered.** A person launches the Studio, sees a toolchain check, opens a folder, and is told which OAK
version it uses and from which source. Every command the app ran to learn that is in the Commands panel.

- Core seams first (Task 1): one `createCore` factory that the desktop and the mock both call, a `ProjectFs` per
  project, and ports that are required instead of looked up.
- `kernel-catalog` holds 43 capability entries, the floor (`FLOOR` 0.10.0), `KNOWN_UP_TO` (0.10.2), version
  comparison, `upgradeCommand`, and a drift test against in-tree `ak-py` that fails when an entry is removed.
  The capability checker runs in the runtime for the app and the mock, with the unknown state.
- `CommandRunner` in the runtime over a `ProcessLauncher` port (`NodeProcessLauncher` and `killTree` on the
  desktop), with a line assembler, masking, records and a 10,000-line stream. Real `ProjectFs`, a chokidar
  `Watcher`, and executable lookup.
- Four services: `ToolchainService` (nine tools, three tiers, install links), `ProjectService` (detect, open,
  recent, watch, git branch, close), `KernelService` (version, source, extras, frameworks, read-only) and
  `CommandsService` (the command list and Stop, over `CommandRunner`). Four shared domains: `project`, `kernel`,
  `toolchain`, `commands`.
- Three features: Welcome (outside the shell), the Commands panel, and the status bar with the version popover
  and the below-floor banner. `pnpm new:operation` gained `--shared` and `--owner`.
- Three fixtures beside `support-triage`: `older-minor`, `no-environment`, `not-oak`.
- Six skills with sample tasks: three revised (`ak-studio-architecture`, `-new-feature`, `-ui`) and three new
  (`-kernel-capability`, `-testing`, `-design-gate`), plus the catalog line in `ak-dev-review-pr`.
- P1b's follow-ups are done or placed (the plan's table): I2, I3, I4 and minors 1 to 7 and 11 are built; I1
  (About's removal) moves to P8; I5 (CI) is Deferred. P1b's parked minors that no task recorded were confirmed
  in the code or fixed (the Mod+J end-to-end test, the AltGr note).

**Test totals** at `234d96d7`, all green: unit tests kernel-catalog 61, contract 88, runtime 519, ui 405, desktop
340, renderer 577; the tail checks (check-palette 40, compile-schemas 10, fixture-tree 7, renderer-bundle 4,
generators 22); Storybook 928; end-to-end 51; visual 930 tests over 928 baseline images (622 tests and 620 images at
the end of P1b); `pnpm lint` and `pnpm typecheck` clean; `pnpm check-skill-refs` 16 files, 0 unresolved. `pnpm test`
also passed 3 of 3 runs under load. `pnpm package` and `pnpm test:packaged` pass (3 of 3): the packaged app has no
test kind and no About tab. After the final review's fixes, the unit totals that changed are runtime 526 and
renderer 578; the other suites keep the counts above, all green.

**Skill tests.** Six skills, three runs each, 18 runs by fresh agents in scratch worktrees. Batch 1: 4 of 6 pass
(`ak-studio-testing` failed on a contract test that pins the kinds that stop without asking;
`ak-studio-kernel-capability` failed on a drift self-test that pinned the real `UNRELEASED` list). Both were
fixed in the code and the skills. Batches 2 and 3: 6 of 6 pass each. Two skill revisions between rounds
(`09071557..c87e9801`, `c87e9801..f60e51c0`) and a close-out pass. The runs found a handful of wrong statements
and many small gaps; all were fixed in the skills.

**Rulings that changed the design records.** All are in the ledger and the plan. The ones that differ from this
spec or from [architecture.md](architecture.md):

- Operations are named by domain, not by screen (ruling 4). Hooks live in `shared/<domain>/api/`; the three
  features hold screens only.
- `CommandRunner` is a runtime class over a `ProcessLauncher` port, not a desktop class (ruling 5). The P1b
  interface and fake are replaced. `LaunchResult` and `CommandResult` carry `executablePath`, so the toolchain
  reports a resolved path.
- `FeatureDeps.projectFs` is a factory; `commandRunner` and `watcher` are required (ruling 6). `createCore`
  builds everything both hosts share (ruling 7).
- Masking (ruling 8): a line assembler inside `CommandRunner`, and the three services mask the text they
  announce. Operation outputs are not masked, so a file read comes back as on disk.
- The capability checker is in `packages/runtime` (ruling 9). An open project with no known version refuses
  gated operations with `kernel.versionUnknown` (ruling 10). A project below the floor is read-only in one
  place, the scope's `ProjectFs`, which refuses writes with `project.readOnly` (ruling 11).
- Read-only is lowered only by a final answer: a fast answer, an unknown answer or a cancelled resolve may only
  raise it. A re-resolve of a project that already has a final answer publishes no fast answer.
- Version sources (ruling 15): the fast answer from `uv.lock` and `pyproject.toml`, then the project's own
  `.venv` interpreter run with `-I` and a 15-second limit, never `uv run`. The probe starts that interpreter
  directly, not through `ProjectFs`, because a venv's python is a link outside the project.
- `kernel.version` returns the project's dependency line (`extras`, `marker`) once filtered for shell safety, and
  the renderer builds one upgrade command per `since` with `upgradeCommand` from `kernel-catalog`. With no safe
  line the gate gives no command, never one that drops the extras.
- `JobContext.commit()` is the point of no return: after it a cancel answers `job.notCancellable`, and the job
  ends with the result of its work. `project.open` commits after its last check. A job kind may declare
  `askBeforeStopping: false`; the read-only detection jobs do, so quitting and closing do not ask about them.
  `project.open` and `project.close` answer a "stay" with an outcome, not an error.
- A command record gains `cwd`, `source`, `state`, `jobId`, `env` and `notFound`. A tool that was not found reads
  "Not found", not "Ended by a signal". Secret environment values show as `NAME=[hidden]`.
- Welcome is outside the shell (a bare layout), and features reach the shell through three manifest slots
  (`statusBar`, `commandsPanel`, `shellBanner`). `DesktopShell` takes a `banner` prop that the shell banner fills,
  full width under the top bar. `VersionItem` gained `unknown` and `resolving` states that the gate did not draw.
  `CommandsView` has one header row.
- A job whose owning feature has no tab raises no finished or failed toast (its own surface shows the result).
- One app-level host shows the outcome of an open started anywhere (the not-a-project and unreadable modals).
- `config.authorization` is in the catalog with `since` 0.10.3 as a marked stopgap: it is in `ak-py` after v0.10.2
  and in no release. `UNRELEASED` lists it, a test fails if an entry above `KNOWN_UP_TO` is not listed, and the
  drift check says "release reached: confirm" once `KNOWN_UP_TO` catches up.
- The skills' sample tasks point at P2's code for query, command and job shapes; About stays for the session and
  the revisioned write until P8 (owner decision C). Its code is out of the production renderer bundle by a
  dynamic import, and `tools/check-renderer-bundle.mjs` runs in `pnpm build`.
- Three small copy points depart from the approved note (ruling 22): "up to 0.10.2" in full, the file sync
  wording, and `since` for capabilities older than the changelog.

**Load-sensitive tests, fixed in the close-out.** `projectOnDisk` polled a job for 1 s (3 of 20 loaded runs failed,
0 of 30 after); the renderer's DOM tests now wait 5 s (1 of 10 before, 0 of 20 after); the dialog-Save test had a
real race against Save's 300 ms pending look; the watcher's debounce test timed itself with a wall clock that
stepped back under WSL2.

**Deferred.**

- **CI and baselines** (owner decision B, ruling 1). The workflow has not run. The 928 baseline images were made on
  WSL2, not in the pinned Playwright image, and the "fails CI" claims are proved by local self-tests only.
  `pnpm check-fixture` stays out of `lint` with it (it needs Python on the runner). One visual story,
  `patterns-streaming-list--following`, flaked once under load (about 1% of pixels, passes alone): watch it on
  the first CI run.
- **The manual pass on Windows and macOS** for executable lookup and process cancel. Process kill, lookup and
  environment handling are unit-tested with an injected platform and run for real on Linux only.
- **Windows `.cmd` tools** (`az`, `gcloud` shims) are found but cannot be launched: Node refuses `.cmd` without a
  shell. The fix is `cmd.exe /d /s /c` with careful quoting, and it needs an owner exception to the "never a
  shell string" rule. Carried to P10, which needs those tools.
- **macOS login-shell `PATH`** (ruling 14), case-insensitive project ids on Windows and macOS, a rename onto a
  folder (`EPERM` on Windows), and drive-relative paths in `NodeProjectFs`.
- `check-kernel-probe` was proved once, against another worktree's `ak-py/.venv` (OAK 0.10.2, Python 3.12.3).

**Carried to later phases.**

- P3: the orphan-validator check in `compile-schemas` joins the `SchemaForm` items; a notice for a change from
  outside the app (the count form of the file sync item); no view-level unsaved work yet, so Close project asks
  about jobs only.
- P4: the three-button modal footer wraps at 480 px; a command that changes a project (`uv add`) must check the
  scope's read-only flag; "Toolchain settings" and a tool that was not found automatically.
- P10: `stopCaution` (job definitions gain it when the first job needs one, such as `terraform apply`, a
  `survivesQuit` job); Windows `.cmd` tools need a shell, since a spawn without a shell cannot run `.cmd`.
- P8: delete About (owner decision C).
- Left in the code as minors, each in the ledger: the 64 KB line split that could cut a secret across two writes,
  `ProjectService.ts` at 682 lines after the final review's fixes (the watch unit could move out), and a stop that
  lands just after a natural exit recording `stopped`.

**For the owner.**

- `config.authorization`'s `since` (0.10.3) is a guess until the release: it could be 0.11.0.
- `request.expectedName`, the text a confirm-by-name modal asks the person to type, crosses the bridge unmasked.
- Seven vendor install links in the toolchain list were not opened online. The task report lists them.
- The status bar and the below-floor banner show no upgrade command for "not installed" (that needs `uv sync`,
  not `uv add`), which departs from the gate's "off state shows the upgrade command".
- The job titles ("Check the toolchain", "Open a project") differ from the approved copy ("Checking this
  computer", "Opening {name}") in the filter chip and the job card.
- A skill run found that with 20 recent projects the gone folder's row can sit below the fold at 1440 and 1000
  px; the implementer accepted a vertical scroll inside the main area.
- Closing a project while it is being reopened now ends the reopen as cancelled, with no message (final review
  I1).
- At the Windows re-entry point, `.cmd` tools need a shell (`cmd.exe /d /s /c`), an exception to "never a shell
  string" (carried to P10).
- Still open from earlier: the P1a sign-off of the shell layout and the minimum window width.

**Final review.** Done on `84815b7f..763eba93`: ready with fixes, no Critical, one Important, seven Minor. The
Important finding (closing a project while it reopens left the window on a project with no scope, and
`project.close` accepted a project still opening) and Minors 2 to 7 are fixed in `763eba93..72249a3d`, each with a
test; a scoped re-review found them fixed. Minor 1 (the renderer cannot see the read-only flag, so the below-floor
banner can go while main still refuses writes) is carried to P4, the first phase that writes.

## Risks

| Risk | Default |
|---|---|
| The catalog goes stale | The drift test, and a line in the PR checklist for feature PRs |
| Version resolution is slow (starting Python) | Read `uv.lock` first for the fast answer, confirm from the environment in the background |
| File watching is heavy on large folders | Ignore list, debounce, and watch only known project paths if needed |
