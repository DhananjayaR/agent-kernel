# P<n>.<nn> · <Title, a plain phrase>

<!-- Copy to implementation/P<n>/P<n>.<nn>-<slug>.md. Delete these comments. Keep it under about 200 lines: if it
does not fit, split it. A teammate must be able to do this sub-plan from this file, the skills it names and the
code, without reading any other sub-plan. -->

| | |
|---|---|
| Phase | [P<n> · <phase title>](README.md) |
| Size | S / M / L (half a day / a day / two days) |
| Depends on | P<n>.<nn>, P<n>.<nn> (merged first), or "none" |
| Branch | `studio/P<n>.<nn>-<slug>` from `feature/950-agent-kernel-studio-phase-1` |
| Skills | `ak-studio-sub-plan`, then the ones this work needs (`ak-studio-architecture`, `ak-studio-new-feature`, `ak-studio-ui`, `ak-studio-testing`, `ak-studio-kernel-capability`, `ak-studio-design-gate`) |
| Status | Not started / In progress (<name>, PR <link>) / Done (PR <link>) |

## Goal

<Two or three sentences: what the user (or the next sub-plan) can do once this is merged, and why it matters.>

## Done when

<!-- Each line is something a reviewer can check from the PR: a behaviour, a test, a story, a doc line. -->

- [ ] ...
- [ ] ...

## Interfaces

**Consumes** (exists in the code before this starts; check each still matches):

- `<exact name>` in `<path>`: `<signature or shape>`

**Produces** (later sub-plans rely on these names; change them only with their sub-plans):

- `<exact name>` in `<path>`: `<signature or shape>`

## Files

- Create: `ak-studio/...`
- Change: `ak-studio/...`
- Test: `ak-studio/...`

## Steps

<!-- Up to about six. Each starts with its test. Give the exact commands and values; never "handle the edge
cases" or "as in P<n>.<nn>". -->

0. **Before you start.** Branch from the latest phase branch. Check every item under "Consumes" against the code;
   if one moved, fix this file first (in the same PR) and say so under "Decisions taken".
1. **<step>.** Test: <the test, its file, what it asserts>. Then: <the change>. Run: `pnpm -C ak-studio test ...`.
2. ...

## Checks

From `ak-studio/`, before the PR (CI runs the full Storybook, visual and end-to-end suites):

- `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
- <only if stories changed> `pnpm test:storybook -t "<story title>"`, then `pnpm build-storybook` and
  `pnpm test:visual:run -g <story id>` for each changed story
- <only if a screen or app flow changed> `pnpm test:e2e -g "<test title>"`
- <only if a skill changed> `pnpm check-skill-refs`

## Out of scope

- <what a reader might expect here but belongs to another sub-plan, with its id>

## Decisions taken

<!-- Empty when the sub-plan is written. While building, add one line for each question this file did not
answer: "<what was decided> — <why> — <what it costs if wrong>". The PR repeats them. -->
