---
name: ak-studio-new-feature
description: >
  Add a feature to Open Agent Kernel Studio (OAK Studio, `ak-studio/`) end to end with the generators: `pnpm
  new:feature [--store]`, `pnpm new:operation --shape query|command|job [--desktop] [--project] [--shared [--owner <feature>]]` and `pnpm new:component`;
  shared domains and job owners; the manifest (tab, routes and bare routes, app commands, job kinds, show,
  capabilities, slots), the hooks, the screen built from the patterns, stories, unit tests and end-to-end tests,
  and what to run before committing. P2's Welcome, Commands and Status features and their shared domains are the
  worked examples (About only for the session and the revisioned write). Also covers session kinds and app
  commands (written by hand) and how to recover when a generator refuses an edit point. Use this skill when asked
  to add a feature, an operation, a screen or an app command to the Studio, or when a `pnpm new:*` generator
  refuses.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# Adding a feature to OAK Studio

A feature is one business slice (Canvas, Config, Deploy, ...): one folder in the renderer, its operations in the
contract, one service, its hooks and its screens. Build it as a vertical slice, contract first, with the
generators. Never hand-write a skeleton a generator makes.

Paths are relative to `ak-studio/`; commands run from `ak-studio/`. Load `ak-studio-architecture` for the rules
behind each step, `ak-studio-ui` for the screen, `ak-studio-design-gate` before a real screen is built,
`ak-studio-testing` for the tests and `ak-studio-kernel-capability` when something needs a newer OAK.

## Before you start

