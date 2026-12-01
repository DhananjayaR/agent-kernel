# P4 · Create and configure a project

Scope document: [P4 section of P4-P12.md](../P4-P12.md#p4--create-and-configure-a-project) (read its header and
"Order" section too: P4 is built after P6 and P7). Process: [team-process.md](../team-process.md). Template for
each file: [P-template.md](../P-template.md).

**Outcome.** From an empty folder, a person picks an OAK version, a framework, a model provider and a template,
and gets a project that opens on the canvas. They edit any `config.yaml` section as a form, make light edits in
the Code tab, add secret names and keys, and use Settings for the toolchain, secrets, cloud profiles and
general preferences. Before the first write the renderer learns the project's read-only state, so the banner and
every write control agree with the main process.

**Design gate.** Sub-plan [P4.00](P4.00-design-gate.md). Every screen sub-plan depends on it, directly or through
another screen sub-plan; services and contract sub-plans do not.

```mermaid
flowchart LR
  P400["P4.00 design gate"]
  P401["P4.01 read-only state"]
  P402["P4.02 preferences"]
  P403["P4.03 YAML editor"] --> P404["P4.04 config write"]
  P404 --> P405["P4.05 Config edit"]
  P400 --> P405
  P401 --> P405
  P400 --> P406["P4.06 Code edit"]
  P401 --> P406
  P407["P4.07 secret service"]
  P408["P4.08 template engine"] --> P409["P4.09 other frameworks"]
  P408 --> P410["P4.10 starters"]
  P408 --> P411["P4.11 scaffold queries"]
  P401 --> P412["P4.12 scaffold.create"]
  P411 --> P412
  P400 --> P413["P4.13 wizard: Folder"]
  P411 --> P413
  P409 --> P414["P4.14 wizard: Framework, Template"]
  P410 --> P414
  P413 --> P414
  P407 --> P415["P4.15 wizard: Provider"]
  P414 --> P415
  P412 --> P416["P4.16 Creating screen"]
  P415 --> P416
  P416 --> P417["P4.17 entry points"]
  P400 --> P418["P4.18 Settings, Toolchain"]
  P402 --> P419["P4.19 tool paths"]
  P418 --> P419
  P401 --> P420["P4.20 Settings, Secrets"]
  P407 --> P420
  P418 --> P420
  P402 --> P421["P4.21 Settings, Cloud"]
  P418 --> P421
  P419 --> P421
  P402 --> P422["P4.22 Settings, General"]
  P418 --> P422
  P405 --> P423["P4.23 phase close"]
  P406 --> P423
  P417 --> P423
  P419 --> P423
  P420 --> P423
  P421 --> P423
  P422 --> P423
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| [P4.00](P4.00-design-gate.md) | Design gate: wizard, Config edit, Code edit, Settings | P3.00, P6.00, P6.11, P6.17 | S | Not started |
| [P4.01](P4.01-read-only-state.md) | The renderer learns the read-only state | none | S | Not started |
| [P4.02](P4.02-preferences.md) | Preferences that survive version changes, default location, usage data | none | S | Not started |
| [P4.03](P4.03-yaml-editor.md) | A YAML editor that keeps comments and key order | none | M | Not started |
| [P4.04](P4.04-config-write.md) | `config.writeSection`: validate with the installed OAK, then save | P3.02, P3.04, P3.08, P4.03 | M | Not started |
| [P4.05](P4.05-config-edit.md) | Config tab in edit mode | P3.02, P3.08, P3.15, P3.16, P3.17, P4.00, P4.01, P4.04 | M | Not started |
| [P4.06](P4.06-code-edit.md) | Code tab light edits | P3.09, P3.14, P4.00, P4.01 | M | Not started |
| [P4.07](P4.07-secret-service.md) | Secret service: `secret.list`, `secret.set`, `secret.remove` | none | M | Not started |
| [P4.08](P4.08-template-engine.md) | Template engine, the Blank template for OpenAI, the reference-project test and the scaffold skill | none | L | Not started |
| [P4.09](P4.09-blank-frameworks.md) | The Blank template for the other seven frameworks | P4.08 | M | Not started |
| [P4.10](P4.10-starter-templates.md) | Starter templates: Support triage, Research crew, Slack assistant | P4.08 | M | Not started |
| [P4.11](P4.11-scaffold-queries.md) | Scaffold queries: `scaffold.options`, `scaffold.checkFolder` | P4.08 | S | Not started |
| [P4.12](P4.12-scaffold-create.md) | `scaffold.create`: write files, create the environment, install skills, `git init` | P6.10, P4.01, P4.11 | L | Not started |
| [P4.13](P4.13-wizard-folder-step.md) | Wizard shell and Folder step | P4.00, P4.11 | M | Not started |
| [P4.14](P4.14-wizard-framework-template.md) | Wizard Framework step and Starting point step | P4.09, P4.10, P4.13 | M | Not started |
| [P4.15](P4.15-wizard-provider.md) | Wizard Provider step | P4.07, P4.14 | M | Not started |
| [P4.16](P4.16-wizard-creating.md) | The Creating screen, retry and the first open | P3.09, P6.11, P4.12, P4.15 | M | Not started |
| [P4.17](P4.17-welcome-entry-points.md) | Welcome, the project switcher and "Create a project here" start the wizard | P6.03, P6.11, P4.16 | M | Not started |
| [P4.18](P4.18-settings-toolchain.md) | Settings sections registry and the Toolchain section | P6.17, P4.00 | M | Not started |
| [P4.19](P4.19-settings-tool-paths.md) | Point at a tool that was not found | P6.03, P4.02, P4.18 | M | Not started |
| [P4.20](P4.20-settings-secrets.md) | Settings, Secrets | P6.17, P4.01, P4.07, P4.18 | M | Not started |
| [P4.21](P4.21-settings-cloud.md) | Settings, Cloud: profiles and sign-in commands | P6.17, P4.02, P4.18, P4.19 | L | Not started |
| [P4.22](P4.22-settings-general.md) | Settings, General: location, theme, usage data | P6.17, P4.02, P4.18 | M | Not started |
| [P4.23](P4.23-phase-close.md) | Phase close: the empty-folder-to-canvas end-to-end test and Results | P4.05, P4.06, P4.17, P4.19, P4.20, P4.21, P4.22 | M | Not started |

24 sub-plans. The services and queries without a screen (P4.01 to P4.04, P4.07 to P4.12) can run beside each
other and beside the design gate; the screens wait for the gate and for the services they call. The wizard
(P4.13 to P4.17) is not reachable from Welcome until P4.17, so its steps land one by one. The Settings sections
(P4.19 to P4.22) can run side by side once P4.18 is merged, except that Cloud follows tool paths.

## Carried in

| Item (source) | Taken by |
|---|---|
| The renderer learns the project's read-only state before P4's first write: `readOnly` on `kernel.version`, the banner and every write affordance driven by it (P2 final review, M1) | P4.01 (the contract, the service, the hook and the banner); P4.05, P4.06 and P4.20 use the hook |
| A command that changes a project (such as `uv add`) must check the scope's read-only flag (P2, "Carried to later phases") | P4.01 adds `ProjectScope.assertWritable()`; P4.12 calls it before it runs anything in a folder that is an open project |
| Preferences that survive version changes: `AppService` keeps only `theme` and `layout`, so an older build's write drops a newer build's keys (scope document) | P4.02; P4.19 and P4.21 add their keys by the same rule |
| "Toolchain settings" link and a field to point at a tool that was not found automatically (P2 carried; brief 09) | P4.18 (the link and the section), P4.19 (the path field) |
| The three-button modal footer wraps at 480 px (P2 carried) | P4.17 (`NotAProjectModal`) |
| "Create a project here" in the not-an-OAK-project modal, and the not-yet caption on Welcome (P2 scope) | P4.17 |
| Pick and test the round-trip YAML library in the phase's first task (scope, "Key risk") | P4.03 |
| Decide whether templates are Studio-owned or reuse what `ak-init` describes; the `ak-studio-scaffold-template` skill (scope) | P4.08 |
| `az` and `gcloud` are `.cmd` shims on Windows and cannot be launched without a shell (P2 carried to P10) | P4.21 shows "Cannot check from the app on Windows yet" and does not launch them; the shell exception is P10.02's |
| "No view-level unsaved work yet, so Close project asks about jobs only" (P3.20 carries it to P4) | P4.05 and P4.06: the Config and Code editors put their unsaved work in `app.setUnsaved`, which closing the project and quitting ask about |

## Open decisions of the scope, and where each is visible

Each sub-plan below says "Owner decision needed: ..., default: ..." in its Goal and builds with the default.

| Question | Default | Sub-plan |
|---|---|---|
| How many wizard steps | Four, as brief 03; the OAK version select sits on the Folder step | P4.00, P4.13 |
| What the wizard shows while the environment is created | The five rows of brief 03, the running one open on its streaming output | P4.00, P4.16 |
| How the version choice explains what a newer version adds | One line under the select, from the catalog's `note` | P4.00, P4.13 |
| How a form shows an invalid value before save | Under the field on blur, Save disabled until valid, then the kernel's issues under their fields | P4.00, P4.05 |
| Local model providers (Ollama, LM Studio, LiteLLM) in the provider list | Not in the list (six providers, as brief 03) | P4.15 |
| Framework logos on the cards | None; the name is the mark | P4.14 |
| `AGENTS.md` in new projects | Not written | P4.08 |
| Templates Studio-owned or moved into `ak-py` | Studio-owned, with reference projects | P4.08 |
| Which frameworks each starter template supports | Support triage: OpenAI; Research crew: CrewAI; Slack assistant: OpenAI, LangGraph, Google ADK | P4.10 |
| Forward-compatible preferences | Keep unknown keys | P4.02 |
| `readOnly` on `kernel.version` or `project.status` | `kernel.version` | P4.01 |
| Where the OAK version list comes from | `RELEASED_VERSIONS` in `kernel-catalog` | P4.11 |
| What "Describe it with AI" does with no project open | Creates the Blank project, opens it, then opens the drawer with the text | P4.00, P4.17 |
| How Settings is reached | P6's default (P6.00 row (e), built by P6.17): the page at `/settings/$section`; P4 adds the bare variant, and the modal goes in P4.22 | P4.00, P4.18, P4.22 |
| What usage data sends | Nothing in Phase 1: the toggle stores the choice | P4.22 |

## Interfaces from earlier phases

The code of the earlier phases does not exist yet, so these names are the promises of their sub-plans. Each
sub-plan's step 0 checks them against the merged code and fixes the file first if one moved.

| From | Names | Used by |
|---|---|---|
| P3.08, P3.15, P3.17 | `config.get` (`ConfigReading`, `report.fields`, `revision`), `useConfigGet`, `ConfigScreen`, `SectionList`, `useConfigStore`, `SchemaForm`'s `readOnly` prop, `sectionSchema` | P4.04, P4.05 |
| P3.04 | The helper's `config_report(project)` (loads `AKConfig`), `SECRET_FIELDS` | P4.04, P4.07 |
| P3.09, P3.14 | `files.read` (`FileContent`), `files.reveal`, `useFilesReveal`, `CodeViewer`, `useCodeStore` | P4.06, P4.16 |
| P6.03 | `useAgentStatus()` (Claude Code's state) | P4.17 |
| P6.10 | `OAK_SKILLS`, `skills.install` (the command line the wizard's skills step runs itself) | P4.12 |
| P6.11 | The app command `build-with-ai.open` (args `{ prompt?: string }`) | P4.16, P4.17 |
| P6.17 | The `settings` feature: `/settings/$section`, `settings.open`, `SettingsScreen`, `SettingsNav`, `CodingAgentsSection` | P4.18, P4.20, P4.21, P4.22 |

## Phase close

The last sub-plan, [P4.23](P4.23-phase-close.md), writes the `## Results` section at the end of this README
([P4-P12.md](../P4-P12.md#p4--create-and-configure-a-project) stays the scope and is not edited), with the counts, the decisions taken in each sub-plan, and what is carried to P5 and later. A short phase
review then checks the Results against the phase document.
