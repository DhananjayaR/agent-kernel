# Owner decisions in the P3 to P12 sub-plans

Every "Owner decision needed" line in the sub-plans, in build order, collected on 1 December 2026. Each sub-plan
uses the default until the owner rules; a ruling is written into the sub-plan (and the README decision log) in
its own small pull request. Generated from the sub-plans: when one changes, the sub-plan wins.

| Phase | Decision and default | Sub-plans |
|---|---|---|
| P3 | import or static introspection as the primary path (README open decision 5). Default: import first, static as the fallback that feeds the cannot-read state (P3. | [P3.05](P3/P3.05-helper-graph-by-import.md), [P3.06](P3/P3.06-helper-static-fallback.md) |
| P3 | import or static as the primary path (README open decision 5). Default: import first, then static, as below. | [P3.07](P3/P3.07-graph-service.md) |
| P3 | (settled by P3.00 row (a) before this starts): how tab state survives a switch. Default: one kept panel per tab. | [P3.11](P3/P3.11-builder-shell.md) |
| P3 | (README open decision 1c, settled by P3.00 row (b) before this starts): the canvas Tab order. Default: the graph is one tab stop; arrows move between connected nodes; Enter opens the inspector; Escape clears the selection; `edgesFocusable={false}`, with each node's edges listed in its inspector. | [P3.13](P3/P3.13-canvas-selection-and-inspector.md) |
| P3 | how P4 checks a field when the schema is known only at run time (the app's CSP refuses Ajv's runtime compile, so no precompiled validator can exist for the installed version). Default: P4 validates through OAK (the helper's config check, on save), and `SchemaForm` checks only types and required fields itself; this sub-plan makes `validate` optional to keep that open. | [P3.15](P3/P3.15-schema-form-read-only.md) |
| P3 | what the file sync count counts and when it clears. Default: while the Studio reads changes (a version resolve as today, or, new here, a graph read), the item says "{n} changes from outside the app", `n` being the distinct files in the batches since that reading began; when it ends the item returns to "Files in sync". | [P3.18](P3/P3.18-problems-panel.md) |
| P6 | the lowest supported Claude Code version, default `2. | [P6.03](P6/P6.03-agent-status.md) |
| P6 | whether an API-key route ships beside the subscription route, default no: the Studio has no key field; when the user's own environment holds `ANTHROPIC_API_KEY` Claude Code uses it, and the status says so (`credentialSource: "apiKey"`), so a user is not billed on a key by surprise. | [P6.03](P6/P6.03-agent-status.md) |
| P6 | whether the per-project agent settings are committed with the project, and whether a committed allow-list is confirmed before use. Default: committed (`. | [P6.04](P6/P6.04-agent-settings-and-allow-list.md) |
| P6 | (a gate, not a default): Anthropic's confirmation that a third-party app may drive the user's signed-in Claude Code, and the Commercial Terms agreement ([open decisions 1e and 7](. | [P6.06](P6/P6.06-claude-adapter.md) |
| P7 | which layout options to approve for the rule views (the note recommends one per question, the owner answers "yes" or names another). Default: the recommendations in the note. | [P7.00](P7/P7.00-design-gate.md) |
| P7 | the rule file format, and whether rules also appear as comments in the code they govern. Default: one JSON file `. | [P7.01](P7/P7.01-rule-file-format.md) |
| P7 | the issue number for the new spec folder. Default: open one issue, "Add `ak rules check` to verify business rules", at the start of this sub-plan and use its number; #950 stays the Studio's. | [P7.03](P7/P7.03-ak-rules-check-spec.md) |
| P7 | which OAK release adds `ak rules check`. Default: unknown until released; the catalog entry `cli. | [P7.05](P7/P7.05-rules-check-job.md) |
| P7 | how a new rule gets its category. Default: the Studio guesses it from the words (a keyword map, below), shows it on the card, and tells the agent to correct it when wrong; the person can change it by asking the agent. | [P7.13](P7/P7.13-add-and-implement.md) |
| P4 | what "Describe a project" on Welcome does with no project open (the drawer needs a folder to run in), default: it asks for the name and location (the wizard's Folder step), creates the Blank project, opens it and then opens the drawer with the text. | [P4.00](P4/P4.00-design-gate.md) |
| P4 | how many wizard steps, default: four, with the OAK version select on the Folder step. | [P4.00](P4/P4.00-design-gate.md) |
| P4 | how the Settings page is reached. The default is P6's (P6. | [P4.00](P4/P4.00-design-gate.md) |
| P4 | put the flag on `kernel.version` or on `project.status`, default: `kernel. | [P4.01](P4/P4.01-read-only-state.md) |
| P4 | keep unknown keys, or version the file, default: keep unknown keys verbatim and write them back (no `version` field). | [P4.02](P4/P4.02-preferences.md) |
| P4 | how a form shows an invalid value before save, default: under the field on blur, Save disabled until every field is valid, then the kernel's issues under their fields with a banner counting them. | [P4.05](P4/P4.05-config-edit.md) |
| P4 | are templates Studio-owned or moved into `ak-py` as files both the bundled `ak-init` skill and the Studio read, default: Studio-owned, in `packages/runtime/src/scaffold/templates/`, with reference projects in `ak-studio/fixtures/templates/`, reviewed by a person against `ak-init`'s snippets when added or changed (the architecture's rule 1). | [P4.08](P4/P4.08-template-engine.md) |
| P4 | should new projects get an `AGENTS.md` that points to the OAK skills, default: no (the skills install into `. | [P4.08](P4/P4.08-template-engine.md) |
| P4 | which frameworks each starter supports, default: Support triage with `openai` only, Research crew with `crewai` only, Slack assistant with `openai`, `langgraph` and `adk`. | [P4.10](P4/P4.10-starter-templates.md) |
| P4 | where the list of OAK versions comes from (the app makes no network calls of its own), default: `RELEASED_VERSIONS` in `packages/kernel-catalog/src/entries. | [P4.11](P4/P4.11-scaffold-queries.md) |
| P4 | how many wizard steps, default: four (Folder, Framework, Provider, Starting point) with the OAK version select on the Folder step. | [P4.13](P4/P4.13-wizard-folder-step.md) |
| P4 | how the version choice explains what a newer version adds, default: one line under the select, the catalog's `note` for the chosen version, nothing when it has none. | [P4.13](P4/P4.13-wizard-folder-step.md) |
| P4 | whether the framework cards show each framework's real logo, default: no logos (they need the vendors' permission and assets in `branding/`); the framework's name is the mark. | [P4.14](P4/P4.14-wizard-framework-template.md) |
| P4 | local model providers (Ollama, LM Studio, LiteLLM) in the list, default: no. | [P4.15](P4/P4.15-wizard-provider.md) |
| P4 | whether the key is typed in the wizard or only in Settings, default: typed here, stored after the project opens. | [P4.15](P4/P4.15-wizard-provider.md) |
| P4 | what the wizard shows while the environment is created (it can take minutes), default: the five rows of brief 03 with the running row open on its streaming output, the elapsed time and "Stop". | [P4.16](P4/P4.16-wizard-creating.md) |
| P4 | what "Describe a project" (and "Describe it with AI" on a step) does with no project open, default: ask for a short description, create the Blank project (OpenAI Agents SDK, OpenAI) in the name and location of the Folder step, open it, then open P6's drawer with the description as the first message. | [P4.17](P4/P4.17-welcome-entry-points.md) |
| P4 | how Settings is reached. The default is P6's (P6. | [P4.18](P4/P4.18-settings-toolchain.md) |
| P4 | what usage data sends, default: nothing in Phase 1. | [P4.22](P4/P4.22-settings-general.md) |
| P5 | how an edit made on the canvas and an edit made on disk at the same moment are reconciled, default: the edit is not applied, the canvas shows the changed-on-disk banner, and the person's inspector draft is kept to apply again. | [P5.00](P5/P5.00-design-gate-edit-mode.md) |
| P5 | what happens when a canvas edit cannot be written by a template, default: the edit is refused with the reason, and the node's menu and the banner offer "Ask Claude Code to do it" (P6. | [P5.00](P5/P5.00-design-gate-edit-mode.md) |
| P5 | " questions above are rows in the sign-off table, each with its default. | [P5.00](P5/P5.00-design-gate-edit-mode.md) |
| P5 | draw them as nodes, default: no (it needs new helper output), they are edited in the Config tab. | [P5.01](P5/P5.01-edit-contract-and-palette.md) |
| P5 | what the canvas does with an agent whose code it did not write, default: a node is editable only when the template regenerates its code exactly ("template-owned"); any other node is refused with `notTemplateOwned` and handed to the coding agent or the editor. | [P5.04](P5/P5.04-python-edits-openai-agent-tool.md) |
| P5 | whether edit mode is a toggle, default (the brief): none; the canvas is editable whenever the project is not read-only. | [P5.06](P5/P5.06-edit-mode-and-palette-ui.md) |
| P5 | when an inspector field saves, default: single-line fields on Enter or blur, instructions and other multi-line fields on an explicit "Apply" (Ctrl+Enter), and an unsaved field guards navigation. | [P5.07](P5/P5.07-editable-inspector.md) |
| P5 | how an edit and a change on disk at the same moment are reconciled, default (the one P5. | [P5.09](P5/P5.09-undo-redo-ui-and-disk-conflict.md) |
| P5 | whether to add handoff templates for frameworks that have a native construct (Google ADK `sub_agents`, smolagents `managed_agents`), default: not in P5; the edge is refused and handed to the coding agent. | [P5.10](P5/P5.10-templates-langgraph-adk.md), [P5.11](P5/P5.11-templates-crewai-pydanticai.md), [P5.12](P5/P5.12-templates-smolagents-claude-maf.md) |
| P5 | " line that was answered by its default); anything in the P5 section of `P4-P12. | [P5.13](P5/P5.13-end-to-end-and-close.md) |
| P8 | chat and trace side by side or stacked, default side by side in two equal columns. | [P8.00](P8/P8.00-design-gate.md) |
| P8 | what the trace shows for a framework with no span detail, default a plain statement plus the run-level timing taken from the stream. | [P8.00](P8/P8.00-design-gate.md) |
| P8 | how a test runs as a named caller. Default: it does not in P8; every call is the anonymous principal (a `static` identity principal is a later change). | [P8.04](P8/P8.04-chat-agents-and-exchange.md) |
| P8 | whether the Test column uses AG-UI events. Default: no, it uses the REST and SSE interface a deployed project exposes. | [P8.04](P8/P8.04-chat-agents-and-exchange.md) |
| P8 | chat and trace side by side or stacked. Default: side by side, two equal columns. | [P8.07](P8/P8.07-test-trace-test-column.md) |
| P8 | where the model price table comes from and how it is kept current. Default: a table in the app (`packages/runtime/src/trace/prices. | [P8.09](P8/P8.09-trace-service.md) |
| P8 | what the trace shows for a framework with no span detail. Default: the statement "This run has no span detail" with the reason, plus the run-level timing and the steps taken from the stream. | [P8.11](P8/P8.11-test-trace-trace-column.md) |
| P8 | whether every skill's sample task is rerun after repointing. Default: no. | [P8.14](P8/P8.14-removing-about-delete.md) |
| P9 | does comparison add a "tradeoff" class beside regression, improvement and unchanged (as Braintrust does)? Default: no; three classes, decided by whether a case's outcome changed. | [P9.00](P9/P9.00-design-gate.md) |
| P9 | does P9 add a "guardrail fired" marker, a canned red-team scenario pack or a Promptfoo export of saved scenarios? Default: none of them in Phase 1; each is listed under "After Release 1" notes. | [P9.00](P9/P9.00-design-gate.md) |
| P9 | CI systems other than GitHub Actions? Default: GitHub Actions only. | [P9.00](P9/P9.00-design-gate.md) |
| P9 | what does the undrawn `Builder-TestTrace-Compare` (brief 07: the Trace column showing two runs' span trees with a delta per row) show, given the scope says comparison reads only from `.akstudio/runs/`, which holds test results and no spans? Default: compare is the per-case `RunCompare` of the History artboard (regressions, improvements, unchanged); there is no span-tree comparison in P9. | [P9.00](P9/P9.00-design-gate.md) |
| P10 | what a person types to confirm `terraform apply`. The brief draws a checkbox "I have reviewed the plan" and an "Apply" button; PRD principle 3 says the confirmation names the cloud account. Default: `confirm-by-name`, the person types the account id, for the state backend, apply and destroy alike (the checkbox is dropped; the plan stays visible above the question). | [P10.00](P10/P10.00-design-gate.md) |
| P10 | does the tab show all five target cards on first deploy, or only the targets that work? Default: only the targets that work (P10: AWS containerized; P11 adds the rest). | [P10.00](P10/P10.00-design-gate.md) |
| P10 | where does the app-level notice for an interrupted deploy show? Default: a new shell slot `shellNotice`, filled by the Deploy feature, directly under the shell banner (the banner slot has one owner, Status). | [P10.00](P10/P10.00-design-gate.md) |
| P10 | approve the exception? Default: approved in exactly this form: only a tool that the launcher resolved on the PATH (never an absolute path or a path inside the project), only the names in `CMD_SHIM_TOOLS` (`az`, `gcloud`), and an argument that contains a `cmd. | [P10.02](P10/P10.02-windows-cmd-launch.md) |
| P10 | which target is first? Default: AWS containerized (`aws. | [P10.04](P10/P10.04-deploy-contract-and-state.md) |
| P10 | how is `deploy/variables.tf` parsed? Default: a small hand-written reader of `variable "name" { . | [P10.06](P10/P10.06-deploy-files-and-variables.md) |
| P10 | how is the state bucket named, and does one bucket serve several projects in an account? Default: one bucket per account and region, `<prefix>-tfstate-<account id>-<region>` where `prefix` is the project's Terraform `prefix` variable, shared by the projects that use the same prefix; the state key is `<prefix>/terraform. | [P10.08](P10/P10.08-state-backend.md) |
| P10 | what a person types to confirm apply. Default: the AWS account id (`confirm-by-name`), as for the state backend (the brief draws a checkbox; P10. | [P10.10](P10/P10.10-apply-and-outputs.md) |
| P10 | what a person types to confirm destroy. The brief draws "type the project name"; PRD principle 3 says the confirmation names the cloud account. Default: the AWS account id, as for the backend and the apply (P10. | [P10.11](P10/P10.11-destroy-and-change-target.md) |
| P10 | where does the notice show? Default: a new shell slot `shellNotice`, stacked directly under `shellBanner` (the banner slot has one owner, Status). | [P10.13](P10/P10.13-interrupted-notice.md) |
| P10 | does the deploy tab run a smoke test of the endpoint? Default: no. | [P10.17](P10/P10.17-screen-apply.md) |
| P11 | how the state bucket is named and whether one bucket serves several projects in the same account. The default is P10. | [P11.02](P11/P11.02-azure-gcp-state-backends.md) |
| P11 | how the Lambda is packaged. Default: `Image` (a container image built and pushed by Terraform; every OAK example uses it and it needs no zip step), so Docker is required. | [P11.03](P11/P11.03-aws-serverless.md) |
| P11 | a small smoke test of the deployed endpoint. The default is P10. | [P11.07](P11/P11.07-all-targets-and-close.md) |
| P12 | sign off the shell layout and the 1000 px minimum window width. The default is P3. | [P12.00](P12/P12.00-design-gate-about-and-layout.md) |
| P12 | how the app learns of a newer Studio, default a manual route: About holds an "Updates" row whose button opens the releases page in the person's browser through `app. | [P12.00](P12/P12.00-design-gate-about-and-layout.md) |
| P12 | do Windows and macOS run on every pull request, or only on pushes to `develop` and manual runs, default every pull request that touches `ak-studio/**` (macOS minutes cost most; the owner may move macOS to `develop` only later by one `if:` line). | [P12.01](P12/P12.01-ci-on-windows-and-macos.md) |
| P12 | may the launcher run a `.cmd` shim through `cmd.exe` (an exception to "never a shell string"). The default is P10. | [P12.03](P12/P12.03-windows-cmd-tools-and-macos-login-path.md) |
| P12 | the final product name, default keep "Open Agent Kernel Studio" in titles and "OAK Studio" in the compact interface (open decision 3). | [P12.05](P12/P12.05-name-identifier-licence-and-version.md) |
| P12 | the app identifier, default keep `ai. | [P12.05](P12/P12.05-name-identifier-licence-and-version.md) |
| P12 | the licence (open decision 9), default Apache-2. | [P12.05](P12/P12.05-name-identifier-licence-and-version.md) |
| P12 | the version scheme, default semantic versioning for the Studio, starting at `1. | [P12.05](P12/P12.05-name-identifier-licence-and-version.md) |
| P12 | how the app learns of a newer Studio, default the manual route (the row opens the releases page through `app. | [P12.07](P12/P12.07-about-and-update-notice.md) |
| P12 | the signing identities. Default: macOS Developer ID Application certificate with notarisation (Apple Developer Program, an app-specific password or an App Store Connect API key); Windows through Azure Trusted Signing (a code-signing account and certificate profile in Azure), because it needs no hardware token in CI; Linux AppImage unsigned, with a `SHA256SUMS. | [P12.08](P12/P12.08-signing-and-installer-workflow.md) |
| P12 | installer formats, default NSIS `. | [P12.08](P12/P12.08-signing-and-installer-workflow.md) |
| P12 | auto-update, default none (see P12. | [P12.08](P12/P12.08-signing-and-installer-workflow.md) |
| P12 | which cloud target the acceptance run deploys to (open decision 8), default P10. | [P12.10](P12/P12.10-acceptance-run-and-phase-close.md) |
