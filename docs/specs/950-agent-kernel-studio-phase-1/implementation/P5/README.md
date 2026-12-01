# P5 · Build on the canvas

Scope: the "P5 · Build on the canvas" section of [P4-P12.md](../P4-P12.md#p5--build-on-the-canvas) (outline), with
[P3-read-only-builder.md](../P3-read-only-builder.md) for the read-only canvas this phase makes editable. Design
input: [brief 04](../../04-agent-canvas.md). Process: [team-process.md](../team-process.md).

**Outcome.** A person adds agents, tools, hooks, handoffs, channels, protocols, stores, guardrails and tracing on
the canvas, edits them in the inspector, and the project files change accordingly: `config.yaml` is written
deterministically through P4's YAML editing and checked by OAK's own loader (protocols write
`registry.agents.<id>.surfaces`, never the removed `a2a.agents`, `mcp.agents` or `agui.agents`); `app.py`,
`tool.py` and `hooks.py` are written only through scaffold templates, first for the OpenAI Agents SDK end to end,
then for the other seven frameworks in three batches. Anything a template cannot express (or code the canvas did not
write) is handed to the coding agent (P6) or the person's editor. Every edit can be undone and redone, an undo being
a new write, and an edit made on disk at the same moment is never overwritten. The phase can ship with a subset of
frameworks editable and the others read-only. Sandbox, secret provider and execution mode stay in the Config tab
(P3's graph has no node for them; an owner decision in P5.01).

**Design gate.** Sub-plan `P5.00`: this phase has screens (edit mode, palette, drag and drop, editable inspector,
context menu). `Builder-Canvas-Dragging` and `Builder-Canvas-ContextMenu` are not drawn. Every screen sub-plan
depends on `P5.00`.

```mermaid
flowchart LR
  P500[P5.00 design gate]
  P501[P5.01 contract + palette] --> P502[P5.02 config edits]
  P502 --> P503[P5.03 undo/redo service]
  P501 --> P504[P5.04 OpenAI agent + tool]
  P504 --> P505[P5.05 OpenAI hook, handoff, remove]
  P505 --> P510[P5.10 langgraph + adk]
  P505 --> P511[P5.11 crewai + pydanticai]
  P505 --> P512[P5.12 smolagents + claude + maf]
  P500 --> P506[P5.06 edit mode + palette UI]
  P502 --> P506
  P500 --> P507[P5.07 editable inspector]
  P502 --> P507
  P504 --> P507
  P506 --> P508[P5.08 edges + context menu]
  P505 --> P508
  P500 --> P508
  P506 --> P509[P5.09 undo/redo UI + disk conflict]
  P503 --> P509
  P507 --> P513[P5.13 e2e + phase close]
  P508 --> P513
  P509 --> P513
  P500 --> P509
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P5.00 | [Design gate: edit mode](P5.00-design-gate-edit-mode.md) | P3.00 | M | Not started |
| P5.01 | [Edit contract and palette](P5.01-edit-contract-and-palette.md) | P3.02, P3.04, P3.07, P3.10, P4.01, P4.03, P4.04 | S | Not started |
| P5.02 | [Config-backed edits](P5.02-config-edits.md) | P3.02, P4.03, P4.04, P5.01 | M | Not started |
| P5.03 | [Undo and redo service](P5.03-undo-redo-service.md) | P6.07, P5.02 | M | Not started |
| P5.04 | [Python edits: OpenAI agent and tool](P5.04-python-edits-openai-agent-tool.md) | P3.02, P4.08, P5.01 | L | Not started |
| P5.05 | [Python edits: OpenAI hook, handoff, remove](P5.05-python-edits-openai-hook-handoff.md) | P3.02, P4.03, P5.04 | M | Not started |
| P5.06 | [Edit mode and palette UI](P5.06-edit-mode-and-palette-ui.md) | P3.09, P3.10, P3.12, P3.13, P6.11, P4.01, P5.00, P5.02 | M | Not started |
| P5.07 | [Editable inspector](P5.07-editable-inspector.md) | P3.02, P3.08, P3.13, P3.15, P4.03, P4.04, P4.05, P5.00, P5.02, P5.04 | M | Not started |
| P5.08 | [Edges, drops and context menu](P5.08-edges-and-context-menu.md) | P3.02, P3.12, P3.13, P3.14, P5.00, P5.05, P5.06 | M | Not started |
| P5.09 | [Undo and redo UI, edit against disk](P5.09-undo-redo-ui-and-disk-conflict.md) | P3.07, P3.12, P3.13, P5.00, P5.03, P5.06 | M | Not started |
| P5.10 | [Templates: LangGraph and Google ADK](P5.10-templates-langgraph-adk.md) | P5.05 | M | Not started |
| P5.11 | [Templates: CrewAI and Pydantic AI](P5.11-templates-crewai-pydanticai.md) | P5.05 | M | Not started |
| P5.12 | [Templates: smolagents, Claude Agent SDK, Microsoft Agent Framework](P5.12-templates-smolagents-claude-maf.md) | P5.05 | L | Not started |
| P5.13 | [End to end and phase close](P5.13-end-to-end-and-close.md) | P3.13, P3.20, P4.08, P5.07, P5.08, P5.09 | M | Not started |

`P5.00`, `P5.01` and `P5.04` can start together once P3, P4 and P6 are merged (the phase depends on P4; its
templates reuse P4's `ak-studio-scaffold-template` skill, its `blank-<framework>` references and its YAML editing). `P5.10` to `P5.12` can be taken
in any order, side by side, and need not all land before `P5.13`: a framework whose sub-plan is not merged stays
read-only, and `P5.13` records which.

## Carried in

Searched `P4-P12.md` (the P5 section, and the P4 section for what P5 reuses) and `P3-read-only-builder.md`. No
bullet is carried into P5 by name. What P5 inherits and where it is taken:

| Item | From | Taken by |
|---|---|---|
| P4's round-trip `config.yaml` writer (keeps comments and key order, validates with the installed version, carries the base revision, fails with `file.changedOnDisk`) | P4 | P5.02 |
| P4's scaffold templates (`renderProject`, the `blank-<framework>` reference projects in `fixtures/templates/`) and the `ak-studio-scaffold-template` skill: a project the Studio creates must be one the canvas can edit | P4.08, P4.09 | P5.04 (OpenAI: P4's `blank-openai` must be template-owned, extended skill), P5.10 to P5.12 (the other frameworks' blanks) |
| P4's YAML editing (`readSections`, `setSection`) and OAK-side check (`ConfigValidator.check`) | P4.03, P4.04 | P5.02 |
| The renderer learns the project's read-only state (`readOnly` on `kernel.version`, `useProjectWritable`, `ProjectScope.assertWritable`) so every write affordance follows it | P4.01 (from the P2 final review, M1) | P5.01 (engine refuses), P5.06 (edit mode is off while read-only) |
| P3's design question "grouping and filtering for large graphs" and its answer | P3.00 | P5.00 (confirms it holds in edit mode) |
| The canvas keyboard model and its scripted keyboard test | P3.13 | P5.06, P5.08, P5.09 (each adds its keys to the test) |
| Positions in `.akstudio/canvas.json` (`canvas.layout`, `canvas.saveLayout`); a node added here gets a position through P3.10's one write | P3.10 | P5.06 |
| P3's graph kinds (`agent`, `tool`, `channel`, `protocol`, `guardrail`, `store`, `tracing`) and node ids (`agent:triage`); sandbox, secret provider, execution mode and hooks are not graph nodes | P3.02 | P5.01 (names them, owner decision on drawing the three config kinds) |

## Phase close

`P5.13` writes this phase's "Results" section (what was built, the editable frameworks and the read-only ones,
the test totals, the decisions taken across the sub-plans, what the owner must still decide) at the end of this
README, and the short phase review checks it against the scope in `P4-P12.md`.

## Results

Not written yet (written by P5.13).
