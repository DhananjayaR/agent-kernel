---
name: ak-studio-kernel-capability
description: >
  The kernel capability catalog of Open Agent Kernel Studio (OAK Studio, `ak-studio/packages/kernel-catalog`) and
  gating on it: what belongs in the catalog (only what cannot be read from the installed package), how to add,
  change or retire an entry (`since`, `until`, `replacedBy`, `docs`, `note`, sources from CHANGELOG.md or a release
  tag only, the UNRELEASED list and its guard, KNOWN_UP_TO and FLOOR), the drift test against the in-tree ak-py and
  ak-deployment, and how to gate an operation (`capability` with `projectId`, the registry's checker), an app
  command and a view (`CapabilityGate` at tab, section or control size, `useCapability`), the unknown version
  state and read-only below the floor. Use this skill when ak-py gains, changes or drops a framework, an `AKConfig`
  section or a deploy target, when the drift test fails, and before building anything in the Studio that needs a
  newer OAK than some projects have.
license: Apache-2.0
metadata:
  author: yaalalabs
  category: developer
---

# The kernel capability catalog

The catalog answers one question for the whole app: **does this project's OAK version support capability F?** A
project on an older OAK still opens; what its version lacks is shown as unavailable, with the version that adds it
and the upgrade command, never as a control that fails.

Paths are relative to `ak-studio/` unless they start with `docs/`, `ak-py/` or `ak-deployment/`. Commands run from
`ak-studio/`. Related skills: `ak-studio-architecture` (the registry, KernelService and the scopes behind the
gates), `ak-studio-ui` (the version gate pattern) and `ak-studio-testing` (the fixtures that stage each version).

## What belongs in the catalog

**Only what cannot be read from the installed package.** The catalog is for the questions a project's installed
`agentkernel` cannot answer about itself, or cannot answer before it is installed: which frameworks, config
sections and deploy targets exist in which version. Config fields, their defaults and descriptions come from the
installed version's own schema (P3), so they are right for that version with no catalog entry. Do not add an entry
for a field, a default or anything else the package can tell the Studio directly.

Three groups are in it today, each checked against the tree by the drift test:

| Id                      | One per                                                                 | Read from                                 |
| ----------------------- | ----------------------------------------------------------------------- | ----------------------------------------- |
| `framework.<name>`      | folder under `ak-py/src/agentkernel/framework/`                         | the folder list                           |
| `config.<field>`        | top-level field of `class AKConfig` (not `library_version`)             | `ak-py/src/agentkernel/core/config.py`    |
| `deploy.<cloud>.<mode>` | `serverless` or `containerized` folder under `ak-deployment/ak-<cloud>/` | the folder lists                          |
| `deploy.k8s`            | `ak-deployment/ak-k8s/`                                                 | the folder                                |

Later phases may add other ids (P3's canvas node kinds, P10's deploy options) by the same rule; a new group that
can drift from the tree gets its own line in `checkDrift`.

## The package

`packages/kernel-catalog` is pure data and functions: it imports nothing outside itself.

| File                | What it holds                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/index.ts`      | The shapes: `Capability`, `CapabilityStatus` (`available`, `needs-upgrade`, `removed`), `CapabilityCatalog` (`has`, `get`, `status`), and the package's exports                      |
| `src/entries.ts`    | `CAPABILITIES` (every entry), `FLOOR` (`"0.10.0"`), `KNOWN_UP_TO` (the in-tree ak-py version), `UNRELEASED`, `RELEASE_NOTES_URL`                                                       |
| `src/catalog.ts`    | `createCatalog(entries)`, `KERNEL_CATALOG` (over `CAPABILITIES`), `supportOf(version)` (`supported`, `belowFloor`, `newer`) and `effectiveVersion(version)` (a newer one as `KNOWN_UP_TO`) |
| `src/version.ts`    | `parseVersion`, `compareVersions` (a pre-release sorts before its release; local and post parts are ignored) and `lowerBound` (`">=0.10.2,<0.11"` gives `"0.10.2"`)                    |
| `src/upgradeCommand.ts` | `upgradeCommand(dependency, since)`: `uv add "agentkernel[<extras>]>=<since>"`, from the project's own dependency line; shown to copy, never run                                   |
| `src/drift.ts`      | `checkDrift` and `akConfigFields`: the drift test's logic, with file access injected (not exported from the index)                                                                   |

An entry:

```ts
{
	id: "deploy.azure.serverless",
	title: "Azure Functions (serverless)",
	since: OLDEST_LISTED,
	until: "0.10.2", // CHANGELOG 0.10.2 "Breaking changes": Remove Azure Functions support (#984).
	replacedBy: "deploy.azure.containerized",
	note: "Azure Functions is retired: deploy to Azure Container Apps instead.",
	docs: `${DOCS}/deployment/azure-containerized`,
},
```

| Field        | Rule                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | Unique (`createCatalog` throws on a duplicate); the group's form above                                                                                     |
| `title`      | What the version gate calls it ("Azure Functions (serverless) needs OAK 0.12.0 or later"); the product's own name, sentence case around it                 |
| `since`      | The first version that has it. **From `CHANGELOG.md` or a release tag, never a guess**, with a comment naming the source                                   |
| `until`      | The first version that no longer has it (the "Breaking changes" entry that removes it). Absent while it exists                                            |
| `replacedBy` | The id to point the person to instead; must be an entry the catalog has (a test)                                                                          |
| `docs`       | A link to the versioned docs page; the gate shows "Open the docs" only when there is one (opened through `app.openExternal`, whose host list must allow it) |
| `note`       | One line shown in the UI for a breaking change                                                                                                             |

`CHANGELOG.md` starts at 0.9.0. A capability older than that gets `since: OLDEST_LISTED` (`"0.9.0"`), and the
group's comment names the first release tag that has it (`git tag --contains` on the commit that added the folder or
field). Such a project is below the floor anyway.

## Adding an entry

When ak-py gains a framework folder, an `AKConfig` field or a deploy folder, the drift test fails with
`missing capability <id>` until the catalog has it. In the same PR as the ak-py change:

1. Add the entry to its group in `CAPABILITIES` (`packages/kernel-catalog/src/entries.ts`), with its `title` and
   `since`, and a comment saying where `since` came from. The frameworks are alphabetical by id, so a framework goes
   in its place among them; a config section or deploy target goes beside related ones. A stopgap entry has its
   `UNRELEASED:` comment on the lines above it, as `config.authorization` has.
2. **If the change is not in a release yet** (ak-py has it, `CHANGELOG.md` and the tags do not; there is only a
   `changelog.d/` fragment): its release is not known, so `since` is the next patch above `KNOWN_UP_TO` as a stopgap,
   the entry's comment says so, and its id joins `UNRELEASED`. `catalog.test.ts` keeps `UNRELEASED` equal to the
   entries whose `since` is above `KNOWN_UP_TO`, so an entry above it that is not listed (or listed and not above)
   fails. `config.authorization` is the worked example. A stopgap entry changes `entries.ts` only (the entry in
   `CAPABILITIES` and its id in `UNRELEASED`): `catalog.test.ts` computes the entries above `KNOWN_UP_TO`, and the
   drift test's self-test for unreleased ids brings its own entries and list, so neither needs an edit (add a test
   of your own if the task asks for one). A second stopgap at the same `since` is fine.
3. Run the catalog's tests: `pnpm --filter @ak-studio/kernel-catalog test` (also part of `pnpm test`). Run
   `pnpm test` in the background and wait for its exit line, as "Running under load" in `ak-studio-testing` says;
   under load, a failure only in `test:generators` is rerun alone (`pnpm test:generators`) before anything is
   concluded.

When the release lands and ak-py's version reaches the stopgap, the drift test reports
`<id> was marked unreleased; its release has been reached`: correct `since` from `CHANGELOG.md`, cite it, and remove
the id from `UNRELEASED`.

## Changing an entry

- A `since` found to be wrong: correct it from `CHANGELOG.md` or a tag, and change the comment to the source.
- A `docs` link or a `note`: edit it; a docs host the app has not opened before also needs the desktop's link
  allow-list (`apps/desktop/src/main/security.ts`, pinned by `security.test.ts`).
- An id never changes once a phase has shipped it: manifests, operations and commands name it. Rename by retiring
  the old one with `replacedBy` the new one.

## Retiring an entry

When ak-py or ak-deployment removes something, the entry stays: projects on older versions still have it, and their
gates and notices need its words. Set `until` to the first version without it, from the "Breaking changes" entry in
`CHANGELOG.md`; `replacedBy` to what replaces it, if anything; a `note` saying what to do; and `docs` to the page for
the replacement. `status` then answers `removed` for any version at or above `until`, and the gate says "{title} was
removed in OAK {until}" with "Use {replacement} instead". `deploy.azure.serverless` is the worked example
(`docs/specs/957-retire-azure-functions/design.md`). The drift test no longer requires an id whose folder is gone, so
nothing forces the deletion of a retired entry; do not delete it.

## KNOWN_UP_TO and FLOOR

- `KNOWN_UP_TO` is the newest OAK the catalog was written for: the version in `ak-py/pyproject.toml`. The drift
  test fails when they differ (`KNOWN_UP_TO is 0.10.2 but ak-py/pyproject.toml says ...`). A release bump updates it in
  the same PR, after checking `CHANGELOG.md` for entries to add or retire and `UNRELEASED` for entries the release
  now confirms. A project newer than `KNOWN_UP_TO` gates as `KNOWN_UP_TO` and shows "Studio update available".
- `FLOOR` is the oldest OAK the Studio supports fully (0.10, decided 26 November 2026 and recorded in the README
  decision log). Below it a project opens read-only (below). It changes only by an owner's decision, recorded the
  same way.

## The drift test

`packages/kernel-catalog/src/drift.test.ts` runs `checkDrift` over the real repository: every framework folder,
`AKConfig` field and deploy folder has an entry, `KNOWN_UP_TO` equals ak-py's version, and no `UNRELEASED` entry's
release has been reached. Its self-tests remove one entry of each group and expect each to be reported, expect a
source that cannot be read to fail rather than pass, and prove the unreleased report on test entries and a test
list passed to `checkDrift` (`unreleased`, `knownUpTo`), never on the real `UNRELEASED`, so a new stopgap entry
leaves `drift.test.ts` alone. `AKConfig`'s fields are read by a pattern over the class body
(`akConfigFields`: 4-space-indented `name: type` lines, private members and `library_version` skipped); a field
written another way is not seen, so check the test's pinned list if you change `config.py`'s layout.

It is what keeps the catalog honest: a PR that adds a framework, an `AKConfig` section or a deploy target fails until
the catalog has the entry. `ak-dev-review-pr` says so for reviewers.

## Gating an operation

```ts
export const <featureCamel><Name> = job({
	name: "<feature>.<name>",
	input: z.strictObject({ projectId: ProjectId }),
	// result, title, cancellable, survivesQuit, errors as for any job
	capability: "deploy.azure.containerized",
});
```

- Name the catalog id in the operation's `capability`. Its input must have `projectId`: the capability is checked
  against that project's version, and `ServiceRegistry.start()` refuses a gated operation without one (and a gated
  contract with no checker).
- The registry checks before the handler runs. It answers `kernel.capabilityUnavailable` when the version lacks it
  (needs an upgrade, or removed) and `kernel.versionUnknown` (with the version state's reason) when the project's
  version is not known. Neither is listed in `errors`: the registry adds them for any gated operation.
- The checker is `CatalogCapabilityChecker` (`packages/runtime/src/capabilities.ts`), which `createCore` builds
  over `KERNEL_CATALOG`; KernelService writes each open project's `KernelVersionState` into it. Nothing in a
  service checks a version itself.
- `packages/runtime/src/capabilities.test.ts` fails for an operation naming an id the catalog lacks.

**Testing a gated operation.** The generated `serve()` builds its `ServiceRegistry` with no checker, so
`registry.start()` throws once an operation names a capability. Give the registry the same checker the service
gets, set the project's version, and return the checker from `serve()`:

```ts
const capabilities = new CatalogCapabilityChecker({ catalog: KERNEL_CATALOG });
// ... the service's deps: capabilities,
const registry = new ServiceRegistry({ contract: served, masker, log, capabilities });
// in the test, after opening the project's scope:
capabilities.set("support-triage", {
	state: "resolved",
	version: "0.10.2",
	source: "lock",
	installed: true,
	support: "supported",
	gateVersion: "0.10.2",
});
```

Then a version below `since` is refused with `kernel.capabilityUnavailable`, `{ state: "resolving" }` with
`kernel.versionUnknown`, and the registry's own refusals are tested in `packages/runtime/src/registry.test.ts`
("ServiceRegistry capability refusal"). On the mock, the open project's version comes from its fixture through the
real KernelService (`support-triage` 0.10.2, `older-minor` 0.9.3, `no-environment` a constraint only): pick the
fixture rather than setting the checker by hand, which the next resolve overwrites.

## Gating an app command

`defineCommand({ ..., capability: "<id>" })`. The command palette lists a gated command with the gate's reason
("Needs OAK 0.12.0", "OAK version unknown"), and `runCommand` refuses it with `CommandUnavailableError`
(`apps/renderer/src/shared/commands/runCommand.ts`), whose message is that reason. With no project open nothing is
gated; a command that makes no sense without a project hides itself with `when`.

## Gating a view

Wrap the tab, form section or control in `CapabilityGate` (`apps/renderer/src/shared/patterns/CapabilityGate.tsx`).
No feature writes its own version check, and nothing is hidden.

```tsx
<CapabilityGate id="deploy.azure.containerized" size="tab">
	{/* the tab's content */}
</CapabilityGate>

<CapabilityGate id="config.registry" size="section">
	{({ readOnly }) => (/* the section's fields, read-only when readOnly */)}
</CapabilityGate>

<CapabilityGate id="framework.maf" size="control" label={<featureCamel>Strings.<label>}>
	<Button onPress={/* what the control does */}>{<featureCamel>Strings.<label>}</Button>
</CapabilityGate>
```

| Size      | Available               | Otherwise                                                                                                                                         |
| --------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tab`     | the children            | The tab stays in the tab list; its content is the notice: "{title} needs OAK {since} or later", the project's version, the upgrade command to copy, "Open the docs" |
| `section` | `children({ readOnly: false })` | A banner over the section's fields, which it renders with `readOnly: true` (read-only, not disabled or dimmed); `CapabilityTag` tags the section in its list |
| `control` | the children            | The control keeps its place, showing `label` and a tag; pressing it opens a popover with the same words, the command and the docs link. It does nothing else: it does not run, drag or toggle |

The words each status shows (`versionNotice` in `packages/ui/src/strings.ts`; the tag is `VersionTag` in
`packages/ui/src/components/version-notice.tsx`, the heading also names the tab notice and the control's popover):

| Status          | Tag (a control, a section in its list) | Heading (tab notice, section banner, popover dialog's name)                  |
| --------------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| `needs-upgrade` | "Needs {since}" ("Needs 0.12.0")       | "{title} needs OAK {since} or later"                                         |
| `removed`       | "Removed in {until}"; "Removed" when the entry has no `until` | "{title} was removed in OAK {until}"; "{title} was removed from OAK" |
| `unknown`       | "Version unknown"                      | "OAK version unknown"                                                         |

- Logic that needs the answer (not the notice) reads `useCapability(id)` (`available`, `needs-upgrade`, `removed` or
  `unknown`); `useCapabilityNotice(id)` adds the entry, the version and the command.
- List every id the feature uses in its manifest's `capabilities`; `apps/renderer/src/app/registry.test.ts` checks
  each (and each command's) is in `APP_CATALOG`.
- A gate needs a `CatalogProvider` above it, or `useCapability` throws in development and tests. The app's `Root`
  mounts one above the shell from `useKernelCatalog(projectId)`. A bare (no-project) screen has none: keep gates off
  Welcome. A story or a test of a gated view mounts its own, as `CapabilityGate.stories.tsx` does:
  `<CatalogProvider catalog={APP_CATALOG} version="0.10.2" versionKnown upgradeCommand={...} openDocs={() => {}}>`
  around the view (`versionKnown={false}` for the unknown state). `catalog`, `version`, `versionKnown`,
  `upgradeCommand` and `openDocs` are the props to give, as `CapabilityGate.stories.tsx` gives them
  (`upgradeCommand` a function of `since` answering the command to copy); the rest (`gateVersion`, `unknownReason`,
  `versionIsConstraint`) only for the state they stage. `MockApp` mounts none, and neither does a feature's generated
  manifest test, which renders the screen bare: once the screen holds a gate, render it under a provider there
  too. A gated screen that reads no data has stories under the provider alone, without `MockApp` (one that reads
  data puts the provider inside `MockApp`).
- **Testing a control gate**: `apps/renderer/src/shared/patterns/CapabilityGate.test.tsx` is the recipe. The
  control's text holds the label and the tag (`expect(control.textContent).toContain("Needs 0.12.0")`); pressing it
  opens a popover that is a dialog named "{title} needs OAK {since} or later":
  `await screen.findByRole("dialog", { name: "Azure Functions deploy needs OAK 0.12.0 or later" })`, whose text
  holds the upgrade command. With the version unknown the dialog is named "OAK version unknown" and the tag says
  "Version unknown" (`expect(control.textContent).toContain("Version unknown")`). In a renderer story's `play`
  (typed by `StoryPlay`: no query-by helpers, and `findByRole` takes the whole name as a plain string, never a
  RegExp), find a gated control by its label and go up to the button, since its accessible name is the label and
  the tag together ("Add a sample agent Needs 0.10.3"): `(await canvas.findByText(label)).closest("button") as HTMLElement`
  (`closest` may answer null; the cast is the form `Welcome.stories.tsx` uses). An
  absence such as "no tag" is a DOM check after the control is found; see "Checking in a play" in
  `ak-studio-new-feature`.
- **The control inside the gate** is a `Button` from `@ak-studio/ui` with `onPress` (React Aria's press, not
  `onClick`), as every Studio button is.
- **Versions written out in tests and stories** ("Needs 0.10.3", a provider's `version="0.10.2"`) follow the
  entry: when an entry's `since` is corrected from `CHANGELOG.md`, or a stopgap's release is known, search the
  feature's tests and stories for the old version and change them with it.
- An id the catalog lacks throws in development and tests (a typo is found at once) and answers `available` in a
  production build, logged once, so a slip never hides a working control.

## The unknown state

Unknown is not "no project". With no project open nothing is gated (there is no version to compare). With a project
open whose version is still being read, cannot be read, or is known only as a constraint with no lower bound, every
gated operation is refused with `kernel.versionUnknown` and every gate shows "OAK version unknown" (a control's
tag, and a section's in its list, say "Version unknown"; its popover is the full notice) and what to do:
the version state's `reason` when it has one (add a lower bound, fix `pyproject.toml`), "wait while it reads" only
while it is being read. Each size has its unknown story in `version-notice.stories.tsx` (`TabUnknown`,
`SectionUnknown`, `ControlUnknown`).

Two versions travel together and are never collapsed: `version` is what notices show (a constraint-only project's
constraint, `>=0.10`) and `gateVersion` what gates compare (the constraint's lower bound; `KNOWN_UP_TO` for a newer
project).

## Read-only below the floor

A project below `FLOOR` opens read-only: KernelService sets its scope's `readOnly`, every write through
`scopes.require(projectId).fs` fails with `project.readOnly`, and the status feature shows the warning banner under
the top bar with the upgrade command. Read-only means the Studio writes nothing to the project (no config edits,
canvas additions, templates, coding-agent changes or Terraform files); viewing, running locally and tests still work.
An operation that changes the project another way (P4's `uv add`, a command) checks `scope.readOnly` itself. The
`older-minor` fixture (OAK 0.9.3) stages it.

## Common mistakes

- Adding an entry for something the installed package can say itself (a config field, a default).
- A `since` or `until` without a `CHANGELOG.md` or tag source, or a guessed release for unreleased work instead of
  a stopgap listed in `UNRELEASED`.
- Deleting a retired entry instead of setting `until`, or a `replacedBy` naming an id the catalog lacks.
- Bumping ak-py's version without `KNOWN_UP_TO` (the drift test fails), or `KNOWN_UP_TO` without reading the
  changelog for entries to add, retire or confirm.
- A gated operation with no `projectId`, or a test registry with no checker.
- Checking a version in a feature (`if (version < ...)`) instead of `CapabilityGate` or `useCapability`; hiding a
  control the version lacks; a disabled control with no reason.
- A gate on Welcome, or in a story or test with no `CatalogProvider` above it.
- Editing `drift.test.ts` for a new stopgap entry: only `entries.ts` changes.
- Treating `unknown` as available.
