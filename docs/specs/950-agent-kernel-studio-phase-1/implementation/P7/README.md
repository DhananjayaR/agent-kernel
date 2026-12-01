# P7 · Business rules

Scope: [the "P7 · Business rules" section of P4-P12.md](../P4-P12.md#p7--business-rules). Design input: brief 06
([06-agentic-development.md](../../06-agentic-development.md)) and the fixture's rule table in
[00-project-brief.md](../../00-project-brief.md). Process: [team-process.md](../team-process.md).

**Outcome.** A person writes a rule in plain language; the coding agent implements and links it; the app shows
whether each rule is enforced, untested, drafted or out of sync. They generate tests for a rule (with adversarial
cases for compliance and safety rules), fix an out-of-sync rule by changing the code, the rule or the tests, and
CI runs the same check with the new `ak rules check`. Rules live in `.akstudio/rules.json`, committed with the
project. The check is one Python module: it ships in the `agentkernel` package as `ak rules check`, and the Studio
runs a byte-identical copy on OAK versions that lack the command. P7 also runs the project's tests with
`uv run pytest` through the command runner, which P9 later extends with history and comparison.

**Design gate.** Sub-plan P7.00. No screen is built before the owner signs off its rows.

```mermaid
flowchart LR
  P00[P7.00 gate]
  P01[P7.01 format] --> P02[P7.02 rules service]
  P01 --> P03[P7.03 check spec] --> P04[P7.04 ak rules check]
  P02 --> P05[P7.05 check job]
  P04 --> P05
  P05 --> P06[P7.06 helper copy]
  P02 --> P07[P7.07 test run]
  P00 --> P08[P7.08 rule components]
  P08 --> P09[P7.09 Rules view]
  P02 --> P09
  P05 --> P09
  P09 --> P10[P7.10 rule detail]
  P07 --> P10
  P10 --> P11[P7.11 workspace]
  P05 --> P12[P7.12 Problems]
  P09 --> P13[P7.13 add and implement]
  P13 --> P14[P7.14 generate tests]
  P07 --> P14
  P13 --> P15[P7.15 fix with AI]
  P13 --> P16[P7.16 access rules]
  P11 --> P17[P7.17 close]
  P12 --> P17
  P14 --> P17
  P15 --> P17
  P16 --> P17
  P01 --> P04
  P03 --> P04
  P09 --> P12
  P10 --> P12
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P7.00 | [Design gate](P7.00-design-gate.md) | P3.00, P6.00 | M | Not started |
| P7.01 | [Rule file format and contract types](P7.01-rule-file-format.md) | none | M | Not started |
| P7.02 | [Rules service: list, save, seal links, watch](P7.02-rules-service.md) | P7.01 | M | Not started |
| P7.03 | [`ak rules check`: design, spec and plan](P7.03-ak-rules-check-spec.md) | P7.01 | S | Not started |
| P7.04 | [`ak rules check` in ak-py](P7.04-ak-rules-check.md) | P3.01, P3.05, P7.01, P7.03 | L | Not started |
| P7.05 | [The check job and its report](P7.05-rules-check-job.md) | P7.02, P7.04 | M | Not started |
| P7.06 | [The Studio's copy of the check for older OAK](P7.06-rules-check-helper.md) | P3.03, P7.05 | M | Not started |
| P7.07 | [Running the project's tests](P7.07-test-run.md) | P7.02 | M | Not started |
| P7.08 | [Rule components in the design system](P7.08-rule-components.md) | P6.14, P7.00 | M | Not started |
| P7.09 | [Rules view in the drawer](P7.09-rules-view.md) | P6.11, P7.02, P7.05, P7.08 | M | Not started |
| P7.10 | [Rule detail and following links](P7.10-rule-detail.md) | P3.02, P3.13, P3.14, P7.07, P7.09 | M | Not started |
| P7.11 | [Agentic development workspace](P7.11-workspace.md) | P3.09, P3.14, P6.07, P6.11, P6.12, P6.15, P7.10 | L | Not started |
| P7.12 | [Rule results in the Problems panel](P7.12-problems.md) | P3.08, P3.14, P3.18, P7.05, P7.09, P7.10 | S | Not started |
| P7.13 | [Add a rule and implement it](P7.13-add-and-implement.md) | P6.03, P6.05, P6.07, P6.10, P7.09 | M | Not started |
| P7.14 | [Generate tests, with adversarial cases](P7.14-generate-tests.md) | P6.10, P6.12, P6.14, P6.15, P7.07, P7.13 | M | Not started |
| P7.15 | [Fix an out-of-sync rule with AI](P7.15-fix-with-ai.md) | P6.14, P6.15, P7.13 | M | Not started |
| P7.16 | [Access rules and the lock-out check](P7.16-access-rules.md) | P3.02, P3.07, P3.08, P7.13 | M | Not started |
| P7.17 | [End-to-end flows, docs and phase close](P7.17-close.md) | P6.19, P7.11, P7.12, P7.14, P7.15, P7.16 | M | Not started |

All of P7 also depends on P6 (the coding agent, its accept and revert, the drawer) and P3 (the introspection
helper, the Code tab, the Problems panel). Each sub-plan that touches them names what it takes under
"Consumes", and its step 0 checks it against the merged code. P7.01 to P7.07 do not need P6 or P3 except where
they say so.

Side by side: P7.00, P7.01 and P7.03 start together; P7.02, P7.04 and P7.08 follow; the UI sub-plans P7.09 to P7.16
share `apps/renderer/src/features/rules/`, so two developers working there at once rebase on each other's
`strings.ts` and `manifest.ts`.

## Carried in

Earlier phases carried nothing into P7 by name. The scope section carries these open details from brief 06; each is
settled here by a default the owner can change, and the sub-plan that hits it says "Owner decision needed":

| Open detail | Default used | Taken by |
|---|---|---|
| The rule file format, and whether rules also appear as comments in the code | One file, `.akstudio/rules.json`, `schemaVersion: 1`; no comments in code | P7.01 |
| Which line-range changes count as out of sync | Only a change of the lines' content; lines that moved but did not change are reported as relocated, not out of sync | P7.04 |
| Whether a drafted rule fails `ak rules check` | A warning, as an untested rule is | P7.04 |
| Issue number for the `ak rules check` spec folder | A new issue is opened at the start of P7.03 and its number used | P7.03 |
| Which OAK release adds `ak rules check` | Unknown until released; the catalog entry `cli.rules` is listed in UNRELEASED with `since` "0.10.3" | P7.05 |

## Phase close

The last sub-plan (P7.17) writes a `## Results` section at the end of this README (the scope document is not edited): what was built, the test
counts per suite, the decisions taken by each sub-plan (collected from their "Decisions taken"), and what moved to
a later phase. A short phase review then checks the Results against the scope.
