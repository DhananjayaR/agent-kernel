---
name: ak-studio-sub-plan
description: >
  Carrying out or writing an Open Agent Kernel Studio (OAK Studio, `ak-studio/`) sub-plan: one file under
  `docs/specs/950-agent-kernel-studio-phase-1/implementation/P<n>/`, built by one developer and their coding agent
  on one short branch and merged as one pull request into the Phase 1 branch. Covers picking a sub-plan, the
  branch, building it test first in one session without subagents, recording decisions in the file, the local
  checks for what changed (CI runs the long suites), one self-review, the pull request description, review, and
  writing a new sub-plan from the template. Use this skill when asked to do, continue, review or write a Studio
  sub-plan (an id like P3.02), or to split a phase into sub-plans.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# Sub-plans

From P3, OAK Studio is built by the team in sub-plans. A sub-plan is one file, one branch, one pull request and
one reviewer's sitting. The process and its reasons are in
`docs/specs/950-agent-kernel-studio-phase-1/implementation/team-process.md`; the steps for people are in
`ak-studio/CONTRIBUTING.md`. This skill is the agent's side of both.

## Where things are

- The phase index: `docs/specs/950-agent-kernel-studio-phase-1/implementation/P<n>/README.md`. It lists the
  phase's sub-plans with their dependencies, size, owner and status.
- A sub-plan: `implementation/P<n>/P<n>.<nn>-<slug>.md`. Sub-plan `.00` of a phase with screens is its design
  gate.
- The template: `implementation/P-template.md`.
- The phase's scope and requirements: the phase document the index links to (`P3-read-only-builder.md`, the
  phase's section of `P4-P12.md`), the PRD and the screen briefs.

## Doing a sub-plan

1. **Read the sub-plan, and only it.** Do not read other sub-plans to fill gaps: what this one needs from them
   is under "Interfaces". Then load the skills its header names.
2. **Check it can start.** Every sub-plan under "Depends on" is merged into
   `feature/950-agent-kernel-studio-phase-1` (its status in the index says Done). If one is not, stop and say
   so.
3. **Branch** from the latest Phase 1 branch, named in the header. For now it lives on the owner's fork, not the
   team repository, and pull requests target the fork's branch; [CONTRIBUTING.md](../../../CONTRIBUTING.md) names
   the fork and the remote to add. With `<remote>` that remote:

   ```bash
   git fetch <remote>
   git switch -c studio/P<n>.<nn>-<slug> <remote>/feature/950-agent-kernel-studio-phase-1
   ```

   Set the sub-plan's status line and the index row to "In progress (<name>)" in the first commit.
4. **Check the interfaces.** Each "Consumes" item must match the code (names, types, paths). If one moved, fix
   the sub-plan file first, in the same branch, and add a line under "Decisions taken".
5. **Build it step by step, test first.** For each step, write its test, watch it fail for the right reason,
   make it pass, commit. Follow the skills for how (the generators, the layers, the patterns, the copy rules).
   Work in this one session: do not start subagents, reviewers or parallel workers.
6. **Decide, do not stall.** When the sub-plan does not answer a question, decide it the way the skills and the
   phase document point, write it under "Decisions taken" as
   `<what was decided> — <why> — <what it costs if wrong>`, and go on. Stop and ask the developer only for
   something destructive or irreversible, something security-sensitive, a change outside `ak-studio/` and this
   spec folder, or a sub-plan so wrong that every way forward is a guess.
7. **Stay in scope.** Anything under "Out of scope", or that belongs to another sub-plan, is left alone. A bug
   found on the way that is not this sub-plan's: note it in the pull request; do not fix it here.

## Checks before the pull request

Run from `ak-studio/`. Run what the change needs, not every suite: CI runs the full Storybook, visual and
end-to-end suites on every pull request.

| Changed | Run |
|---|---|
| Anything | `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test` |
| A story or component | `pnpm test:storybook -t "<story title>"`; `pnpm build-storybook`, then `pnpm test:visual:run -g <story id>` for each changed story; a new or changed baseline is looked at, not just accepted |
| A screen or app flow | `pnpm test:e2e -g "<test title>"` for the specs that cover it |
| A skill, or code a skill names | `pnpm check-skill-refs` |

A test that fails: follow `ak-studio-testing` ("A flake or a failure"). Never raise a timeout or retry until
green to pass it.

## One self-review

Read your whole diff once against the sub-plan's "Done when" and the Studio part of the review checklist
(`.agents/skills/ak-dev-review-pr/SKILL.md` at the repository root, section 7). Fix what you find. Do not start
another agent to review.

## The pull request

Into `feature/950-agent-kernel-studio-phase-1`, titled `P<n>.<nn>: <sub-plan title> for #950`. The description:

```markdown
Sub-plan: docs/specs/950-agent-kernel-studio-phase-1/implementation/P<n>/P<n>.<nn>-<slug>.md

## Done when
- [x] <each line from the sub-plan, ticked or explained>

## Decisions taken
- <copied from the sub-plan>

## Checks run locally
- <the commands from the table above, and their results>

## Skills
- <"No gaps", or which skill misled or missed something, and the fix in this PR>

## Screens
<screenshots, dark and light, for any screen or story that changed; "None" otherwise>
```

In the same pull request, set the sub-plan's status and its index row to "Done (PR <link>)". The phase's last
sub-plan also writes the phase's Results section in its phase document.

Review is one person and one AI pass (`ak-dev-review-pr`, run once). Answer review comments with commits on the
same branch. It is squash-merged when CI is green and the reviewer approves.

## Writing a sub-plan

Copy `implementation/P-template.md` to `implementation/P<n>/P<n>.<nn>-<slug>.md` and fill every section.

- **One pull request's worth.** S is up to half a day, M a day, L two days. Larger: split it. Up to about six
  steps.
- **Stands alone.** Everything a teammate needs is in the file, the skills and the code. Never "as in
  P<n>.<nn>" or "see the plan": repeat the names and values.
- **Interfaces are exact.** Under "Consumes" and "Produces", give the exact names, paths and types. Two
  sub-plans that share a name write it the same way.
- **Testable "Done when".** Each line is something a reviewer can see in the pull request: a behaviour with its
  test, a story, a doc line.
- **Few dependencies.** Prefer sub-plans that can run side by side. A shared piece (a contract type, a service)
  goes in its own small sub-plan early in the phase.
- **Order in the index.** `.00` is the design gate when the phase has screens; the rest follow the build
  order. Each phase index row: id, title, depends on, size, status.
- **No placeholders.** No "TBD", "handle errors", "add tests": say which.
