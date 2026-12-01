# P9 · Tests, scenarios and CI

Scope: the "P9 · Tests, scenarios and CI" section of [P4-P12.md](../P4-P12.md) (with its header and "Order"
section); design input is [brief 07](../../07-builder-test-and-trace.md). Process: [team-process.md](../team-process.md).

**Outcome.** A person runs the test file and reads why a case failed (the judge's score and reason), compares
two runs from the run history, saves a chat as a test case, runs a simulated user against the local run, and adds
a CI workflow file to their project. P7 already runs `uv run pytest` through the command runner; P9 adds the judge
score and reason per case, the history in `.akstudio/runs/`, the comparison, the scenarios and the simulated
user on top of that same run. "CI" here is the GitHub Actions workflow the Studio writes into the user's project
(`.github/workflows/ak-checks.yml`), not the Studio's own CI.

**Design gate.** Sub-plan P9.00. Every screen sub-plan (P9.04, P9.05, P9.06, P9.09, P9.10, P9.11) depends on it.

```mermaid
flowchart LR
  P9.00[P9.00 design gate]
  P9.01[P9.01 contract + compare] --> P9.02[P9.02 judge results run]
  P9.01 --> P9.03[P9.03 run history]
  P9.02 --> P9.03
  P9.01 --> P9.07[P9.07 scenarios + test case]
  P9.01 --> P9.08[P9.08 simulated user]
  P9.07 --> P9.08
  P9.00 --> P9.04[P9.04 result components]
  P9.00 --> P9.11[P9.11 CI workflow]
  P9.05 --> P9.11
  P9.02 --> P9.05[P9.05 tests strip]
  P9.04 --> P9.05
  P9.03 --> P9.06[P9.06 history + compare UI]
  P9.04 --> P9.06
  P9.05 --> P9.06
  P9.07 --> P9.09[P9.09 scenario chips]
  P9.05 --> P9.09
  P9.00 --> P9.09
  P9.04 --> P9.10[P9.10 simulate UI]
  P9.08 --> P9.10
  P9.09 --> P9.10
  P9.00 --> P9.10
  P9.00 --> P9.05
  P9.00 --> P9.06
  P9.03 --> P9.05
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P9.00 | [Design gate: tests, history, simulate, CI](P9.00-design-gate.md) | P8.00 | S | Not started |
| P9.01 | [Run record contract and comparison](P9.01-run-contract-and-compare.md) | P7.01, P7.07 | S | Not started |
| P9.02 | [Judge results from the pytest run](P9.02-judge-results-run.md) | P3.03, P3.04, P7.07, P9.01 | M | Not started |
| P9.03 | [Run history in `.akstudio/runs/`](P9.03-run-history.md) | P6.07, P7.07, P9.01, P9.02 | M | Not started |
| P9.04 | [Test result components](P9.04-result-components.md) | P9.00 | M | Not started |
| P9.05 | [Tests strip and failing cases](P9.05-tests-strip.md) | P6.11, P7.05, P7.07, P7.09, P8.07, P9.00, P9.02, P9.03, P9.04 | M | Not started |
| P9.06 | [Run history and comparison screens](P9.06-history-and-compare-ui.md) | P8.07, P9.00, P9.03, P9.04, P9.05 | M | Not started |
| P9.07 | [Saved scenarios and "Save as test case"](P9.07-scenarios-and-test-case.md) | P7.07, P9.01 | M | Not started |
| P9.08 | [Simulated-user engine](P9.08-simulated-user-engine.md) | P3.03, P4.07, P8.02, P8.04, P8.07, P9.01, P9.07 | M | Not started |
| P9.09 | [Scenario chips and "Save as test case"](P9.09-scenario-chips.md) | P8.07, P9.00, P9.05, P9.07 | M | Not started |
| P9.10 | [Simulate screen](P9.10-simulate-ui.md) | P3.09, P6.12, P6.17, P8.06, P8.07, P9.00, P9.04, P9.08, P9.09 | M | Not started |
| P9.11 | [CI workflow file and modal](P9.11-ci-workflow.md) | P7.05, P9.00, P9.05 | M | Not started |

P9 as a whole also needs P8 (the local run and the chat) and P7 (the pytest run it extends, the rule links, the
`ak rules check` capability). Each sub-plan says in its step 0 which of their names it relies on.

## Carried in

Searched the scope document (`P4-P12.md`, section P9 and "Order") and the briefs for items earlier phases hand to P9.

| Item | From | Taken by |
|---|---|---|
| Per-case results of `uv run pytest` through the command runner: P7.07's `tests.run`, `TestRun`, `TestCaseResult` (pass/fail); P9 adds score, reason, history | P7.07 | P9.01 extends the shapes; P9.02 extends the job; P9.03 records it |
| `test-config.yaml` as the source of the comparison mode and the judge model | P7 / brief 07 | P9.02 (reads it for the run record), P9.08 (the simulated user's model), P9.10 (shows it), P9.11 (the judge's key name) |
| "Covers 9 of 13 business rules" and "See untested rules" on the Tests strip | P7.05 (`rules.report`'s summary), P7.09 (`rules.show { state }`) | P9.05 reads P7's rule states; it never computes them |
| `ak rules check` in the CI workflow, only where the OAK version has it | P7.05 (catalog id `cli.rules`, since 0.10.3) | P9.11 |
| The local run and the chat interface the simulated user talks to | P8.02 (`RunService.runEnv`), P8.04 (`ChatService.exchange`) | P9.08, P9.09, P9.10 |
| "Replay in Test" (a failing or changed case's prompt goes back into the Test column) | P8.07 (`useExchangeSender`, `useSessionTranscript`, `reduceTranscript`) | P9.05, P9.06, P9.09 |
| `.akstudio/runs/` ignored by git; the watcher already ignores it | P2 (watcher), P3 (rule adopted 25 Nov 2026) | P9.03 writes `.akstudio/runs/.gitignore` |
| Open design questions: "tradeoff" beside regression, improvement, unchanged; a "guardrail fired" marker, a red-team pack, a Promptfoo export; CI systems other than GitHub Actions | scope document | P9.00 settles them; defaults are in P9.00's Goal |

## Phase close

The last sub-plan to merge (whichever of P9.06, P9.10, P9.11 is last) writes a `## Results` section at the end of this
file (`P4-P12.md` stays the scope and is not edited): what shipped per sub-plan, test counts (runtime, renderer, stories, e2e), the decisions taken from each
sub-plan, the owner decisions answered and the ones still open. A short phase review then checks it against the P9
section of `P4-P12.md`.
