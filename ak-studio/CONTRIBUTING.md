# Contributing to OAK Studio

How the team builds Open Agent Kernel Studio (OAK Studio) from P3 on. It applies to `ak-studio/` only; the
repository's [CONTRIBUTING.md](../CONTRIBUTING.md) still applies for everything else (commits, sign-off, code of
conduct). Why the process looks like this:
[team-process.md](../docs/specs/950-agent-kernel-studio-phase-1/implementation/team-process.md).

## The short version

Each phase is split into **sub-plans**. One sub-plan is one branch, one pull request, one review. You and your
coding agent build it; CI runs the long tests; one teammate and one AI pass review it.

## Before your first sub-plan

- Set up `ak-studio/` as in [README.md](README.md) (Node 24.22.1, pnpm 12.4.1, `pnpm install --frozen-lockfile`,
  `pnpm exec playwright install chromium`).
- Read [AGENTS.md](AGENTS.md). If you use Claude Code, start it in `ak-studio/` so the Studio skills load.

## Doing a sub-plan

1. **Pick one.** Open the phase index, `docs/specs/950-agent-kernel-studio-phase-1/implementation/P<n>/README.md`.
   Take a sub-plan that is "Not started" and whose "Depends on" sub-plans are all Done. Tell the team (or open a
   draft pull request) so no one else takes it.
2. **Branch** from the latest Phase 1 branch. For now that branch lives on the owner's fork,
   `DhananjayaR/agent-kernel`, not on `yaalalabs/agent-kernel`; pull requests go to the fork's
   `feature/950-agent-kernel-studio-phase-1`. Add the fork once as the remote `fork` (ask the owner for write
   access):

   ```bash
   git remote add fork git@github.com:DhananjayaR/agent-kernel.git
   ```

   Then, for each sub-plan:

   ```bash
   git fetch fork
   git switch -c studio/P3.02-graph-service fork/feature/950-agent-kernel-studio-phase-1
   ```

3. **Build it with your agent.** Ask it to do the sub-plan by its id, for example "Do sub-plan P3.02". The
   `ak-studio-sub-plan` skill tells it how: read only that file and the skills it names, test first, decisions
   written into the file, one session, no subagents. Watch what it does; you own the result.
4. **Check locally** what your change needs (the table in the skill): always `pnpm format`, `pnpm lint`,
   `pnpm typecheck` and `pnpm test`; the stories, screenshots and end-to-end tests only for what you touched. CI
   runs the full suites.
5. **Open the pull request** into `feature/950-agent-kernel-studio-phase-1`, titled
   `P<n>.<nn>: <title> for #950`, with the description from the skill: the "Done when" list ticked, the decisions
   taken, the checks you ran, any skill gap you hit (and fixed), screenshots for screen changes. The same pull
   request marks the sub-plan Done in the index.
6. **Review.** One teammate reviews, and runs one AI review pass (the `ak-dev-review-pr` skill). Fix review
   comments with new commits on the same branch.
7. **Merge** with a squash merge when CI is green and the review is approved. Delete the branch.

## Reviewing a sub-plan's pull request

- Read the sub-plan first. Check each "Done when" line against the diff and its tests.
- Check the "Decisions taken": each one has a reason and a cost, and none quietly changes the phase's scope.
- Run `ak-dev-review-pr` once and weigh what it finds; it is a second pair of eyes, not the verdict.
- Screens: look at the screenshots in both themes and walk the design checklist
  ([design-process.md](../docs/specs/950-agent-kernel-studio-phase-1/implementation/design-process.md#ux-checklist-every-screen)).
- A failure in CI that passed on its retry is a flake: note it; if it is new, it goes in the `ak-studio-testing`
  skill's flake table.

## Writing sub-plans

A phase's sub-plans are written from the template,
[P-template.md](../docs/specs/950-agent-kernel-studio-phase-1/implementation/P-template.md), following the
"Writing a sub-plan" part of the `ak-studio-sub-plan` skill. A change to a sub-plan that is not started is its
own small pull request; one already in progress is changed in its own branch.

## When a skill is wrong

The skills in [.agents/skills/](.agents/skills/) are how the agents know the Studio's rules. If one misled you or
your agent, fix it in the same pull request and say so in the description. Run `pnpm check-skill-refs` after
editing one.
