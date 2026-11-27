# Fixtures

`support-triage/` is the one example project of OAK Studio. It follows the "Fixture data" section of
`docs/specs/950-agent-kernel-studio-phase-1/00-project-brief.md`: the files, agents, tools, hooks and settings
listed there, and nothing else. Anything the brief does not give is a placeholder in square brackets. Its
`uv.lock` is trimmed by hand to the two entries the Studio reads (the project's own and `agentkernel` 0.10.2,
with the extras of its `pyproject.toml`).

Stories, the mock transport (through `apps/renderer/src/shared/bridge/fixtures.ts`) and the later end-to-end tests
all read from this folder, so every screen shows the same project. The folder is a user's project, not Studio
code: lint, formatting and type-checking skip it. `tools/fixture-tree.test.mjs` checks its file list against the
brief's tree.

The `.env` file holds names with `[YOUR KEY]`-style placeholders only; never put a real secret in it.
`.claude/commands/` and `.akstudio/` hold a `.gitkeep` so git keeps the (otherwise empty) folders.

## Version-test fixtures

Three small projects exist **for the project-detection and OAK-version tests only** (P2-plan ruling 21). They are
not part of the brief's fixture data, no screen or story shows them, and none holds a `.venv`:

| Folder            | What it is                                                                           |
| ----------------- | ------------------------------------------------------------------------------------ |
| `older-minor/`    | An OAK app requiring `agentkernel[openai]==0.9.3`, locked to 0.9.3 (below the floor) |
| `no-environment/` | An OAK app with the constraint `agentkernel[openai]>=0.10` and no `uv.lock`          |
| `not-oak/`        | A Python project with other dependencies and one `.py` file, without OAK             |

`tools/fixture-tree.test.mjs` lists their files too.
