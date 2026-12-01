# P3 · See the project: read-only Canvas, Code and Config

Scope: [P3-read-only-builder.md](../P3-read-only-builder.md). Process: [team-process.md](../team-process.md).

A person opens any existing Open Agent Kernel project, including the examples in `examples/`, and sees its agents,
tools, handoffs, channels and stores as a graph on the Canvas tab, reads every file in the Code tab, and reads
every `config.yaml` section as a read-only form in the Config tab. A Python helper shipped with the Studio, run
with the project's own interpreter through `CommandRunner`, reads the project (by import, with a static fallback)
and prints one versioned JSON report. The views follow the files on disk, keep the last good graph when the
project cannot be read, and the Problems panel names the file and line at fault. Nothing in the project is
edited, except the canvas positions in `.akstudio/canvas.json`.

**Design gate:** sub-plan P3.00. Every screen sub-plan (P3.11, P3.12, P3.13, P3.14, P3.15, P3.17, P3.18)
depends on it; contract, helper and service sub-plans do not.

```mermaid
graph LR
  P300[P3.00 Design gate]
  P301[P3.01 Kernel commands design]
  P302[P3.02 Introspection types]
  P303[P3.03 Helper runs from the app]
  P304[P3.04 Helper: versions and config]
  P305[P3.05 Helper: graph by import]
  P306[P3.06 Helper: static reading]
  P307[P3.07 Graph service]
  P308[P3.08 Config and problems services]
  P309[P3.09 Files service]
  P310[P3.10 Canvas layout file]
  P311[P3.11 Builder shell]
  P312[P3.12 Canvas view]
  P313[P3.13 Canvas selection and inspector]
  P314[P3.14 Code tab]
  P315[P3.15 SchemaForm read-only]
  P316[P3.16 SchemaForm carried items]
  P317[P3.17 Config tab]
  P318[P3.18 Problems panel]
  P319[P3.19 Helper on released versions]
  P320[P3.20 End to end and Results]
  P302 --> P304 --> P306 --> P305
  P303 --> P304
  P304 --> P305
  P303 --> P310
  P302 --> P315
  P300 --> P313
  P302 --> P307
  P303 --> P307
  P307 --> P308
  P300 --> P311
  P300 --> P312
  P307 --> P312
  P311 --> P312
  P312 --> P313
  P310 --> P313
  P314 --> P313
  P300 --> P314
  P309 --> P314
  P311 --> P314
  P300 --> P315
  P300 --> P317
  P308 --> P317
  P311 --> P317
  P315 --> P317
  P300 --> P318
  P308 --> P318
  P311 --> P318
  P314 --> P318
  P305 --> P319
  P306 --> P319
  P313 --> P320
  P316 --> P320
  P317 --> P320
  P318 --> P320
  P319 --> P320
  P301 --> P320
  P304 --> P306
  P321[P3.21 first CI run]
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| [P3.21](P3.21-first-ci-run.md) | The first green CI run on Linux (**do it first**: every pull request needs CI) | none | S | Not started |
| [P3.00](P3.00-design-gate.md) | Design gate: Builder layout, Canvas and inspector, Code, Config, cannot-read states | none | M | Not started |
| [P3.01](P3.01-kernel-commands-design.md) | Design of the kernel-side commands in `ak-py` (`ak inspect`, `ak config schema`, secret marks, `ak config resolve`) | none | S | Not started |
| [P3.02](P3.02-introspection-types.md) | The helper's report and the project graph as contract types | none | S | Not started |
| [P3.03](P3.03-helper-runs-from-app.md) | Run a shipped Python helper: the helpers folder, larger answers from `CommandRunner`, the file-change seam | none | S | Not started |
| [P3.04](P3.04-helper-versions-and-config.md) | Helper, part 1: entry point, versions, config schema, resolved config, secret list, Python tests in CI | P3.02, P3.03 | L | Not started |
| [P3.05](P3.05-helper-graph-by-import.md) | Helper, part 3: the graph by import, one fixture project per framework | P3.04, P3.06 | L | Not started |
| [P3.06](P3.06-helper-static-fallback.md) | Helper, part 2: the static reading, config-backed nodes, source lines | P3.04 | L | Not started |
| [P3.07](P3.07-graph-service.md) | `GraphService`: `graph.read` and `graph.get`, re-read on change, last good graph | P3.02, P3.03 | L | Not started |
| [P3.08](P3.08-config-and-problems-services.md) | `ConfigService` (`config.get`) and `ProblemsService` (`problems.list`) | P3.07 | M | Not started |
| [P3.09](P3.09-files-service.md) | `files.list`, `files.read` (`.env` names only), `files.openInEditor`, `files.reveal` | none | M | Not started |
| [P3.10](P3.10-canvas-layout-file.md) | `.akstudio/canvas.json`: `canvas.layout` and `canvas.saveLayout` | P3.03 | S | Not started |
| [P3.11](P3.11-builder-shell.md) | Builder shell: tab state kept across switches, the Problems slots | P3.00 | M | Not started |
| [P3.12](P3.12-canvas-view.md) | Canvas tab: the graph drawn, auto-layout, zoom, fit, mini-map, its states | P3.00, P3.07, P3.11 | L | Not started |
| [P3.13](P3.13-canvas-selection-and-inspector.md) | Canvas: selection, read-only inspector, drag to save positions, keyboard model | P3.00, P3.10, P3.12, P3.14 | L | Not started |
| [P3.14](P3.14-code-tab.md) | Code tab: file tree, read-only viewer, `.env` names, open and reveal, `code.openFile` | P3.00, P3.09, P3.11 | L | Not started |
| [P3.15](P3.15-schema-form-read-only.md) | `SchemaForm` read-only over every `AKConfig` section, with each field's origin | P3.00, P3.02 | L | Not started |
| [P3.16](P3.16-schema-form-carried-items.md) | `SchemaForm` items carried from P1b, orphan validators, third-party notices | none | M | Not started |
| [P3.17](P3.17-config-tab.md) | Config tab: sections, read-only forms, changed on disk, no environment | P3.00, P3.08, P3.11, P3.15 | L | Not started |
| [P3.18](P3.18-problems-panel.md) | Problems panel and the file sync count in the status bar | P3.00, P3.08, P3.11, P3.14 | M | Not started |
| [P3.19](P3.19-helper-on-released-versions.md) | The helper against three examples and two released OAK versions in CI | P3.05, P3.06 | S | Not started |
| [P3.20](P3.20-end-to-end-and-results.md) | End-to-end tests across the three tabs, and the phase's Results | P3.01, P3.13, P3.16, P3.17, P3.18, P3.19 | M | Not started |

P3.01, P3.02, P3.03, P3.09 and P3.16 can start at once, side by side with P3.00.

## Names shared across sub-plans

These are produced once and consumed by name elsewhere; a sub-plan that changes one updates every sub-plan that
names it, in the same pull request.

| Name | Kind | Produced by |
|---|---|---|
| `packages/contract/src/introspection.ts`: `INTROSPECTION_SCHEMA_VERSION`, `GraphNodeKind`, `GraphEdgeKind`, `GraphNodeId`, `graphNodeSchema`, `graphEdgeSchema`, `projectGraphSchema`, `IntrospectionMode`, `introspectionProblemSchema`, `configFieldSchema`, `configReportSchema`, `introspectionReportSchema` | contract types | P3.02 |
| `CommandRequest.stdoutLimit`, `CommandRequest.streamStdout`, `STDOUT_CAPTURE_MAX`; `CoreOptions.helpersDir`, `FeatureDeps.helpersDir`; `ak-studio/helpers/` shipped as `resources/helpers`; `ProjectService.onFilesChanged`, `FilesChangedListener`, the `notifyFilesChanged` wiring | runtime, desktop | P3.03 |
| `ak-studio/helpers/introspect.py --project <root> --module <name> --mode import\|static` | helper CLI | P3.04 |
| `config_nodes(config, agents)`, `locate_sources(project, module)`, `read_graph_statically` | helper | P3.06 |
| `graph.get`, `graph.read` (owner `status`), `GraphService`, `GraphService.onReport`, `studio.introspection` (catalog), `MOCK_INTROSPECTION_REPORT` | operations, seams | P3.07 |
| `config.get`, `ConfigService`; `problems.list`, `ProblemsService`, `problemSchema` | operations | P3.08 |
| `files.list`, `files.read`, `files.openInEditor`, `files.reveal`, `FileOpenerService`, `isIgnoredPath`, error `file.notOpened` | operations | P3.09 |
| `canvas.layout`, `canvas.saveLayout`, `CANVAS_LAYOUT_FILE`, `EMPTY_LAYOUT_REVISION`, `CanvasService` | operations | P3.10 |
| `FeatureSlots.problemsPanel`, `FeatureSlots.problemsBadge`, `DesktopShellProps.keepMounted`, app command `shell.showProblems` | shell | P3.11 |
| `code.openFile` app command, args `{ path, line? }` | app command | P3.14 |
| `GraphService.onBusy`, `ProjectService.noteGraphBusy`, `project.status`'s `outsideChanges` | seams | P3.18 |
| `SchemaFormProps.readOnly`, `SchemaFormProps.origins`, `FieldOrigin`, `sectionSchema` | renderer | P3.15 |

## Carried in

| Item | From | Taken by |
|---|---|---|
| A validator that runs under the real CSP, and empty-string handling | P1b Task 10 review (scope 3.5) | P3.16 |
| Reset to default for enum and boolean fields; the Optional toggle restoring values | P1b Task 10 review | P3.16 |
| `aria-describedby` on boolean errors | P1b Task 10 review | P3.16 |
| Integers above 2^53 rejected, not rounded | P1b Task 10 review | P3.16 |
| `THIRD-PARTY-NOTICES` for the form's dependencies | P1b Task 10 review | P3.16 |
| Orphan validators: `compile-schemas --check` misses a `*.validate.js` or `.d.ts` with no schema | P1b final review minor 10, carried again by P2 Results | P3.16 |
| The count form of the file sync item ("1 change from outside the app") | P2 Results, "Carried to later phases" | P3.18 |
| No view-level unsaved work yet, so Close project asks about jobs only | P2 Results | Still true after P3 (every view is read-only and a canvas drag writes at once); P3.20 carries it to P4 in the Results |
| The P1a sign-off of the shell layout and the minimum window width | P2 Results, "For the owner" | P3.00, row (a) |
| README open decision 1c: canvas Tab order and `edgesFocusable` | README open decisions | P3.00 row (b), built in P3.13 |
| README open decision 5: introspection by import or by static parsing | README open decisions | P3.05 (evidence), P3.07 (default: import first, static fallback) |
| README open decisions 6 and 6b: kernel-side commands and secret marks | README open decisions | P3.01 |
| The shell remounts a tab's content on every switch (scope, Risks) | P1a shell | P3.00 row (a), built in P3.11 |

Carried out of P3: the catalog entries for the kernel-side commands (scope 3.0, second item) wait for an `ak-py`
release that has them; P3.20 lists them in the Results.

## Phase close

P3.20 is the last sub-plan. It writes the Results section of
[P3-read-only-builder.md](../P3-read-only-builder.md) (what was delivered, test totals, rulings that changed the
design records, Deferred, carried to later phases, for the owner) and ticks the scope's Verification list. A short
phase review then checks the Results against the scope document.
