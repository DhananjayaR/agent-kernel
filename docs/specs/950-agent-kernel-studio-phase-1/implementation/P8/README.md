# P8 · Run, chat and trace

Scope: [the P8 section of P4-P12.md](../P4-P12.md#p8--run-chat-and-trace) (with that file's header and
[Order](../P4-P12.md#order)); design input: [brief 07](../../07-builder-test-and-trace.md); requirements:
[the Phase 1 PRD](../../PHASE-1-PRD.md). The process: [team-process.md](../team-process.md).

**Outcome.** A person starts the project locally from the top bar, chats with any agent in its catalog, approves a
paused tool call, and reads the trace of the run (span tree, waterfall, tokens, estimated cost, the rules each span
enforces) on the Test & Trace tab. The local server is a session (`run.local`); an environment sync (`run.sync`) and
a chat exchange (`chat.send`) are jobs. The phase also deletes the dev-only About screen, after its proofs and its
interrupted-job notice have moved to real owners.

**Design gate.** Sub-plan P8.00. Every screen sub-plan (P8.03, P8.06, P8.07, P8.10, P8.11) depends on it.

```mermaid
flowchart LR
  P800[P8.00 Design gate]
  P801[P8.01 Local HTTP port and codes] --> P802[P8.02 Run service]
  P802 --> P803[P8.03 Run control and run log]
  P800 --> P803
  P802 --> P804[P8.04 Chat agents and exchange] --> P805[P8.05 Approvals]
  P800 --> P806[P8.06 Chat components]
  P803 --> P807[P8.07 Test and Trace: Test column]
  P804 --> P807
  P805 --> P807
  P806 --> P807
  P808[P8.08 OTLP receiver and spans] --> P809[P8.09 Trace service]
  P802 --> P809
  P804 --> P809
  P800 --> P810[P8.10 Trace components]
  P807 --> P811[P8.11 Test and Trace: Trace column]
  P809 --> P811
  P810 --> P811
  P811 --> P812[P8.12 End to end: run, chat, trace]
  P807 --> P813[P8.13 Removing About 1: proofs and notice]
  P812 --> P813
  P813 --> P814[P8.14 Removing About 2: delete and close]
  P800 --> P807
  P804 --> P805
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| [P8.00](P8.00-design-gate.md) | Design gate for run, chat and trace | P3.00 | S | Not started |
| [P8.01](P8.01-local-http-port.md) | Local HTTP port and the run and chat error codes | none | S | Not started |
| [P8.02](P8.02-run-service.md) | Run service: environment sync and the local server session | P8.01 | M | Not started |
| [P8.03](P8.03-run-control-and-log.md) | Run control in the top bar and the run log | P3.00, P3.11, P8.00, P8.02 | M | Not started |
| [P8.04](P8.04-chat-agents-and-exchange.md) | Chat: the agent catalog and a streamed exchange | P8.02 | M | Not started |
| [P8.05](P8.05-chat-approvals.md) | Approvals inside a chat exchange | P8.04 | S | Not started |
| [P8.06](P8.06-chat-components.md) | Chat components in the design system | P6.12, P8.00 | M | Not started |
| [P8.07](P8.07-test-trace-test-column.md) | Test & Trace tab: states and the Test column | P6.11, P6.17, P4.20, P8.00, P8.03, P8.04, P8.05, P8.06 | L | Not started |
| [P8.08](P8.08-otlp-receiver-and-spans.md) | Local OTLP receiver and span decoding | none | M | Not started |
| [P8.09](P8.09-trace-service.md) | Trace service: the spans of a run, tokens, cost | P8.02, P8.04, P8.08 | M | Not started |
| [P8.10](P8.10-trace-components.md) | Trace components in the design system | P8.00 | M | Not started |
| [P8.11](P8.11-test-trace-trace-column.md) | Test & Trace tab: the Trace column | P7.01, P7.02, P7.09, P8.07, P8.09, P8.10 | L | Not started |
| [P8.12](P8.12-end-to-end.md) | End to end: run, chat and trace | P8.11 | M | Not started |
| [P8.13](P8.13-removing-about-proofs.md) | Removing About, part 1: its proofs and its notice move | P3.20, P4.04, P4.05, P8.07, P8.12 | M | Not started |
| [P8.14](P8.14-removing-about-delete.md) | Removing About, part 2: delete it, repoint the skills, close the phase | P4.04, P4.05, P8.13 | L | Not started |

What the earlier phases must have merged before P8 starts (the scope's "Depends on"): P4 (config writes, which
replace About's revisioned write), P3's shell and bottom panel, and P7's rule links for the rule chips
(used only by P8.11). Every sub-plan that relies on code from those phases says so under "Consumes" and checks it in
its step 0.

## Carried in

| Item | From | Taken by |
|---|---|---|
| Removing About: move each end-to-end proof About carries (the quit rule, killing the app mid-job, the 10,000-line burst, the stale write, reattach after a reload) | P4-P12.md, "Removing About"; P2 owner decision C | P8.13 (the proofs), P8.12 (the stub server they use) |
| Mount the interrupted-job notice on a real owner's screen (P10's app-level notice replaces it later) | P4-P12.md, "Removing About" | P8.07 mounts `InterruptedJobs` on the Test & Trace screen; P8.13 proves it |
| Repoint the skills' worked examples at the real code | P4-P12.md, "Removing About"; `ak-studio-architecture`, `ak-studio-new-feature`, `ak-studio-ui`, `ak-studio-testing` and the samples name About | P8.14 |
| Drop leftover `about.*` crash records | P4-P12.md, "Removing About"; P2's `createCore` already runs `dropUnknownRecords` | P8.14 (a test proves it for `about.demoJob`) |
| Delete About's contract, service, renderer feature and tab; the `check-renderer-bundle` and `packaged-smoke` checks that look for it | P2 ruling 3 | P8.14 |
| Rerun every skill's sample task (the scope says so; team-process decision 8 drops the three-run rule) | P4-P12.md, "Removing About" | P8.14 reruns only samples whose skill text it rewrote, once each, at the author's call |
| An interrupted-job notice at app level | P4-P12.md, P10 | Not P8 (P10) |

## Phase close

P8.14, the last sub-plan to merge, writes the phase's Results in a `## Results` section at the end of this README
(in the layout P2's Results used; `P4-P12.md` stays the scope and is not edited), sets this index to Done, and a short phase review checks the Results
against the scope. Open owner decisions are listed below; each is also in the sub-plan that hits it, with its default.

## Owner decisions kept visible

| Question (from the scope) | Default used | Sub-plan |
|---|---|---|
| Chat and trace side by side or stacked | Side by side, two equal columns (brief 07's `split` tweak: 50/50 or 40/60) | P8.00, P8.07 |
| What the trace shows for a framework with no span detail | The trace column says so and shows the run-level timing from the stream | P8.00, P8.11 |
| Where the cost estimate's price table comes from, and how it is kept current | A table in the app (`packages/runtime/src/trace/prices.ts`) with a dated `PRICES_AS_OF`, updated with the app; no price for a model means no cost shown | P8.09 |
| How a test runs as a named caller | Not in P8: the Test column is the anonymous principal; a `static` principal is a later change | P8.04 |
| Whether the Test column uses AG-UI events | No: it uses the REST and SSE interface, as a deployed project exposes | P8.04 |