- A screen is built only after its design gate is signed off
  (`docs/specs/950-agent-kernel-studio-phase-1/implementation/design-process.md`; each phase document records its
  sign-off; `ak-studio-design-gate` runs it). Contract, services and hooks do not wait for the gate. A sample task (throwaway practice, never
  merged, like the skills' `sample-task.md` files) is exempt and builds the screen it describes; a real feature's
  screen is not.
- Names are kebab-case, at most 40 characters, never a path: `release-notes`, `read-summary`. The generators refuse
  the reserved feature names `app`, `events`, `features`, `job`, `jobs`, `session`, `sessions`, `shared`, `shell`,
  `stream`, `streams`, `window`, any name a contract or runtime module already has, and Windows device names
  (`con`, `nul`, `lpt1`, ...).
- Every generator plans all its files before writing, refuses rather than overwrites, and writes all or nothing,
  then formats what it wrote with Biome. A refused run changes nothing. `--help` prints the usage.
- What you write by hand is not formatted for you: run `pnpm format` after your edits, before `pnpm lint` (Biome's
  format check fails otherwise).

## 1. The feature folder

```bash
pnpm new:feature word-count
```

Creates `apps/renderer/src/features/word-count/` and lists `wordCountFeature` in `apps/renderer/src/app/features.ts`:

| File                                          | What it is                                                                                               |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `manifest.ts`, `manifest.test.tsx`            | How the feature joins the app: id, title, a route at `/word-count`, no commands, no capabilities, no tab |
| `strings.ts`                                  | The feature's copy (`wordCountStrings`, with its title)                                                  |
| `api/keys.ts`                                 | `wordCountKeys = keys("word-count")`, the query-key factory                                              |
| `components/`                                 | Empty: components used only by this feature                                                              |
| `screens/WordCountScreen.tsx`, `.stories.tsx` | The screen the route mounts (only the title so far) and its stories                                      |

`pnpm new:feature word-count --store` also writes `model/store.ts` and `model/store.test.ts`, the feature store
(Zustand): UI state only, here a selection. Leave `--store` off until the screen has UI state to keep.

A feature whose name a contract or runtime module already has is refused: `commands` (beside the shared
`commands.*` operations) was made by hand as the generator would, less what it does not need. A feature with no
screen of its own (Commands and Status fill shell slots only) drops the route and the `screens/` folder; its
components go in `components/` with their stories.

## 2. Operations

```bash
pnpm new:operation word-count read-summary --shape query
pnpm new:operation word-count save-summary --shape command
pnpm new:operation word-count count-words --shape job
```

The operation is `<feature>.<camelCaseName>` (`word-count.countWords`), declared as `wordCountCountWords`. Each run
writes, end to end:

- the declaration in `packages/contract/src/<feature>.ts` (created and exported from `packages/contract/src/index.ts`
  on the first operation), with input `{}` and output (a job: result) `{}`; a job is `cancellable: true`,
  `survivesQuit: false`, titled from the name;
- its entry in the `operations` map in `packages/contract/src/operations.ts`;
- the handler, a method of `<Feature>Service` in `packages/runtime/src/<feature>/<Feature>Service.ts`, wired in
  `register`, with a case in `<Feature>Service.test.ts` (a real `ServiceRegistry`). On the first operation the
  service is created and its factory listed in `FEATURE_SERVICES` (`packages/runtime/src/features.ts`). A job's
  method is its runner, `(input, ctx: JobContext)`, given to JobService with `jobs.define`;
- the hook `use<Feature><Name>` in the feature's `api/` with its test: a query's uses `useStudioQuery` keyed
  `<feature>Keys.app("<operationCamel>")` (for example `wordCountKeys.app("readSummary")`); a command's `useStudioMutation`; a job's `useStartJob`;
- a job only: its kind in the manifest's `jobs`, so the feature owns its background notices.

Flags:

- `--project`: the input is `{ projectId }`, `errors` lists `ERROR_CODES.projectNotOpen`, the handler calls
  `this.#deps.scopes.require(projectId)` (JobService does it for a job) and a query's hook takes the project's id
  and keys by `<feature>Keys.detail(projectId, "<operationCamel>")`.
- `--desktop` (a query or command whose handler needs Node or Electron): the handler goes in
  `apps/desktop/src/main/services/<Feature>Service.ts`, registered in
  `apps/desktop/src/main/services/registerServices.ts`, and the browser's mock answers it from a fixture added to
  `desktopFixtureHandlers` in `apps/renderer/src/shared/bridge/desktopFixtures.ts`. Keep the fixture's answer in
  step with the real one. A job is never `--desktop`: its runner reaches Node through the ports in `FeatureDeps`.

- `--shared` (`pnpm new:operation <domain> <name> --shape ... --shared`): for a domain several renderer features
  read (`project.*`, `kernel.*`, `toolchain.*`, `commands.*`), which is not a feature and need not exist under
  `features/`. The contract file and the runtime service are the same; the hook and its test go to
  `apps/renderer/src/shared/<domain>/api/use<Domain><Name>.ts`, and `shared/<domain>/api/keys.ts`
  (`<domain>Keys = keys("<domain>")`) is created with the first shared operation. No manifest is edited, except
  for a job (below). It combines with `--project` and `--desktop`. P2 made the `project.*`, `toolchain.*` and
  `kernel.*` operations this way: `pnpm new:operation project close --shape command --shared --project` wrote
  `shared/project/api/useProjectClose.ts`.
- `--owner <feature>`: with `--shared`, the existing feature whose manifest lists a job's kind in `jobs`. Required
  for a shared job (the generator refuses and writes nothing without it); refused for a query or a command, and
  without `--shared`. `toolchain.detect` and `project.open` are owned by `welcome`, `kernel.resolve` by `status`.

With `--project`, the handler (a job's runner too) reads the project's files through
`this.#deps.scopes.require(projectId).fs`, the project's own `ProjectFs`; the generated line is `const _fs = ...`,
so rename it when you use it.

Then fill in what the generator left as `{}`:

1. The schemas: inputs `z.strictObject` with bounds, outputs plain `z.object`, the `errors` the handler can return
   (domain codes only). For a job, the `result` schema and a `title` that reads well.
2. The handler or runner (see `ak-studio-architecture`: `StudioFailure` for errors, `domain.changed` after a write,
   `ctx.step(step, total, label)` (the step's number, the job's step count and its label, as About's `steps.length`
   gives the count), `ctx.stream.write("stdout", text)` (the channel first: `"stdout"`, `"stderr"` or `"info"`),
   `ctx.run` for a process, `ctx.commit()` before a change that must not be left
   half done, `ctx.confirm` and `ctx.cancel()`, every wait through `this.#deps.clock.sleep(ms, ctx.signal)`), and
   its copy in a strings module beside the service. A read-only job the app starts by itself, which loses nothing when
   stopped (P2's `toolchain.detect` and `kernel.resolve`), also sets `askBeforeStopping: false` in its declaration, so
   quitting does not ask about it. (The testing sample task sets it on a job a person starts, to practise the pin
   below; that is practice, not precedent.) It then adds its name to the
   expected list in "stops only the read-only detection jobs without asking on quit or close" in
   `packages/contract/src/contract.test.ts` (sorted). That test pins every silent kind on purpose: a job stopped
   without asking loses whatever it was doing, so making one silent is a reviewed decision, never a side effect of a
   declaration. Replace the
   generated method whole, its doc comment too: the job's ("Runs one `x.y` job; its answer is the job's result.
   `ctx` reports steps, ...") describes the stub, so write one that says what the runner does.
3. **Update the generated tests**: they assert `{}` in and out, and fail once the schemas change.
   - **Service test.** Extend the generated `serve()` (see "Testing a service" in `ak-studio-architecture`). It
     returns `clock`, the `FakeClock` the service sleeps on, and two ways to move it: `await runUntil("succeeded")`
     runs the job to that state and returns it (the generated job test uses it, so it still passes once the runner
     sleeps per step), and `await stepOnce(ms)` waits until the runner sleeps, then runs one step. A bare
     `clock.advance(ms)` straight after the start can come before the runner's sleep and move nothing. It serves
     `job.cancel`: `await registry.request("job.cancel", { jobId })` stops a job (or `await jobs.cancelAll(jobs.list())`
     for every job). It returns `lines`: `await lines(jobs.list()[0]?.streamId)` reads a job's output.
   - **A cancel during a step** (service test): `await stepOnce(ms)` ends step 1; wait for step 2,
     `await vi.waitFor(() => expect(jobs.list()[0]?.progress?.step).toBe(2))`; cancel with no clock move,
     `await registry.request("job.cancel", { jobId: jobs.list()[0]?.id })`; then
     `await vi.waitFor(() => expect(jobs.list()[0]?.state).toBe("cancelled"))` and `expect(clock.sleeping).toBe(0)`:
     the signal ended the wait, and nothing is left asleep.
   - **Hook test.** Pass `createMockBackend({ clock })` a `FakeClock` the same way, or read the job through the
     stores with `connectMock` (`apps/renderer/src/test/connectedMock.tsx`), which proves the events path a view
     relies on. A job that runs a command needs the mock's processes scripted: both take `launcherScript`, a wrap of
     `defaultMockLauncherScript` (the options table in `ak-studio-testing`). In renderer tests and stories, import `FakeClock` from `shared/bridge/mockTransport`. A job's hook
     test, as `apps/renderer/src/features/about/api/useAboutDemoJob.test.tsx` writes it (`useJob` from
     `shared/jobs/jobStore`, `mock` disposed in `afterEach`):

     ```tsx
     const clock = new FakeClock();
     mock = connectMock({ clock });
     const { result, rerender } = renderHook(
     	({ jobId }: { jobId: string | undefined }) => ({
     		start: useAboutDemoJob(),
     		job: useJob(jobId),
     	}),
     	{ wrapper: mock.wrapper, initialProps: { jobId: undefined as string | undefined } },
     );
     const jobId = await act(() => result.current.start.start({}));
     rerender({ jobId });
     await waitFor(() => expect(result.current.job?.progress?.step).toBe(1));
     await act(() => clock.advance(1000));
     await waitFor(() => expect(result.current.job?.progress?.step).toBe(2));
     ```

   - **The clock in renderer tests.** Before each `clock.advance(ms)`, wait until the runner sleeps: the step it
     sleeps in is visible (`job.progress.step`, or the step text on screen) or
     `await waitFor(() => expect(clock.sleeping).toBeGreaterThan(0))`. An advance before that moves nothing.
   - **A `Job` has no `input` field.** To prove a job ran on the input you gave (a command's fixed sample text, say),
     move the clock to the end and check the job's `result`. Export the sample's expected result beside the sample
     text in the strings module (the sample's word count beside the sample), so the manifest and screen tests check it
     without counting again.
   - **A command that starts a job, in a test.** After `runCommand(...)` the job may not exist yet: wait for it
     (`await vi.waitFor(() => expect(mock.backend.jobs.list()[0]).toBeDefined())`, the mock from `connectMock`, as
     About's `manifest.test.tsx` reads its jobs), then move the clock
     a step at a time, waiting for the runner to sleep before each advance (`clock.sleeping` above 0), as the hook
     test above does, until the job's `result` is there.

**Which strings module.** A feature has two, one per side, both exporting `<featureCamel>Strings`. The renderer's
`apps/renderer/src/features/<feature>/strings.ts` holds what the screen and the manifest show (headings, labels,
buttons, command titles, a result line) and any text the screen or a command sends as input (a fixed sample
text). The runtime's `packages/runtime/src/<feature>/strings.ts` holds what the service emits (step labels, output
lines, a job's question, error messages); the screen shows those from the job and the stream, never from a copy of
its own.

### Written by hand: session kinds and app commands

No generator makes these; copy the shapes from About.

- **A session kind**: `defineSessionKind({ kind, args, info, errors? })` in the feature's contract file, added to
  `sessionKinds` in `operations.ts`; its starter in the service's `register`,
  `this.#deps.sessions.define(kind, (args, ctx) => this.start(args, ctx))`, answering `{ info, stop }`; and a hook
  like `apps/renderer/src/features/about/api/useAboutTicker.ts` over `useSession`, `startSession` and `stopSession`.
  Show it with `SessionControl`.
- **An app command**: `defineCommand({ id, title, run, args?, shortcut?, whileTyping?, when?, capability? })` in the
  manifest's `commands` (`apps/renderer/src/shared/commands/command.ts`). The id is `<feature>.<camelCaseVerb>`;
  the title comes from the feature's strings. A command that starts a job calls `startJob(kind, input)`
  (`shared/jobs/jobStore.ts`); one that opens the feature's screen uses `when: canNavigate` and
  `run: () => navigateTo(path)` (`shared/commands/navigation.ts`). Other features run it with `runCommand(id, args)`,
  never by importing this feature.

## 3. The manifest

`apps/renderer/src/features/<name>/manifest.ts` is the only file `app/` imports. `defineFeature`
(`apps/renderer/src/shared/commands/feature.ts`) takes:

| Field          | Rule                                                                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | The folder name                                                                                                                                                                                                                 |
| `title`        | From the strings module; the command palette shows it before each command ("About: Run the demo job")                                                                                                                           |
| `tab`          | `{ label, path, order }`, optional. Tabs are business areas decided at the design gate: do not add one without it. A new tab also changes the tab list in `apps/renderer/src/app/registry.test.ts` and the shell's width checks |
| `routes`       | `[{ path, component, layout? }]`, `/kebab-case` paths, unique across the app. `layout: "bare"` puts the route outside the shell, shown only with no project open (Welcome's `/welcome`); `Root` sends any shell path there while no project is open, and a bare path to the first tab once one is. The default is the shell. A bare screen has no `CatalogProvider` above it, so it holds no `CapabilityGate` |
| `commands`     | Its app commands, each id in the feature's namespace                                                                                                                                                                            |
| `jobs`         | Every job kind the feature owns (the generator adds them). Every contract job kind has exactly one owner (a registry test)                                                                                                      |
| `show`         | The id of a command that brings the feature on screen: the background job notice's "Show". Usually its own; a feature with no screen may name the shell's (Commands: `shell.showCommands`)                                     |
| `capabilities` | Every catalog id the feature uses (no P2 feature uses one; see `ak-studio-kernel-capability`). A test checks each is in the catalog                                                                                              |
| `slots`        | `{ statusBar?, commandsPanel?, shellBanner? }`, each `() => ReactNode`: the shell's fixed places this feature fills, so a feature never edits the shell. Each slot has exactly one feature (the registry refuses a second); an empty one keeps the shell's own. Status fills `statusBar` and `shellBanner`, Commands `commandsPanel` |

A job that can wait for the user needs a tab to carry its badge: a waiting job is never only a toast.

## 4. The screen

Build it from the patterns (`ak-studio-ui`), in this order of preference: a connected wrapper from
`apps/renderer/src/shared/patterns/`, then a component from `@ak-studio/ui`, then a component in the feature's
`components/` (made with `pnpm new:component` only if it belongs in the design system).

| Need                         | Use                                                                                                                                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read data                    | The generated query hook; `isPending` and `showPending` for the 300 ms pending look; a `Skeleton` while it reads                                                                                                                |
| A failure                    | `<ErrorView error={query.error.error} />`, or the failure of a press with `failureOf(reason)` (`shared/patterns/presentError.ts`). A refused start or a failed save is about the whole view: `<ErrorView error={startError} placement="banner" />` under the button, as About's job section does (`AboutScreen.tsx`) |
| Edit and save                | `useWorkingCopy` over the query and the command, with `ChangedOnDisk` and `UnsavedChangesGuard`                                                                                                                                 |
| Start a job and show it      | The generated job hook's `start`, then `<JobProgressList jobIds={useJobIdsToShow(kinds)} />` (below), and `StreamingList` for the newest job's output                                                                           |
| A job left by an earlier run | `<InterruptedJobs kinds={[...the manifest's jobs]} />` at the top of the screen                                                                                                                                                 |
| Something long-lived         | `SessionControl` and `StreamingList`                                                                                                                                                                                            |
| Something a newer OAK adds   | `<CapabilityGate id="..." size="tab \| section \| control">` (see `ak-studio-kernel-capability`)                                                                                                                            |
| The commands a job ran       | Nothing to build: `JobProgress` has "Show commands", which opens the Commands view filtered to the job                                                                                                                         |
| Nothing yet                  | `StateMessage` or `EmptyState`: what the place is for and the first action                                                                                                                                                      |

- **A screen's root is a `div`** (the generator writes `<div className="flex h-full flex-col gap-4 p-8">`), as
  `WelcomeScreen` and `AboutScreen` are; a screen that scrolls makes it `relative h-full overflow-auto`, as About's.
- **Head a screen** with a `div` holding an `h2` and one sentence, as `WelcomeScreen` does; never a `<header>`. A
  screen's stories render it without the shell (and its `<main>`), where a `<header>` is a banner landmark.
  `StreamingList` renders a `<header>` of its own, so a screen `<header>` beside one is a second banner and fails
  axe (`landmark-no-duplicate-banner`, `landmark-unique`).
- **A `<section>` is for a named part** of the screen, labelled by its heading (`aria-labelledby`), as About's
  `Section` and Welcome's `RecentList` are; never the screen's root or an unnamed wrapper.
- **The jobs to show** come from `useJobIdsToShow(kinds)` (`apps/renderer/src/shared/jobs/jobStore.ts`), `kinds`
  being the manifest's `jobs` (the same array `InterruptedJobs` takes): every live job of those kinds and the
  newest whatever its state, oldest first, read from the job store, so a job started from the palette or
  reattached after a reload shows too. Never keep the id `start` answered. Welcome's toolchain check uses it
  (`apps/renderer/src/features/welcome/model/useToolchainCheck.ts`).
- **Input bounds stay in the contract.** A screen does not mirror the input schema's bounds (no `maxLength`
  on a `Textarea`, though it accepts React Aria's): the contract and the kernel are the authority, and an input
  over a bound is refused with `bridge.invalidInput`, shown with `ErrorView`. A later phase may add field limits
  through its design gate.
- All copy comes from `strings.ts`. One primary button per view. A scrolling area is `relative h-full overflow-auto`.
  Copy that changes with a count is a function in the strings module (`result: (n: number) => ...`); test its
  singular and plural on the function itself (`expect(wordCountStrings.result(1)).toBe("1 word")`, then 0 and 2),
  not by running a job per count.
- A press that starts work shows its pending state after 300 ms (`usePendingAfter(flag, callId)`), as "Stop" in
  `apps/renderer/src/features/commands/components/CommandsPanel.tsx` does.

## 5. Stories and tests

- **Screen stories** beside the screen (`check-stories` requires the file). Type-free CSF (the renderer does not
  depend on Storybook): each story renders the screen inside `MockApp` (`apps/renderer/src/test/MockApp.tsx`) with a
  `FakeClock` from a loader (`FakeClock` is imported from `shared/bridge/mockTransport` in a story), one story per
  state, and a `play` that reaches the state. Copy the structure of
  `apps/renderer/src/features/commands/components/CommandsPanel.stories.tsx`: its `Loaded` type
  (`{ loaded: { clock: FakeClock } }`), a loader making `new FakeClock(STORY_START)`, and `StoryPlay` from
  `apps/renderer/src/test/stories.ts` (with `STORY_START`, the time every story's clock starts at, and `waitUntil`
  for what shows outside the canvas, a modal). The renderer has no Storybook types, so `StoryPlay` types by hand the
  parts of the play context the stories use (`canvas.findByRole`, `canvas.findByText`, `userEvent.click`). Compose
  the story file's own `Play` from it, as `apps/renderer/src/app/Welcome.stories.tsx` does
  (`type Play = StoryPlay & Loaded;`), and when a story needs a member it lacks (`userEvent.type`), add it there,
  in the story file (`StoryPlay & Loaded & { userEvent: { type(...): Promise<void> } }`), not in the shared helper.
  Write `play: async ({ canvas, loaded }: Play) => ...`. A screen that needs the app's own layout keeps its
  stories where that layout is: Welcome's are `apps/renderer/src/app/Welcome.stories.tsx` (in the bare layout),
  listed under `coveredBy` in `tools/story-requirements.json`. The one exception to `MockApp`: a screen that reads
  no data and only holds a `CapabilityGate` mounts a `CatalogProvider` alone (`MockApp` mounts none), as
  `CapabilityGate.stories.tsx` does; one that also reads data needs both, the provider inside `MockApp`.
- **A job in a story.** Start it as a person would (press the screen's button in `play`, as `AboutScreen.stories.tsx`
  does), or before the play from `MockApp`'s `onReady(backend)`:
  `onReady={(backend) => void backend.transport.request("<feature>.<name>", input)}`, as
  `StatusBarSlot.stories.tsx` starts `toolchain.detect` (a project job takes the open project's id from
  `project.current` first). Then move the clock one step at a time, waiting for the runner's sleep before each move:
  `await waitUntil(() => loaded.clock.sleeping > 0)` (or a step visible on screen), then
  `await loaded.clock.advance(ms)`. A story that ends part way (`Running`) stops after one step; one that shows the
  result moves the clock through every step. To know the start landed before you move the clock, await the job's
  "Stop" button: `await canvas.findByRole("button", { name: "Stop" })` (the `JobProgress` card shows it while a
  cancellable job runs; `AboutScreen.stories.tsx`'s `JobWaiting` awaits it before its first `advance`). With two
  things running (two jobs, or a job and a session's Stop) the name matches twice and `findByRole` throws: wait on
  the job's card instead, `await canvas.findByRole("region", { name: "<job title>" })`.
- **Checking in a play** (a renderer story; the renderer has no Storybook dependency). `StoryPlay` has `findByRole`
  and `findByText` only, and both take a plain string: `findByText(text)` has no options (no `{ exact: false }`) and
  `findByRole(role, { name })` takes the whole accessible name as a string, never a RegExp (either fails the
  typecheck). To match part of a text or a pattern, find something whole first, then read `textContent`: a job's
  card by its region name (`await canvas.findByRole("region", { name: "<job title>" })`, then
  `.textContent?.includes("Reading the text")`), or wait on the page,
  `await waitUntil(() => document.body.textContent?.includes(label) === true)` (`JobProgress`'s step line is
  "Step 2 of 3 · label", so the label alone is never a whole text). A control whose name has more than its label (a
  gated control is named label plus tag): `(await canvas.findByText(label)).closest("button") as HTMLElement`
  (`closest` may answer null; the cast is the house form, as `Welcome.stories.tsx` writes it). Anything else is a
  plain DOM check
  that throws, with the story file's own `check(ok, what)` (`if (!ok) throw new Error(what)`, as
  `BelowFloorBanner.stories.tsx` writes it). A story file that has none yet (`Welcome.stories.tsx` has none) gets
  it as a plain function at the top: `function check(ok: boolean, what: string): void { if (!ok) throw new Error(what); }`. An absence: first await something that is there once the state has
  rendered, then `check(el.textContent?.includes("Needs") !== true, "a tag on the available control")` or
  `check(document.querySelector("[data-slot=...]") === null, "...")`. Scope a check to one row or card with
  `closest("[data-slot=<its slot>]")` on an element found inside it, then read its `textContent`. (Renderer plays
  have no `within`; the stories in `packages/ui` import `within` and `expect` from Storybook's test module, as
  `recent-project-row.stories.tsx` does.)
- **The generated stubs are replaced, not extended**: the screen's `Default` story (`export const Default = {}`)
  gives way to the stories of the screen's real states, and the generated manifest test (it renders the screen bare)
  is rewritten once the screen reads data: render it inside `MockApp`, as
  `apps/renderer/src/features/about/manifest.test.tsx` does, and test the route, `show` and each command.
- **Screen test** (`screens/<Name>Screen.test.tsx`): each section through its pattern on the mock, with a
  `FakeClock` the test moves (`act(() => clock.advance(ms))`), as `WelcomeScreen.test.tsx` does. Two patterns need a
  particular query:
  - `JobProgress` writes its step line ("Step 1 of 3 · Reading the text") twice: visibly and in an `sr-only`
    status for screen readers, so `getByText` finds two. Read the job's card, the region named after the job's
    title: `screen.getByRole("region", { name: "<job title>" }).textContent`.
  - `StreamingList` is virtualised, and happy-dom has no layout, so its rows never render in a unit test. Assert
    output through the stream store, `useStreamStore.getState().streams`, as `CommandsPanel.test.tsx` does.
    Stories run in a real browser and can find the rows.
  - **A refused start** (an input over the contract's bound, answered `bridge.invalidInput`): put the long text in
    with `await user.click(field)` then `await user.paste(text)`, not `user.type` (it types one key at a time, far too
    slow for 100,001 characters), press the button, and assert `await screen.findByRole("alert")`: `ErrorView` in its
    banner frame is an `InlineBanner`, whose role is "alert" for an error (`ErrorView.test.tsx` finds it so).
- **Service tests**: every operation through a real registry, including each error code it lists.
- **End-to-end** (when the screen ships): steps shared by `tests/e2e/browser.spec.ts` (the mock in Chromium) and
  `tests/e2e/electron.spec.ts` (the built app), in a steps file like `tests/e2e/projectSteps.ts`. A shell screen's
  test opens a project first (`openFixtureProject`). The steps use the app's words, not imports from the renderer.
  Which suite proves what, the stub tools and fixtures: `ak-studio-testing`.

## 6. Before committing

From `ak-studio/`:

```bash
pnpm format       # Biome writes its formatting and safe fixes into what you edited by hand
pnpm lint         # Biome, check-classes, check-palette, check-stories, compile-schemas, depcruise and self-tests
pnpm typecheck
pnpm test         # unit tests of every member, the tools' tests and the generator test
pnpm test:storybook -t "<story title>"   # only the stories you added or changed
pnpm build-storybook && pnpm test:visual:run -g <story id> --update-snapshots=missing   # new stories: open and commit each new image
pnpm test:e2e -g "<test title>"           # only the specs a changed screen or flow touches
```

CI runs the full Storybook, visual and end-to-end suites on every pull request (the `ak-studio-sub-plan` skill).

`pnpm lint` stops at the first check that fails. Run the long suites in the background with output to
`.logs/<worktree>-<suite>.log` (the folder is there already; git ignores the logs; a name unique to your run),
ending with an exit line to wait on: `( pnpm test; echo "exit code $?" ) > .logs/<worktree>-test.log 2>&1 &`.
`pnpm test` takes 45 seconds to 2 minutes on a quiet machine and 3 to 5 minutes while other runs share it. The
wait loop, every suite's times (quiet and loaded), the fewer-workers commands (`pnpm test:storybook --maxWorkers=2`)
and the known flakes are in "Running under load" in `ak-studio-testing`. A single renderer test that times out under
load: rerun it alone (`pnpm --filter @ak-studio/renderer exec vitest run <file>`)
before concluding anything.

- **Load.** Check `uptime` first: above about 10 (on 12 cores) start `pnpm test:storybook --maxWorkers=2` and
  `pnpm test:visual --workers=2`; at the default they time out in stories you never touched.
- **One screen's stories**: `pnpm test:storybook <name>` (`pnpm test:storybook WordCountScreen`), renderer stories
  included; add `--reporter=verbose` to see each story by name, dark and light.
- **`pnpm test` failing only in `test:generators`** (its last step, which runs the generators in a temporary copy
  of the workspace and then the workspace's own checks there, so a load failure in a desktop or hook test shows up
  as a generators failure): rerun `pnpm test:generators` alone before concluding anything.
- **`pnpm test` output**: each member's lines are prefixed (`packages/contract test:`); search the log for `FAIL` and
  for the `exit code` line. The last unprefixed `Test Files` pair is `test:generators`'s alone.
- **`pnpm test` stops at the first failing member**: a flake in `apps/desktop` means the renderer and every tail
  step never ran. Under load, run every member without stopping, then the tail steps, as "Running under load" in
  `ak-studio-testing` gives them (`pnpm -r --no-bail --if-present test`, then the four tools' `...:test` steps and
  `test:generators`).
- **In an agent's harness**, start a long run with the harness's own background option and no trailing `&` (drop
  the `&` from the example above: with both, the wrapper can end at once and run nothing), and poll the log for the
  exit line with waits under its foreground limit (some harnesses move a command to the background after about 3
  minutes). Run one plain command per call and write files with the harness's file tool, not a heredoc: some
  harnesses refuse a command that chains `cd`, `&&`, heredocs and git or pnpm, and run nothing.

A PR is one slice: one operation, one component or one screen state, with its stories and tests.

## The worked examples

P2's first real features were made with these generators, and their shared domains hold one of most shapes. Read
them; import nothing from another feature. About (`apps/renderer/src/features/about/`, `packages/runtime/src/about/`,
`packages/contract/src/about.ts`) is throwaway: it stays only for the two shapes P2 has no real example of, each
until the phase that replaces it, and is deleted in P8. (No P2 job asks the user either; until one does, the
approval pattern's runner is About's demo job, as `ak-studio-architecture` says under "Jobs".)

| Shape                   | Contract                                                 | Service                                                                                                   | Hook                                                                                       | On screen                                                                                     | Until        |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------ |
| query                   | `project.recent`, `toolchain.status`                     | `ProjectService.recent()`, `ToolchainService.status()`                                                    | `useProjectRecent`, `useToolchainStatus` (in `shared/project/api/`, `shared/toolchain/api/`) | `RecentList` and `ToolchainSection` on Welcome: data, pending, `ErrorView`                    | kept         |
| command                 | `project.close`, `commands.stop`                         | `ProjectService.close()` (asks `confirmClose` first), `CommandsService.stop()` (cancels the owning job)    | `useProjectClose`; `commands.stop` has none: `CommandsPanel` sends it with `requestStudio`  | `shell.closeProject` (`closeCurrentProject`); "Stop" in `CommandsPanel`                       | kept         |
| job                     | `toolchain.detect`, `project.open`                       | `ToolchainService.detect(input, ctx)`: `ctx.run`, `askBeforeStopping: false`; `ProjectService.open(input, ctx)`: steps, `ctx.commit()` | `useToolchainDetect`, `useProjectOpen` (Welcome starts both with `startJob`)               | `ToolchainSection` and `WelcomeScreen`: `JobProgress` inline                                  | kept         |
| shared domain           | `packages/contract/src/project.ts` (`project.*`)         | `ProjectService` (`packages/runtime/src/project/`)                                                        | `apps/renderer/src/shared/project/api/`, `projectKeys`                                     | read by Welcome, the status bar and `Root`; jobs owned with `--owner welcome`                 | kept         |
| command with a revision | `about.setNote` (`baseRevision`, `file.changedOnDisk`)   | `setNote()`: Web Crypto digest, compare, write, `domain.changed`                                          | `useAboutSetNote`                                                                          | `NoteSection`: `useWorkingCopy`, `ChangedOnDisk`, `UnsavedChangesGuard`                        | P4 replaces  |
| session                 | `about.ticker` (`sessionKinds`)                          | `startTicker(args, ctx)`                                                                                  | `useAboutTicker` (by hand)                                                                 | `TickerSection`: `SessionControl`, `StreamingList`                                            | P8 replaces  |
| app commands            |                                                          |                                                                                                           |                                                                                            | `shell.closeProject`, `shell.showCommands` in `apps/renderer/src/app/shell/manifest.ts`        | kept         |
| bare route, slots       |                                                          |                                                                                                           |                                                                                            | `welcomeFeature` (`/welcome`, `layout: "bare"`); `statusFeature` and `commandsFeature` (slots) | kept         |

## When a generator refuses

A refusal starts `refused:` and the run wrote nothing (check with `git status`). Read the message: it names the file
and what it could not find. Edit points are found by structure, and anything ambiguous is refused rather than
guessed. Restore the shape it expects, then run the generator again. Only if the shape cannot be restored, make
the change by hand exactly as the generator would have.

| File                                                 | The shape the generator needs                                                                                                                                                                                             |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/renderer/src/app/features.ts`                  | The `export const features: readonly FeatureManifest[] = [ ... ];` array                                                                                                                                                  |
| `packages/contract/src/index.ts`                     | At least one `export * from "./x";` line                                                                                                                                                                                  |
| `packages/contract/src/operations.ts`                | `export const operations = {` holding only `"name": declaration,` lines (no comments, no spreads), ending `} as const satisfies ShapedOperationMap;`                                                                      |
| `packages/contract/src/<feature>.ts`                 | A file that declares the feature's own operations (`name: "<feature>.`); another module of that name is refused                                                                                                           |
| `<Feature>Service.ts` (runtime or desktop)           | Exactly one `register(registry: ...): void {` method, its body indented two tabs, and **`register` the class's last member**. Move any method you added after it above it. A comment directly on `register` stays with it |
| `<Feature>Service.test.ts`                           | Exactly one `describe("<Feature>Service", () => {` block closed by its own `});` at the start of a line. Code after the block (an `afterEach`) is fine                                                                    |
| `packages/runtime/src/features.ts`                   | `FEATURE_SERVICES` holding only `(deps) => new XService(deps),` factories                                                                                                                                                 |
| `apps/desktop/src/main/services/registerServices.ts` | The `registry.register(window);` line (desktop-only services are added after it, `registry.register(new XService(core.deps));`)                                                                                         |
| `apps/renderer/src/shared/bridge/desktopFixtures.ts` | Exactly one `export const desktopFixtureHandlers: FixtureHandlers = {` and its own `};`                                                                                                                                   |
| `features/<name>/manifest.ts` (a job)                | `jobs` as an array of string literals (one line or wrapped by Biome), or an `id: "..."` line to add it after. A constant or a spread is refused                                                                           |
| `packages/ui/src/index.ts`                           | The `export { ... } from "./components/...";` lines                                                                                                                                                                       |

Other refusals:

- "already exists" or "already in the operations map": the thing exists. Use it or choose another name.
- "is a symbolic link": the generator never writes through a link; edit that file by hand.
- "is in the way of the temporary file": a file `.<name>.<pid>.generator-tmp` was left beside the file named. Remove
  it and run again.
- "Biome reports problems ... could not fix": a hand edit in a file the generator touches has a lint error. Fix it
  (`pnpm lint` shows it) and run again; the generator put every file back.
- "putting the files back failed too": the only case that needs hands. The message lists each file; restore them
  with `git checkout -- <path>` (or delete the new ones) before running again.

## Common mistakes

- Hand-writing a feature folder, a contract file or a service instead of running the generator.
- Leaving the generated `{}` schemas and tests as they are.
- A job test that waits on a `FakeClock` nobody moves (it times out), or moves it before the runner sleeps (use
  `runUntil` or `stepOnce`).
- Selecting a screen's jobs from `useJobStore` by hand instead of calling `useJobIdsToShow`.
- A `<header>` in a screen.
- `getByText` on a job's step line (it is there twice), or looking for `StreamingList` rows in a unit test.
- Reading `job.input` (there is none): check the result.
- Extending the generated `Default` story or bare manifest test instead of replacing them.
- Importing another feature, or anything from `about/`.
- Putting a hook for data several features read in one feature's `api/` instead of a shared domain (`--shared`).
- Editing the shell for a feature's place instead of filling a slot, or putting a `CapabilityGate` on a bare
  (no-project) screen.
- Adding a tab without the design gate.
- Forgetting `show` for a feature that owns jobs, or `InterruptedJobs` on its screen.
- Rendering a screen that reads data in a test or story without `MockApp`.
