# Sample task: a catalog entry and one gated control

Start from the phase branch you were given (fast-forward your worktree to it first, if it was made from another
branch).

This task tests the `ak-studio-kernel-capability` skill (with `ak-studio-new-feature` for the generator and
`ak-studio-ui` for the stories). Run it in a scratch branch or worktree, from `ak-studio/`, using only the skills.
It is practice and is never merged: the entry it adds names a framework ak-py does not have.

## The task

Pretend ak-py's next release adds a framework, "Sample framework", and the Studio wants a control that needs it.

1. The entry: add `framework.sample`, titled "Sample framework", to the frameworks in `CAPABILITIES`. It is not in a
   release yet, so give it the stopgap `since` the skill describes (the next patch above `KNOWN_UP_TO`), with a
   comment saying so, and list it in `UNRELEASED`.
2. A catalog test, in `packages/kernel-catalog/src/catalog.test.ts`: `KERNEL_CATALOG.status("framework.sample", ...)`
   answers `needs-upgrade` at `KNOWN_UP_TO` and `available` at the stopgap version.
3. The control: `pnpm new:feature sample-agents`. Its screen (`SampleAgentsScreen`) gets a heading and one
   sentence, and one button, "Add a sample agent" (copy in the feature's strings), wrapped in a `CapabilityGate` at
   control size for `framework.sample`, with the button's words as its `label`. Pressing the button when it is
   available does nothing yet. List `framework.sample` in the manifest's `capabilities`, and keep the manifest test
   passing as the skill says.
4. A screen test (`screens/SampleAgentsScreen.test.tsx`), with the screen under a `CatalogProvider` over the app's
   catalog (`APP_CATALOG` and `CatalogProvider` both come from `shared/capability/capability`: a feature imports
   `shared/`, not `@ak-studio/kernel-catalog`, so the test writes the two versions out):
   - at `KNOWN_UP_TO` (with an upgrade command builder): the control shows its label and the "Needs {since}" tag,
     and pressing it opens the popover naming "Sample framework" and the upgrade command;
   - at the stopgap version: the plain "Add a sample agent" button, with no tag;
   - with the version not known: the "Version unknown" tag.
5. Screen stories (`Screens/Sample agents`), replacing the generated `Default`: `Available`, `NeedsUpgrade` and
   `Unknown`, each under its own `CatalogProvider`, each with a `play` that checks what it shows.

## Done means

All of these, from `ak-studio/`, with no edits beyond what the skills tell you to do (running `pnpm format` is one
of them):

- `pnpm lint` passes (check-stories finds the screen's stories; the boundary rules: the feature imports only
  `shared/` and `@ak-studio/ui`, nothing from another feature).
- `pnpm typecheck` passes.
- `pnpm test` passes: the kernel catalog's tests (the drift test still reports nothing; `UNRELEASED` matches the
  entries above `KNOWN_UP_TO`), the new catalog and screen tests, and `apps/renderer/src/app/registry.test.ts`
  (the manifest's capability is in the catalog).
- `pnpm test:storybook` passes: the three stories, dark and light, with axe (adding `--reporter=verbose`
  lists each by name).
- No version check written by hand: the screen uses `CapabilityGate` only, and nothing is hidden.
- `git status` shows only `entries.ts`, `catalog.test.ts`, the generated feature files and the edits the steps name.

Out of scope: visual baselines and end-to-end tests.
