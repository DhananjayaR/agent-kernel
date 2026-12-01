# CLAUDE.md (OAK Studio)

See [AGENTS.md](AGENTS.md): how to work in `ak-studio/`, its commands, and where design decisions live. The
repository's [../CLAUDE.md](../CLAUDE.md) and [../AGENTS.md](../AGENTS.md) still apply.

Claude Code specifically: the seven Studio skills under [.agents/skills/](.agents/skills/) are linked from
`.claude/skills`. Invoke them with the Skill tool instead of re-deriving the Studio's rules from the code:

- `ak-studio-architecture`: before changing the contract, the runtime, the desktop main process or the renderer's
  `shared/`, or declaring an operation; when a boundary or contract test fails.
- `ak-studio-new-feature`: adding a feature, an operation, a screen or an app command; when a `pnpm new:*` generator
  refuses.
- `ak-studio-ui`: building or changing a screen, a component or copy; when a story, axe, check-classes or visual
  check fails.
- `ak-studio-kernel-capability`: when ak-py gains, changes or drops a framework, an `AKConfig` section or a deploy
  target, when the drift test fails, and before gating anything on the project's OAK version.
- `ak-studio-testing`: writing or fixing a test, choosing its suite, and when a suite fails, flakes or times out.
- `ak-studio-design-gate`: before a screen, screen state or pattern is built: options, prototype, checklist walk.
- `ak-studio-sub-plan`: doing, reviewing or writing a sub-plan (an id like P3.02); splitting a phase into sub-plans.
