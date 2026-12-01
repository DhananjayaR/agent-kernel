# P6 · Build with AI

Scope: the "P6 · Build with AI" section of [P4-P12.md](../P4-P12.md#p6--build-with-ai), the PRD
([PHASE-1-PRD.md](../../PHASE-1-PRD.md)), briefs [05](../../05-build-with-ai.md) and [09](../../09-app-settings.md).
Process: [team-process.md](../team-process.md). Template: [P-template.md](../P-template.md).

**Outcome.** A person who has Claude Code installed and signed in asks the Claude Agent, running locally in the
project folder, for a change; approves its permission requests as cards; sees what changed on the canvas and in a
diff; and accepts or reverts each turn. The Studio finds `claude`, never reads or stores a credential, and shows no
login of its own. P6 installs the OAK skills (`ak skill install --assistant claude`) when a project lacks them, and
owns the "Coding agents" section of Settings. One agent-neutral interface (`CodingAgent`, shaped like the Agent Client
Protocol) sits between the drawer and the Claude adapter, so a later agent is a new adapter.

**Gate before P6 starts (owner actions, not sub-plans).** Agreement to Anthropic's Commercial Terms, and Anthropic's
confirmation that a third-party app may drive the user's signed-in Claude Code
([open decisions 1e and 7](../../README.md#open-decisions)). P6.06 (the adapter) must not merge before the owner says
the reading is confirmed. Sub-plans that need no Claude Code (the contract, services on the fake, checkpoints, skills,
the UI on the mock) do not wait.

**Design gate:** sub-plan P6.00. Every screen sub-plan (P6.11 to P6.18) depends on it. P4-P12.md has no sign-off table
for P6; P6.00 records the sign-off in the options note's sign-off table, in the README decision log, and in the
"Design gate sign-off" section at the end of this file.

```mermaid
flowchart LR
  P600["P6.00 design gate"]
  P601["P6.01 contract and port"]
  P602["P6.02 agent commands"]
  P603["P6.03 status"]
  P604["P6.04 settings"]
  P605["P6.05 session and turn"]
  P606["P6.06 Claude adapter"]
  P607["P6.07 git checkpoints"]
  P608["P6.08 folder snapshots"]
  P609["P6.09 folder hooks"]
  P610["P6.10 OAK skills"]
  P611["P6.11 drawer frame"]
  P612["P6.12 chat view"]
  P613["P6.13 approval cards"]
  P614["P6.14 pending changes"]
  P615["P6.15 review modal"]
  P616["P6.16 code view"]
  P617["P6.17 settings page"]
  P618["P6.18 settings permissions"]
  P619["P6.19 skill, e2e, results"]
  P601 --> P603
  P602 --> P604
  P603 --> P604
  P602 --> P605
  P604 --> P605
  P601 --> P606
  P605 --> P607
  P607 --> P608
  P604 --> P609
  P605 --> P609
  P603 --> P610
  P600 --> P611
  P603 --> P611
  P610 --> P611
  P600 --> P612
  P605 --> P612
  P611 --> P612
  P600 --> P613
  P604 --> P613
  P612 --> P613
  P600 --> P614
  P607 --> P614
  P612 --> P614
  P600 --> P615
  P614 --> P615
  P600 --> P616
  P607 --> P616
  P611 --> P616
  P615 --> P616
  P600 --> P617
  P603 --> P617
  P610 --> P617
  P600 --> P618
  P604 --> P618
  P609 --> P618
  P611 --> P618
  P617 --> P618
  P606 --> P619
  P608 --> P619
  P609 --> P619
  P613 --> P619
  P615 --> P619
  P616 --> P619
  P618 --> P619
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| [P6.00](P6.00-design-gate.md) | Design gate: the drawer, the review modal, Settings' Coding agents | P3.00 | M | Not started |
| [P6.01](P6.01-agent-contract-and-port.md) | Agent contract types, error codes, the `CodingAgent` port and its fake | none | M | Not started |
| [P6.02](P6.02-agent-commands-in-panel.md) | The agent's commands in the Commands panel | none | S | Not started |
| [P6.03](P6.03-agent-status.md) | `AgentService` and `agent.status`: not installed, too old, not signed in, ready | P3.03, P6.01 | M | Not started |
| [P6.04](P6.04-agent-settings-and-allow-list.md) | Per-project agent settings, the allow-list and the confirmation record | P6.02, P6.03 | M | Not started |
| [P6.05](P6.05-agent-session-and-turn.md) | The `agent.session` session, the `agent.turn` job, approvals and the Terraform lock | P6.02, P6.04 | L | Not started |
| [P6.06](P6.06-claude-adapter.md) | The Claude adapter over the SDK, its boundary rules and the opt-in live check | P6.01 | L | Not started |
| [P6.07](P6.07-git-checkpoints.md) | Checkpoints before a turn, accept and revert, in git folders | P3.03, P6.05 | L | Not started |
| [P6.08](P6.08-folder-snapshots.md) | The app's own snapshots for folders without git | P6.07 | M | Not started |
| [P6.09](P6.09-folder-hooks-confirmation.md) | The folder's hooks and permission rules, listed and confirmed | P6.04, P6.05 | M | Not started |
| [P6.10](P6.10-oak-skills.md) | OAK skills: status, install and update | P6.03 | M | Not started |
| [P6.11](P6.11-drawer-frame.md) | Drawer frame, the not-ready states and the skills offer | P3.00, P3.11, P6.00, P6.03, P6.10 | M | Not started |
| [P6.12](P6.12-chat-view.md) | Chat view: transcript, plan, tool calls, composer, stop | P6.00, P6.05, P6.11 | L | Not started |
| [P6.13](P6.13-approval-cards.md) | Approval cards and "Always allow this command in this project" | P6.00, P6.04, P6.12 | M | Not started |
| [P6.14](P6.14-pending-changes.md) | Pending changes: the canvas card, AI marks, Accept and Revert | P3.02, P3.07, P3.12, P6.00, P6.07, P6.12 | L | Not started |
| [P6.15](P6.15-review-modal.md) | The "Review changes" modal | P3.12, P6.00, P6.14 | L | Not started |
| [P6.16](P6.16-drawer-code-view.md) | The drawer's Code view | P3.14, P6.00, P6.07, P6.11, P6.15 | S | Not started |
| [P6.17](P6.17-settings-page.md) | The Settings page and its Coding agents card and skills list | P6.00, P6.03, P6.10 | M | Not started |
| [P6.18](P6.18-settings-permissions.md) | Coding agents permissions, checkpoint toggle, other agents | P6.00, P6.04, P6.09, P6.11, P6.17 | M | Not started |
| [P6.19](P6.19-skill-e2e-results.md) | The adapter skill, end-to-end tests, the live turn and the phase Results | P6.06, P6.08, P6.09, P6.13, P6.15, P6.16, P6.18 | M | Not started |

## Names used by more than one sub-plan

Every sub-plan repeats the names it uses; this list is where they were fixed.

- Contract files: `packages/contract/src/agentTypes.ts` (the schemas `agentEventSchema`, `agentStatusSchema`,
  `agentSettingsSchema`, `agentTurnSchema`, `agentChangedFileSchema`, `agentProjectItemSchema`, `ALWAYS_ALLOW_OPTION_ID`; made by
  hand in P6.01), `packages/contract/src/agent.ts` (the `agent.*` operations and the `agent.session` kind; made by the generator in
  P6.03, which refuses a contract file that exists and declares no operation), `packages/contract/src/skills.ts` (`skills.status`,
  `skills.install`).
- Operations: `agent.status`, `agent.check` (job), `agent.settings`, `agent.setSettings`, `agent.allowCommand`,
  `agent.confirmProject`, `agent.projectItems`, `agent.turn` (job), `agent.transcript`, `agent.turns`, `agent.fileDiff`,
  `agent.acceptTurn`, `agent.revertTurn`; session kind `agent.session`; `skills.status`, `skills.install` (job).
- Port and fake: `CodingAgent`, `CodingAgentSession` in `packages/runtime/src/ports/codingAgent.ts`;
  `FakeCodingAgent` in `packages/runtime/src/ports/fakes.ts`; `FeatureDeps.codingAgent`.
- Service: `AgentService` in `packages/runtime/src/agent/AgentService.ts`; `SkillsService` in
  `packages/runtime/src/skills/SkillsService.ts`.
- Renderer features: `build-with-ai` (the drawer), `settings` (the page); shared hooks in
  `apps/renderer/src/shared/agent/api/`; shell slots `aiDrawer` and `canvasOverlay`.
- Project file: `.akstudio/agent.json`. App-data files: `agent-trust.json`, `checkpoints/`.

## Carried in

| Item | From | Taken by |
|---|---|---|
| `CommandRecord.source` has `"codingAgent"` but only `"app"` is written until P6; the agent's commands appear in the Commands panel marked as the agent's | P2-plan line 188; P4-P12 P6 outline | P6.02 |
| Modal focus restore after a confirm-by-name modal (P1b carried "P6 and P10") | P1b, carried list | P6.15 (the Review modal restores focus to its opener); the confirm-by-name case itself is P10's |
| An app-level running-jobs list from P6 (P1b carried) | P1b, carried list | P6.12 (a running turn shows in the background job notice when the drawer is closed; the manifest owns `agent.turn`) |
| `Approval`'s "permission" kind "settles its own layout when first used: P6" | `Approval.tsx` header | P6.00 decides, P6.13 builds |
| Which bundled skills exist and the OAK version that has `ak skill install` (a catalog entry) | P2 doc line 185 | P6.10 |
| "Describe a project" entries show not-yet states until P6 fills them | P2 line 25 | Not P6: P4 wires them. P6.11 produces the app command `build-with-ai.open` that P4 calls |
| Pre-flight: the three-system CI before P6 | P4-P12 P6 header | Stale: CI is Linux only from P3 ([team-process.md](../team-process.md)); see the report of this split |

## Phase close

The last sub-plan, P6.19, writes the "Results" section below (what was built, the live turn's outcome, test totals,
decisions taken, anything carried to P7), after a short phase review against P4-P12.md's P6 section.

## Design gate sign-off

Filled by P6.00 after the owner signs: the date, the approver, the options note's rows and their answers.

## Results

Written by P6.19.
