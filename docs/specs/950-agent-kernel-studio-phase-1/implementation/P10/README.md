# P10 · Deploy to one target

Scope: [P10 in P4-P12.md](../P4-P12.md#p10--deploy-to-one-target), with that file's header and "Order" section.
Design input: [08-builder-deploy.md](../../08-builder-deploy.md) (the Deploy tab). Requirements:
[PHASE-1-PRD.md](../../PHASE-1-PRD.md) (milestone 5; principle 3, "real infrastructure needs an explicit yes").
Process: [team-process.md](../team-process.md).

**Outcome.** A person deploys the project to one cloud target (default: AWS containerized, ECS Fargate), calls the
endpoint, redeploys a change and destroys the deployment, all from the Deploy tab and with every command visible in
the Commands panel. Terraform state is remote by default; the state backend, `terraform apply` and `terraform
destroy` each run only after a confirmation that names the cloud account. Two carried items land here too: a stop
caution on job definitions (`stopCaution`), and a way to start Windows `.cmd` tools (P10.02 owns it; P12.03 uses it).

**Design gate.** Sub-plan P10.00 (options note and sign-off). The confirmation step is the most safety-critical
screen in the app and gets its own options exploration there. No screen sub-plan (P10.14 to P10.18) starts before
the owner signs off its rows. Contract, services and hooks (P10.01 to P10.13) do not wait for the gate.

```mermaid
flowchart LR
  P00[P10.00 gate]
  P01[P10.01 stopCaution]
  P02[P10.02 Windows .cmd]
  P04[P10.04 contract and status]
  P05[P10.05 mock scripts]
  P04 --> P06[P10.06 files and variables]
  P04 --> P07[P10.07 prerequisites]
  P05 --> P07
  P06 --> P08[P10.08 state backend]
  P05 --> P08
  P07 --> P08
  P06 --> P09[P10.09 package and plan]
  P05 --> P09
  P01 --> P10[P10.10 apply and outputs]
  P09 --> P10
  P10 --> P11[P10.11 destroy and change target]
  P10 --> P12[P10.12 redeploy changes]
  P08 --> P13[P10.13 interrupted notice]
  P10 --> P13
  P11 --> P13
  P00 --> P14[P10.14 components]
  P00 --> P15[P10.15 target and backend screens]
  P14 --> P15
  P06 --> P15
  P08 --> P15
  P14 --> P16[P10.16 prerequisites and plan screens]
  P15 --> P16
  P07 --> P16
  P09 --> P16
  P14 --> P17[P10.17 apply screens]
  P16 --> P17
  P10 --> P17
  P14 --> P18[P10.18 destroy, redeploy, change target screens]
  P17 --> P18
  P11 --> P18
  P12 --> P18
  P13 --> P19[P10.19 end to end and close]
  P18 --> P19
  P00 --> P13
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P10.00 | [Design gate: the Deploy tab](P10.00-design-gate.md) | none | M | Not started |
| P10.01 | [`stopCaution` on job definitions](P10.01-job-stop-caution.md) | none | S | Not started |
| P10.02 | [Windows `.cmd` tools](P10.02-windows-cmd-launch.md) | none (owner's ruling first) | S | Not started |
| P10.04 | [Deploy contract, errors, targets and state](P10.04-deploy-contract-and-state.md) | none | M | Not started |
| P10.05 | [Mock launcher scripts for Terraform and the cloud tools](P10.05-mock-launcher-scripts.md) | none | S | Not started |
| P10.06 | [Choose a target: generate `deploy/`, read its variables](P10.06-deploy-files-and-variables.md) | P4.07, P4.21, P10.04 | M | Not started |
| P10.07 | [Prerequisite checks and "configuration fits the target"](P10.07-prerequisite-checks.md) | P3.08, P7.05, P9.03, P10.04, P10.05 | M | Not started |
| P10.08 | [State backend: create, and switch between remote and local](P10.08-state-backend.md) | P10.05, P10.06, P10.07 | M | Not started |
| P10.09 | [Package, `terraform init` and the plan](P10.09-package-and-plan.md) | P3.03, P4.07, P10.05, P10.06 | M | Not started |
| P10.10 | [Apply, outputs and deploy history](P10.10-apply-and-outputs.md) | P3.03, P6.07, P10.01, P10.09 | M | Not started |
| P10.11 | [Destroy and change target](P10.11-destroy-and-change-target.md) | P6.07, P10.10 | M | Not started |
| P10.12 | [Redeploy: changed since the last deploy](P10.12-redeploy-changes.md) | P10.10 | S | Not started |
| P10.13 | [App-level interrupted-job notice](P10.13-interrupted-notice.md) | P8.07, P8.14, P10.00, P10.08, P10.10, P10.11 | S | Not started |
| P10.14 | [Deploy components in the design system](P10.14-deploy-components.md) | P9.11, P10.00 | M | Not started |
| P10.15 | [Screens: choose a target, state backend](P10.15-screen-target-and-backend.md) | P6.11, P10.00, P10.06, P10.08, P10.14 | M | Not started |
| P10.16 | [Screens: left column, prerequisites, package, plan](P10.16-screen-prerequisites-and-plan.md) | P3.07, P3.14, P6.11, P8.07, P9.11, P10.07, P10.09, P10.14, P10.15 | M | Not started |
| P10.17 | [Screens: confirm, applying, done, failed](P10.17-screen-apply.md) | P3.07, P6.11, P10.10, P10.14, P10.16 | M | Not started |
| P10.18 | [Screens: destroy, redeploy, change target](P10.18-screen-destroy-redeploy-change-target.md) | P10.11, P10.12, P10.14, P10.17 | M | Not started |
| P10.19 | [End to end and phase close](P10.19-end-to-end-and-close.md) | P4.07, P10.13, P10.18 | M | Not started |

Side by side after the first five: P10.00, P10.01, P10.02, P10.04 and P10.05 need nothing from each other (there is no
P10.03: `ProjectFs.remove` is P6.07's). Then P10.06 and P10.07; P10.08 and
P10.09; P10.11 and P10.12; the screens P10.15 after P10.14.

## Names this phase fixes (the sub-plans and P11 use them)

- Contract file `ak-studio/packages/contract/src/deploy.ts`; service `DeployService` in
  `ak-studio/packages/runtime/src/deploy/DeployService.ts`; renderer feature `deploy` (exists as a stub from P1b);
  its keys `deployKeys`.
- `DeployTargetId`: `"aws.containerized"` (P11.01 widens the enum to its five ids).
- Operations, all with `projectId` and made with `pnpm new:operation deploy <name> --shape ... --project`:
  queries `deploy.targets`, `deploy.state`, `deploy.variables`, `deploy.changes`; commands `deploy.chooseTarget`,
  `deploy.saveVariables`, `deploy.changeTarget`; jobs `deploy.checkPrerequisites`, `deploy.backendCreate`,
  `deploy.useLocalState`, `deploy.plan`, `deploy.apply`, `deploy.destroy`.
- The scope and the architecture note call the backend job `deploy.backend.create`. The generator makes
  `<feature>.<camelCase>` names, so it is `deploy.backendCreate` here, and P11's sub-plans use this name.

## Carried in

| Item | From | Taken by |
|---|---|---|
| `stopCaution` on job definitions, first needed by `terraform apply` (P2's progress card can show it; no P2 job carries one) | P2 results, P4-P12.md P10 | P10.01 (mechanism), P10.10 (`deploy.apply`), P10.11 (`deploy.destroy`) |
| Windows `.cmd` tools (`az`, `gcloud`) are found but cannot be started without a shell (`cmd.exe /d /s /c`), an exception to "never a shell string" that needs the owner's approval | P2 results, P4-P12.md P10 | P10.02, behind the owner's ruling. The AWS target does not need it (`aws.exe`); P11 does |
| An app-level interrupted-job notice (P1b shows it on the owning screen only) | P1b final review, P4-P12.md P10 | P10.13 (replaces the mount P8 leaves on a real owner's screen) |
| State holds secrets: remote backend encrypted, `.gitignore` covers `*.tfstate`; the Azure and Google Cloud backends are checked | P4-P12.md P10 | AWS: P10.06 (`.gitignore`), P10.08 (encrypted S3). Azure and Google Cloud: P11.02 |
| `ProjectFs` has no remove, which "change target" (replace the files in `deploy/`) needs | found while planning P10 | P6.07 adds it (earlier in build order); P10.10 and P10.11 use it |

## Open decisions kept visible

Each is stated as "Owner decision needed: <question>, default <default>" in the sub-plan that hits it, and the
default is used until the owner answers.

| Decision | Default | Where |
|---|---|---|
| The first target | AWS containerized (the brief's fixture) | P10.04 |
| How the state bucket is named, and whether one bucket serves several projects in one account | `<prefix>-tfstate-<account id>-<region>`, one bucket per account and region shared by projects, state key `<prefix>/terraform.tfstate` | P10.08 |
| Whether a smoke test of the deployed endpoint belongs here | No; the Done screen shows the URL and a ready-made curl request | P10.17 |
| What a person types to confirm apply (the brief draws a checkbox and "Apply"; PRD principle 3 says "naming the cloud account") | `confirm-by-name`: type the account id, for the backend, apply and destroy alike | P10.00, P10.10 |
| The Windows `.cmd` exception | Approved in the narrow form of P10.02 (only `az` and `gcloud`, resolved from PATH, arguments checked); nothing in P10.02 merges before the ruling is recorded | P10.02 |
| Whether deploy history is committed | No: `.akstudio/deploy-history.json` is git-ignored (it holds the account id) | P10.10 |
| A parser for `variables.tf` | Hand-written, no new dependency | P10.06 |
| Where the app-level interrupted notice shows | A new shell slot `shellNotice` under the banner, not a second owner of `shellBanner` | P10.00, P10.13 |

## Phase close

The last sub-plan, P10.19, writes the `## Results` section at the end of this README (`P4-P12.md` stays the scope and
is not edited): unit, story, visual and
end-to-end counts, the decisions taken in each sub-plan, and what the owner still has to rule on. A short phase
review then checks it against the scope.
