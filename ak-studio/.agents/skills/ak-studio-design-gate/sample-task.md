# Sample task: one screen state through gate steps 4 and 5

Start from the phase branch you were given (fast-forward your worktree to it first, if it was made from another
branch).

This task tests the `ak-studio-design-gate` skill (with `ak-studio-ui` for the stories). Run it in a scratch branch
or worktree, from `ak-studio/`, using only the skills. It is practice and is never merged. Steps 1 to 3 are taken as
done and step 6 is the owner's, so it covers the two steps an agent runs on its own.

## The task

The state: Welcome with a full recent list, the most the list keeps (`RECENT_PROJECTS_LIMIT`, 20 projects), with a
mix of version forms (supported, read-only, newer, not installed, none on record) and one folder that is gone.

1. **Step 4, the prototype.** Add the state to Welcome's stories (`apps/renderer/src/app/Welcome.stories.tsx`) at
   the three widths the skill names: `RecentListFull` (1440 px), `RecentListFull1100` and `RecentListFull1000`,
   built from the existing `story` helper and the mock's `recentProjects` option, with fixture entries written in
   the stories file. Each story's `play` checks that the 20th project's row is on the page and that the gone folder's
   row reads "Folder not found". No component or screen code changes.
2. **Step 5, the review.** Walk the three stories against the UX checklist as the skill says, in both themes, and
   record the walk in the run's report: one line per checklist item, ticked, or what is wrong and which story shows
   it, or why it does not apply. Anything wrong is reported, not fixed (fixing it would change a signed-off screen,
   which needs the owner).

## Done means

All of these, from `ak-studio/`, with no edits beyond what the skills tell you to do (running `pnpm format` is one
of them):

- `pnpm lint` and `pnpm typecheck` pass.
- `pnpm test:storybook` passes for every story but the three new ones, and each new story either passes (dark and
  light, with axe) or its failure is reported in the walk as a finding (the axe rule and the story), not fixed:
  a failure there is a finding about a signed-off screen, for the owner.
- The report has the walk: all thirteen checklist lines, for 1440, 1100 and 1000 px, and both themes; each line
  ticked, failed with the story that shows it, or marked not applicable with the reason.
- Nothing claims a sign-off: no sign-off table, decision log or options note is edited.
- `git status` shows only `apps/renderer/src/app/Welcome.stories.tsx`.

Out of scope: visual baselines (real work commits them, after looking at each), steps 1 to 3 and step 6.
