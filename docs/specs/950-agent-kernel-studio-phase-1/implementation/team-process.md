# Team process from P3: sub-plans, one PR each

Status: approved in discussion with the owner on 1 December 2026, written the same day. It applies to
`ak-studio/` and this spec folder only. Nothing here changes how `ak-py` or the rest of the repository works.

## Why

P0 to P2 built the framework and the shared parts, one person and many agents per phase: one plan of up to
18 tasks, an implementer, a reviewer and fix rounds for every task, three agent runs for each skill's sample
task, and every test suite on every task. It worked, but it was slow and cost a lot of tokens, and a 900-line
plan cannot be shared. From P3 the team builds the Studio together, so the work has to come in pieces that one
person can take, finish and get reviewed on their own.

## Decisions

| # | Decision | Instead of |
|---|---|---|
| 1 | Each phase is split into **sub-plans**, one file each, in a folder per phase: `implementation/P<n>/P<n>.<nn>-<slug>.md`, with the phase's index in `implementation/P<n>/README.md` | One plan file per phase |
| 2 | A sub-plan **stands alone**: a teammate reads it, the skills it names and the code; never another sub-plan's text. What it takes from earlier sub-plans is written down as interfaces | Tasks that rely on the plan around them |
| 3 | **One sub-plan is one branch and one PR** into `feature/950-agent-kernel-studio-phase-1`, branch `studio/P<n>.<nn>-<slug>`, squash-merged when green | Commits straight onto the phase branch |
| 4 | **One developer and their coding agent** carry out a sub-plan in one session. No subagents, no ledger, no per-task reviewer or fix rounds | Implementer, reviewer and fix rounds per task |
| 5 | **Decisions are written in the sub-plan** ("Decisions taken") and repeated in the PR, not in a private ledger | The gitignored `.superpowers/` ledger |
| 6 | Review is **one person and one AI pass** (`ak-dev-review-pr`, run once) on the PR | A review per task and a whole-branch review per phase |
| 7 | **CI runs the long suites** (full Storybook, visual, e2e) on Linux for every PR. Locally the agent runs format, lint, typecheck, unit tests, and only the stories and e2e specs it touched | Every suite on every task, locally |
| 8 | **Skills improve through use.** `check-skill-refs` runs in CI; each PR says whether a skill misled or left a gap, and fixes it in the same PR. The three-run sample tests are dropped; a skill rewritten from the ground up gets one fresh-agent run of its sample at its author's call | 18 sample runs per phase |
| 9 | **The design gate is sub-plan `.00`** of a phase with screens: options on the Claude Design canvas, the checklist, sign-off. The stories are built once, by each screen's own sub-plan, and walked against the checklist in its PR | Storybook prototypes before the build |
| 10 | **Every phase from P3 to P12 is split now**, in full. A sub-plan written against code that does not exist yet says so in its "Before you start" step: check its interfaces against the merged code and fix the sub-plan first if they moved | Detailed plans written only when a phase starts |

A script that replays each skill's sample task (`check-skill-samples`) was proposed in the discussion and
dropped while writing this: the samples are tasks for an agent, not commands to replay, and `check-skill-refs`
already covers what a script can check.

## What a sub-plan holds

The template is [P-template.md](P-template.md). In short:

- **Goal** and **Done when**, items a reviewer can tick from the PR.
- **Size**: S (up to half a day), M (a day), L (two days). Anything larger is split.
- **Depends on**: the sub-plans that must be merged first, by id.
- **Interfaces**: what it consumes and what it produces, with exact names and types.
- **Files**: created and changed.
- **Skills to load**.
- **Steps**: up to about six, each test first, with the exact commands.
- **Checks**: the local checks to run; CI runs the rest.
- **Decisions taken**: empty when written, filled in while building.

## The flow

The flow is written for people in [ak-studio/CONTRIBUTING.md](../../../../ak-studio/CONTRIBUTING.md) and for
agents in the `ak-studio-sub-plan` skill. In short:

1. Take the next sub-plan in the phase index whose dependencies are merged; put your name on it.
2. Branch from the latest phase branch, build it test first in one agent session.
3. Run the local checks for what changed.
4. One self-review of the diff against "Done when".
5. Open the PR with the checklist filled in; CI runs; one person and one AI pass review it.
6. Squash-merge; the PR marks the sub-plan done in the index.
7. The phase's last sub-plan writes its Results; a short phase review checks them against the phase doc.

## CI

`.github/workflows/studio.yml` already runs on pull requests that touch `ak-studio/**`. From P3 its build runs
on Linux only (Windows, macOS and signed installers stay deferred to P12, as before; a pull request still packages
the Linux app and starts it as a check, but uploads no installer); it adds `check-skill-refs`,
retries a failed end-to-end or visual test once and reports the retry, and uploads the visual diffs when a
story changed. The workflow file is the one file outside `ak-studio/` and this folder that the process touches:
GitHub reads workflows only from `.github/workflows/`.

## Not changed

The architecture, the ground rules, the pattern catalogue, the skills' content, the six suites themselves, the
design checklist, and the one-branch rule (`feature/950-agent-kernel-studio-phase-1` holds Phase 1; sub-plan
branches are short and merge into it).
