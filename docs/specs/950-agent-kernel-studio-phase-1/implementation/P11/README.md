# P11 · The remaining targets

Scope: [P11 in P4-P12.md](../P4-P12.md#p11--the-remaining-targets). Read also the P10 section there (P11 repeats
P10's deploy flow for the other targets), [08-builder-deploy.md](../../08-builder-deploy.md) and
[#957](../../../957-retire-azure-functions/design.md) (Azure Functions is retired).

**Outcome.** Every Terraform target the project's OAK version supports can be deployed, redeployed and destroyed from
the Deploy tab: AWS serverless, Azure Container Apps, Google Cloud Run serverless (scale to zero) and Google Cloud
Run containerized, beside the first target P10 built (default: AWS containerized). Each target brings its own
generated files, packaging, prerequisite checks, "Configuration fits the target" rules, variables, remote state
backend and outputs. No new screen: the P10 Deploy tab shows them.

**Design gate.** None: the phase has no new screens, so there is no `.00` sub-plan. The target cards, the state
backend step and the prerequisites already follow the P10 artboards; stories that gain a target are covered in
P11.07 and walked against the checklist in `ak-studio-design-gate` there.

```mermaid
flowchart LR
  P10[P10 merged] --> A[P11.01 Target registry]
  A --> B[P11.02 Azure and Google state backends]
  A --> C[P11.03 AWS serverless]
  A --> D[P11.04 Azure Container Apps]
  B --> D
  A --> E[P11.05 Google Cloud Run containerized]
  B --> E
  E --> F[P11.06 Google Cloud Run serverless]
  C --> G[P11.07 All targets and close]
  D --> G
  F --> G
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P11.01 | [Target registry and per-target rules](P11.01-target-registry.md) | P10.04, P10.06, P10.07, P10.09, P10.11, P10.15 | S | Not started |
| P11.02 | [Azure and Google Cloud state backends](P11.02-azure-gcp-state-backends.md) | P10.07, P10.08, P11.01 | M | Not started |
| P11.03 | [AWS serverless](P11.03-aws-serverless.md) | P10.04, P10.07, P10.08, P10.09, P10.10, P11.01 | L | Not started |
| P11.04 | [Azure Container Apps](P11.04-azure-containerized.md) | P10.02, P10.04, P10.07, P10.09, P10.10, P11.01, P11.02 | M | Not started |
| P11.05 | [Google Cloud Run containerized](P11.05-gcp-containerized.md) | P10.02, P10.04, P10.07, P10.09, P11.01, P11.02 | M | Not started |
| P11.06 | [Google Cloud Run serverless](P11.06-gcp-serverless.md) | P11.05 | S | Not started |
| P11.07 | [All targets together and phase close](P11.07-all-targets-and-close.md) | P10.05, P10.06, P10.15, P10.18, P10.19, P11.03, P11.04, P11.06 | M | Not started |

P11.02, P11.03 can run side by side after P11.01; P11.04 and P11.05 after P11.02.

## Carried in

| Item | From | Taken by |
|---|---|---|
| Which deploy targets exist for a project's version, and the Terraform module version that matches its OAK version | P2 (`P2-project-and-kernel-version.md`, line "P10, P11") | P11.01 |
| The kernel catalog title of `deploy.gcp.serverless` reads "GCP Cloud Functions (serverless)" but the module deploys Cloud Run (stale in `kernel-catalog`) | found while planning P11 | P11.01 |
| State holds secrets: check that the Azure and Google Cloud backends are encrypted, `.gitignore` covers `*.tfstate` | P10 scope | P11.02 (backends), P11.07 (`.gitignore` for each target) |
| `az` and `gcloud` are `.cmd` shims on Windows; a spawn without a shell cannot run them (needs the owner's ruling) | P10.02 | P11.04 and P11.05 step 0 check P10.02's ruling and use `planCmdLaunch`; P11.07 documents the Windows run only if the owner approved it |
| Docker needed by both containerized targets and Google Cloud serverless; AWS serverless only when packaged as an image | P4-P12.md P11 note | P11.01 (rule), P11.03 (the AWS package choice) |
| `deploy.apply` and `deploy.destroy` jobs with `stopCaution`, interrupted-job notice | P10 scope | Used as built by P10; P11 adds no job kind: every target's backend is created by the same `deploy.backendCreate` |

## Open decisions kept visible

- **Owner decision needed: AWS serverless package type** (P11.03), default `Image` (Docker required, as P11.03
  says); `LocalZip` (no Docker) is not built in P11.
- **Owner decision needed: state bucket naming and one bucket for several projects** (P10.08's question;
  P11.02 applies its default to Azure and Google Cloud), default one bucket (or storage account) per cloud account or
  project, with the Studio project's `prefix` in the state key.
- **Owner decision needed: smoke test of the deployed endpoint** (P10.17's question; P11.07 only reuses the
  answer), default none.

## Phase close

P11.07 writes the `## Results` section at the end of this README (`P4-P12.md` stays the scope and is not edited), with the unit, story and e2e counts, the
decisions taken in each sub-plan, and what the owner still has to rule on. A short phase review then checks the
Results against the phase scope.
