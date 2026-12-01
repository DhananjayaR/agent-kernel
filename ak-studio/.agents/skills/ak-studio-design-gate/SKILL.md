---
name: ak-studio-design-gate
description: >
  Running the design gate for an Open Agent Kernel Studio (OAK Studio, `ak-studio/`) screen, state or pattern: the
  six steps (requirements, review of the sketch, options, prototype, review, sign-off), the options note and its
  sign-off rows, stories as the prototype (real components and fixture data, every checklist state, the required
  story names), the UX checklist walk at 1440, 1100 and 1000 px in both themes, where a sign-off is recorded (the
  phase document's table and the README decision log), and the Claude Design canvas as input, not contract. Use
  this skill when a phase adds or changes a screen, a screen state or a UX pattern, before that UI is built, and
  when asked to prepare an options note, prototype a screen in Storybook or walk a screen against the checklist.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# The design gate

Every phase that adds or changes a screen passes a design gate before its UI is built. The gate is defined once in
`docs/specs/950-agent-kernel-studio-phase-1/implementation/design-process.md`; each phase document lists its screens,
the questions to settle and its sign-off table. This skill is how to run it.

Paths are relative to `ak-studio/` unless they start with `docs/`. Related skills: `ak-studio-ui` (the ground rules
and the pattern catalogue a design is built from, and how stories are written), `ak-studio-new-feature` (building
the screen once the gate is signed off) and `ak-studio-testing` (running Storybook and the visual suite).

## What the gate decides, and what it does not

- **Requirements are fixed; designs are not.** What the person must be able to do comes from the Phase 1 PRD
  (`docs/specs/950-agent-kernel-studio-phase-1/PHASE-1-PRD.md`) and the screen's brief. The gate decides how the
  screen delivers them; it does not reopen them.
- **The canvas is input, not a contract.** The briefs and the Claude Design canvas (the phase document's
  "Claude Design" row names its artboards) are a starting sketch: keep what works, change what does not, and do not
  spend time defending or attacking them. Where a brief's styling differs from the Studio's tokens, the tokens win.
- **The story is the design.** Final designs are built in Storybook from the Studio's own components with fixture
  data, so the approved design and the shipped screen are the same code. A signed-off story supersedes its artboard;
  the differences go to the team so the canvas can follow.
- **Good UX is a deliverable.** A screen is done when it passes the checklist, not when it matches an artboard.
- **Only the design owner signs off.** An agent prepares steps 1 to 5 and records what it found; it never marks a
  row approved.

## The six steps

| Step                  | What happens                                                                                                                                                                  | Output, and where it lives                                                                                                     |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1. Requirements       | What the person must be able to do on the screen, one line each, from the PRD and the brief                                                                                   | The phase document's "Design gate" table, and step 1 of the options note                                                       |
| 2. Review the sketch  | Compare the brief and the phase's artboards with the list: each requirement covered, partly covered or missing; anything drawn that no requirement asks for                   | Gap notes in the options note                                                                                                  |
| 3. Explore            | Where the layout or flow is contested, two or three options with a recommendation and its reason; otherwise go to step 4                                                      | The options note's questions and its sign-off rows                                                                             |
| 4. Prototype          | The screen in Storybook with the real components and fixture data: the main state and every state the checklist asks for                                                      | Stories (and their names in `tools/story-requirements.json` for a pattern)                                                     |
| 5. Review             | Walk the stories against the checklist (below); fix and walk again                                                                                                             | The ticked checklist, in the task report or the PR                                                                             |
| 6. Sign-off           | The design owner approves                                                                                                                                                     | A row in the phase document's sign-off table and a line in the README decision log                                             |

Build work for the screen starts after step 6. Contract, services, hooks and tests for the same phase do not wait.

From P3 the gate is its phase's sub-plan `.00` (`ak-studio-sub-plan`): it writes the options note (steps 1 to 3)
and the owner signs its rows off (step 6) before any screen is built, as P2 did on 26 November 2026. There is no
separate prototype: steps 4 and 5 are done by each screen's own sub-plan, which builds the stories once and records
the checklist walk in its pull request, where the reviewer sees the stories and screenshots.

## The options note (steps 1 to 3)

One note per phase: `docs/specs/950-agent-kernel-studio-phase-1/research/technology/p<n>-design-gate-options.md`.
Read `p2-design-gate-options.md` as the model. Its parts:

1. A header: the date, the gate steps it covers, and **"Nothing here is approved."** until the owner picks.
2. Sources: the PRD, the briefs and the artboards read, and what earlier gates already decided for this phase (a
   pattern a previous gate settled is applied, not reopened).
3. One section per screen (or pattern): step 1's requirements, step 2's review of each artboard (covered, partly,
   missing, drawn but not asked for), and step 3's questions, each with two or three options, what each costs, and a
   recommendation with its reason.
4. "Not drawn, found while reading": states the artboards miss.
5. **The sign-off table**: one row per screen or pattern, lettered (a), (b), (c), each with its recommendations in
   one paragraph and an "Approved (yes or no)" cell the owner fills; plus a last row, "Drawn first", for any screen
   the owner wants drawn on the canvas before deciding. A "no" names the option picked instead.

Options may be written rather than drawn; the "Drawn first" row is how the owner asks for a drawing. When they are
drawn, they go on new artboards beside the originals (`<Artboard>-Option-A`, `-B`), and the chosen one replaces the
artboard after sign-off.

## The prototype (step 4)

- Build each state as a story, from the pattern catalogue in `ak-studio-ui` (a needed pattern that is not there is
  itself a gate row first). Presentational states go in the component's stories in `packages/ui`; the connected
  screen's states on the mock in the feature's stories (`MockApp`, a `FakeClock` from `STORY_START`), or where its
  layout lives (Welcome's in `apps/renderer/src/app/Welcome.stories.tsx`, in the bare layout).
- Every state the checklist asks for: empty, loading, error, cannot read, the version states (unavailable, unknown,
  read-only where they apply), slow and failed operations, and a `Keyboard` story for anything with a keyboard
  model.
- A pattern's signed-off states become required story names in `tools/story-requirements.json`, so check-stories
  fails if one is dropped later.
- Shell-sized stories also exist at 1100 and 1000 px: `atViewport("studio1100")` and `atViewport("studio1000")` over
  the same story, as `Returning1100` and `Returning1000` do in `Welcome.stories.tsx` (the 1440 px frame is
  `studio1440`).
- Copy is final in the prototype: from the strings modules, sentence case, no placeholder text.
- **Fixture data** is written in the story file, copied from the stories already there: Welcome's recent entries
  (the version, `versionNote`, constraint and frameworks forms) are in `RecentListVersions` in `Welcome.stories.tsx`;
  a gone folder is `backend.projectFs(root).setMissing()` in the `story` helper's `prepare` option, as
  `RecentListFolderMissing` does. A recent entry (`RecentEntry`) is `root`, `name`, `lastOpenedAt` (ms; build it
  from `STORY_START`), `frameworks` (catalog ids such as openai and langgraph, or none) and optionally `version`,
  `versionNote` and `constraint`. A full list is `RECENT_PROJECTS_LIMIT` (20) entries: import it from
  `@ak-studio/contract` rather than writing 20. A list of many entries is built in the story file with
  `Array.from({ length: RECENT_PROJECTS_LIMIT }, (_, i) => ...)`; an `i % n` cycle over the forms gives each one a row.
- **A play checks in the app's words**, taken from the strings module (`packages/ui/src/strings.ts`). To check one
  row, not the page: find something inside it, go up to the row with `closest("[data-slot=recent-project-row]")`
  (each component's root has a `data-slot`), and check that element's `textContent` with the story file's
  `check(ok, what)`. What to find depends on the row (`RecentProjectRow`):
  - a row whose folder is there: its open button, named `recentProjectRow.open`, "Open {name}":
    `canvas.findByRole("button", { name: "Open project-20" })`;
  - a gone folder's row has **no open button** (the name is plain text, and the row carries `data-missing`): find
    its notice, `canvas.findByText("Folder not found")` (only when one row is gone), or select it,
    `document.querySelector("[data-slot=recent-project-row][data-missing]")`;
  - any row, whatever its state: after awaiting something on the page, take the rows in list order (the most
    recently opened first), `document.querySelectorAll("[data-slot=recent-project-row]")`, and pick by index or
    by `textContent?.includes(name)` with a name no other row contains (never equality: a row's text holds the
    name, the path chip's path and more). Not `findByText(name)`: the row's path chip repeats the folder's name, so
    it matches twice.

  Renderer plays (typed by `StoryPlay`) have no `within` and no query-by helpers, unlike the stories in
  `packages/ui`, and `findByRole` and `findByText` take plain strings only; "Checking in a play" in
  `ak-studio-new-feature` has the absence check, partial text, and adding `check` to a story file that has none
  (`Welcome.stories.tsx` has none yet).

## The checklist walk (step 5)

Open Storybook (`pnpm storybook`) and walk each story against the UX checklist in `design-process.md`, at **1440 px**
(comfortable), **1100 px** (must hold) and **1000 px** (the window's minimum: must still work), in the dark and the
light theme:

| Checklist line                     | How to check it                                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Job is clear                       | The heading and its sentence say what the screen is for; the first action is the one primary button                   |
| All states exist                   | A story for each: empty, loading, error, cannot read (where it applies)                                               |
| Version states exist               | A gated part shows `CapabilityGate`'s notice (needs, removed, unknown), never a broken control                        |
| Holds at 1100 px, comfortable at 1440 | No sideways scroll of the page at 1440, 1100 and 1000 px; nothing cut that matters (a drop order is decided, not accidental) |
| Keyboard works                     | The `Keyboard` story; Tab order follows reading order; focus is visible; composite widgets follow their written model |
| Built from the pattern catalogue   | Every part is a catalogue pattern or a component in `packages/ui`                                                     |
| Nothing is lost silently           | Unsaved work is guarded (`UnsavedChangesGuard`); a change on disk shows (`ChangedOnDisk`)                              |
| Contrast                           | `pnpm test:storybook` runs axe in both themes; look too, since axe does not see everything                            |
| State is never colour alone        | Every state has an icon or a label (`StatusChip`, the version item's icon and word)                                   |
| The standing promises              | Every command is shown (Commands view, "Show commands"); real infrastructure needs an explicit yes; secrets are names only |
| Copy is final                      | Sentence case, "OAK", no placeholder                                                                                  |
| Slow and failed operations         | Progress for anything over a second (`JobProgress`), Stop for long ones, an error that says what to do next          |
| Motion                             | `motion-reduce:` on anything that moves                                                                               |

Record the walk as one line per checklist item: ticked, or what is wrong and the story that shows it. Fix, walk the
changed stories again, and record the second walk too. A line that does not apply says why ("no file this screen
edits, so nothing to guard").

- **Without a display** (an agent's run), walk the built Storybook in headless Chromium, as the visual suite does:
  `pnpm build-storybook`; serve it with
  `pnpm --filter @ak-studio/ui exec vite preview --outDir storybook-static --port <free port> --strictPort --host 127.0.0.1`
  (in the background; not 6107, which `playwright.visual.config.ts` takes); open
  `/iframe.html?id=<story id>&viewMode=story&globals=theme:<dark|light>` with Playwright at each width (1440, 1100,
  1000 px wide); check sideways scroll with `document.documentElement.scrollWidth <= document.documentElement.clientWidth`,
  and take a screenshot of each to look at. Stop the server afterwards by killing the process that listens on
  its port (`kill $(lsof -ti :<port>)`), not by matching the command's text, which matches your own shell too. The walk script imports `chromium` from
  `@playwright/test` (the root's dependency) when it lives in `.logs/`; run it from `ak-studio/` as
  `node .logs/<name>.mjs`, and Node resolves `@playwright/test` up from `.logs/` to the root `node_modules`;
  `playwright` itself resolves only from `packages/ui/`. Keep the script and its screenshots in `.logs/` (an absolute path), never under `packages/ui/`,
  where they show in `git status`.
- **A story's id** is its title and export name in lower-case kebab case joined by `--`, a new word at each capital
  or run of digits: "Screens/Welcome" and `RecentListFull1100` give screens-welcome--recent-list-full-1100. The
  built Storybook's index.json (in packages/ui/storybook-static) lists them all.
- **Vertical scroll is accepted.** The bare layout's `main` scrolls vertically (`overflow-auto`, in `Root.tsx`), as
  a shell screen's own scrolling area does (`relative h-full overflow-auto`), so a long list below the fold passes the "holds" line, which is about sideways scroll and cut-off
  content. Record it as a finding only when something the state is about (its primary action, its error, the row
  the story exists for) cannot be reached by scrolling, or is hidden behind something fixed. Whether a list should
  scroll on its own is a design question: note it for the owner beside the line, not as a failure.
- **Keyboard with no keyboard model.** A screen built only of buttons, links and fields (Welcome) has no
  composite widget and needs no `Keyboard` story. Walk Tab through the story once (Playwright's
  `page.keyboard.press("Tab")`, reading `document.activeElement` each time) and record the order and that focus
  is visible. If you did not walk it, the line says "not verified" and why; never ticked.
- **Under load** (`uptime` above about 10 on 12 cores) run `pnpm test:storybook --maxWorkers=2` from the start.
  To run only the new stories, filter by test name, the export spaced into words:
  `pnpm test:storybook --maxWorkers=2 -t "Recent List Full"` (each story runs dark and light). A full run took
  4 to 10 minutes at loads of 13 to 19 (4 min 18 s at 13 to 16 in the third sample run).

## Where a sign-off is recorded (step 6)

- **The phase document's sign-off table** (its "Design gate" section): one row per screen, in the format
  `design-process.md` gives: the screen, the options explored (with a link to the options note's row), the decision,
  who approved it and the date.
- **The README decision log** (`docs/specs/950-agent-kernel-studio-phase-1/README.md`, "Decision log"): one line
  with the date, what was approved, by whom, and links to the phase document and the options note.
- **The options note's sign-off table**: each row's "Approved" cell filled ("Yes, 26 Nov 2026").
- A decision found later that changes a signed-off design (a copy point, a new state) is a ruling recorded in the
  phase's plan and, when it changes a design record, in the decision log; it is not a silent edit to the stories.

A PR that adds or changes a screen cites its sign-off row (`ak-dev-review-pr` checks it). UI built before its row is
signed off is refused in review, unless the PR says it is a prototype for the gate.

## Common mistakes

- Treating an artboard as the spec: copying a brief's 40 px controls or its fonts, or arguing with it at length.
- Reopening a requirement, or a pattern an earlier gate settled.
- Marking a row approved, or building the screen before the owner signs off.
- A prototype in a drawing tool instead of stories in the real components.
- Walking only at one width, or only in one theme; leaving out the version states or the error state.
- A walk recorded as "looks good" instead of one line per checklist item.
- A sign-off recorded in one place but not the other.
