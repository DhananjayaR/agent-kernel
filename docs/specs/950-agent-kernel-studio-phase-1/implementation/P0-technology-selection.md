# P0 · Technology selection

| | |
|---|---|
| Status | In review: four spikes ran on Linux; the decision record is drafted and waits for owner review. Windows and macOS are deferred by the owner (23 November 2026). Spike S5 (coding agent) added the same day; its design changed on 24 November 2026 to the user's own signed-in Claude Code; the mechanics ran, but no turn ran on a subscription (the spike machine's sign-in had expired) |
| Business aspect | None visible to users. Decides what the Studio is built with, so every later phase builds on proven choices. |
| PRD milestone | Before milestone 1 |
| Depends on | Nothing |
| Unlocks | P1a |
| Screens | None. The spikes build throwaway screens only. |
| Evidence | [research/technology/tech-stack-evaluation.md](../research/technology/tech-stack-evaluation.md); spike notes [S1](../research/technology/spike-s1-components.md), [S2](../research/technology/spike-s2-build.md), [S3](../research/technology/spike-s3-bridge.md), [S4](../research/technology/spike-s4-canvas-code.md), [S5](../research/technology/spike-s5-coding-agent.md) |
| Execution plan | [P0-plan.md](P0-plan.md): task-by-task steps for the spikes |

## Outcome

A decision record for every part of the stack, each backed by a spike. The target was Windows, macOS and Linux; the owner deferred Windows and macOS on
23 November 2026, so the evidence is from Linux.
Spike code is throwaway and is not carried into P1a.

**Where it stands.** The spikes ran on Linux (WSL2) only. The spike branch was never pushed and the CI
workflow never ran, so every Windows and macOS item is "Deferred — Linux only for now". The record
below is a draft for owner review. See [Exit criteria](#exit-criteria) for what is open.

## What the choices are judged against

| # | Constraint |
|---|---|
| C1 | Themes fully to the Open Agent Kernel (OAK) look: tokens, rectangular buttons, inputs and tags at the 8 px control radius (branding change, 25 Nov 2026; this replaces "pill buttons and tags"), dark and light. Floating layers are solid, as in Spectrum 2 (decided 23 Nov 2026; this replaces "glass floating layers") |
| C2 | Covers a dense desktop UI: tree, virtualised table, combobox, menus, context menu, command palette, resizable panels, tabs, toasts, drag and drop |
| C3 | Accessible by default |
| C4 | The renderer runs in a plain browser, with no Electron-only API |
| C5 | Builds and runs on Windows, macOS and Linux |
| C6 | A developer builds and runs it locally with one command |
| C7 | Streams well, with cancel |
| C8 | Low maintenance risk |

## Decisions to make

"Provisional" is the desk-research recommendation. It becomes a decision only when its spike passes.
**Decided** rows were settled by the project owner on 23 November 2026; their spikes now only confirm the
setup works and pin versions.

| # | Decision | Candidates | Provisional | Spike |
|---|---|---|---|---|
| D1 | Component library | React Spectrum (v3, Spectrum 2); React Aria Components; shadcn/ui on React Aria, Base UI or Radix | **Decided: shadcn/ui.** Its primitive base is still provisional: React Aria | S1 |
| D2 | Styling | Tailwind CSS 4; plain CSS modules | **Decided: Tailwind CSS 4** (it comes with shadcn/ui), tokens in `@theme` | S1 |
| D3 | Bundler and development loop | electron-vite (Vite 8); Rsbuild and Rspack with own glue; Electron Forge with Vite | **Decided: Vite.** Through electron-vite, provisionally; Electron Forge's Vite plugin is the fallback | S2 |
| D4 | Packaging | electron-builder; Electron Forge makers | electron-builder | S2 |
| D5 | Typed bridge | Own zod contract with a `Transport` interface; oRPC; tRPC | **Decided (owner, 23 Nov 2026):** in-house contract, not oRPC | S3 |
| D6 | Canvas | React Flow 13 or 12; others | React Flow with dagre | S4 |
| D7 | Code viewer | CodeMirror 6; Monaco | CodeMirror 6 | S4 |
| D8 | State, data, routing | Zustand, TanStack Query, TanStack Router; alternatives | As listed | S3 |
| D9 | Tests and design review | Vitest, Playwright, Storybook | As listed | S2 |
| D10 | Workspace and tooling | pnpm, Biome, TypeScript 7 or 6 | pnpm, Biome, TypeScript 7 | S2 |
| D11 | Electron version policy | Latest stable; how often to upgrade | Latest stable at P1a start, upgrade each Electron major | S2 |
| D12 | Forms and client-side validation | React Hook Form or TanStack Form; a JSON-schema validator (Ajv) or schemas converted to zod | **Decided (owner, 23 Nov 2026):** React Hook Form with strict Ajv, precompiled, because config forms are generated from the kernel's JSON schema | S1 |
| D13 | Architecture checks | dependency-cruiser; Biome plugins or scripts for custom checks | dependency-cruiser plus small scripts | S2 |
| D14 | Coding agent | Claude Agent SDK in the main process; the Claude Code CLI's streaming mode; the Agent Client Protocol | Claude Agent SDK driving the user's own installed, signed-in Claude Code; the Studio holds no credential | S5 |

### D1 and D2: the component library, in short

- **React Spectrum itself is ruled out by C1.** Both Spectrum v3 and Spectrum 2 carry Adobe's look, and
  Spectrum 2's own documentation sends custom design systems to React Aria Components.
- **React Aria Components**, Adobe's unstyled layer under Spectrum, meets C1, C2 and C3.
- **Decided: shadcn/ui, with Tailwind.** The code is copied into the repository and owned, so it takes the
  OAK look fully.
- **Decided: the basic style resembles React Spectrum (Spectrum 2).** The shadcn/ui components are restyled
  to Spectrum 2's control sizes, density, shapes, state styling and spacing, with OAK's colours and fonts.
  Adobe's icons, fonts and brand colours are not used. Since the branding change of 25 Nov 2026, the brand
  sets the shape of buttons, inputs and tags (rectangular, 8 px radius) and the icon set (Tabler outline).
- This strengthens the case for the React Aria base: React Aria is the behaviour layer under Spectrum, so the
  Studio's components would behave like Spectrum's as well as look like them.
- **Primitive base: React Aria, confirmed by spike S1 on Linux, pending owner review.** shadcn/ui offers
  Base UI (its default), Radix and React Aria. React Aria brings the tree, the virtualised table and drag and
  drop under one accessibility model. S1 needed only two other libraries (the splitter and toasts), within the
  limit of two, so the Base UI fallback was not needed.

### D3: the bundler, in short

- **Decided: Vite.** Rspack and Rsbuild are mature bundlers, but there is no supported Electron path for
  them and the community plugins are stale, so Rspack is dropped.
- electron-vite gives one config for main, preload and renderer, with hot reload for all three. It has one
  maintainer; Electron Forge's Vite plugin is the fallback if spike S2 finds a blocker.

## Spikes

Each spike is time-boxed, has pass criteria written before it starts, and ends with a short note added to
`research/technology/`. Run on all three operating systems where marked.

### S1 · Components and theming (D1, D2). Two to three days.

Build one throwaway screen in the OAK look.

- [ ] `shadcn init` with the React Aria base, Tailwind 4, tokens from `docs/src/css/custom.css` in `@theme`.
- [ ] Measure Spectrum 2's sizes, radii, spacing and state styling from its documentation and turn them into
      tokens.
- [ ] Restyle Button, Tag, Input, Popover and Dialog to resemble Spectrum 2, in dark and light. Build
      floating layers both solid (as Spectrum has them) and with glass, to compare. Decided 23 November 2026:
      solid.
- [ ] Side-by-side screenshots against the Spectrum 2 documentation.
- [ ] Build: a 5,000-row virtualised table, a tree with drag and drop, a combobox, a context menu, a command
      palette, resizable panels.
- [ ] Keyboard-only walk-through and a screen-reader check of each.
- [ ] List what the React Aria base lacks and how each gap is filled.
- [ ] Remove Tailwind's default colour palette in `@theme` and confirm shadcn/ui components still build on
      the design tokens alone.
- [ ] Render one form from a slice of the `AKConfig` JSON schema with the D12 candidates.

**Pass:** the components read as the same family as Spectrum 2 side by side; all components match the
tokens without overriding library internals; every component is
keyboard-operable; no more than two components need a second primitive library.
**If it fails:** repeat with shadcn/ui on Base UI plus TanStack Table and Virtual.

### S2 · Build, run and package (D3, D4, D9, D10, D11). Two days. All three operating systems.

Build a minimal app with electron-vite on Vite 8.

- [ ] Main, sandboxed preload and renderer build and start with one command.
- [ ] Renderer hot reload; main process restart on change.
- [ ] The same renderer served alone in a browser.
- [ ] Tailwind 4, Storybook, Vitest and one Playwright test run in the setup.
- [ ] electron-builder produces an unsigned installer on each operating system, in CI.
- [ ] Record: cold build time, hot reload time, and any tool that did not work on TypeScript 7.
- [ ] dependency-cruiser rejects a forbidden import between two workspace folders.

**Pass:** one command builds and runs on all three systems; CI is green on all three.
**If it fails:** repeat with Electron Forge and its Vite plugin.

### S3 · The bridge (D5, D8). Two days.

- [ ] Define one request and one stream in a shared contract.
- [ ] Main process: stream the output of a real child process.
- [ ] Renderer: subscribe, show the lines, cancel. The child process must stop.
- [ ] Run the same renderer code over a WebSocket transport from a browser.
- [ ] Try the same with oRPC.
- [ ] Apply the Electron security baseline (context isolation, sandbox, content security policy, custom
      protocol, sender validation) and confirm nothing breaks.

**Pass:** the renderer code is identical on both transports; cancel stops the process on all three systems;
a 10,000-line burst does not freeze the window.

### S4 · Canvas and code (D6, D7). Two days.

- [ ] React Flow: 300 custom nodes (the spike used the briefs' glass style; nodes are solid by default in the app, a judgment from S4), pan and zoom stay smooth; auto-layout runs off the
      main thread.
- [ ] Decide React Flow 13 or the 12 pin.
- [ ] CodeMirror: a 2,000-line Python file with highlighting, a side-by-side diff, YAML with inline errors from
      a JSON schema.

**Pass:** smooth interaction at 300 nodes; the editor matches the tokens; diff and YAML errors work.

### S5 · Coding agent (D14). Two days. Added 23 November 2026, revised 24 November 2026.

The owner's requirement: the Studio drives Claude to build apps and agents in the project. On 23 November
this was read as a key pasted into the Studio, and the first half below was built and run on that reading.
On 24 November the owner settled it: the user's machine already has Claude Code signed in with a
subscription, and the Studio uses that. The second half covers the settled design; its mechanics ran, a turn on a subscription did not.

**First half: the pasted-key design (superseded as a design; the results marked "carries over" still hold).**

Keyless part (needs no key):

- [x] The Claude Agent SDK's bundled executable starts from the Electron main process, in development and
      from the packaged app (asar is the risk: try `asarUnpack` and `pathToClaudeCodeExecutable`).
- [ ] (partly: the spike machine has no keyring, so only the in-memory path and a fake ran) The key is stored with Electron `safeStorage`, set by a write-only command, and never returned over the
      bridge. Record the storage backend on Linux.
- [x] The key reaches the agent only through the SDK's `env` option, with an isolated configuration
      directory, so a local Claude Code sign-in cannot stand in for it. A wrong key fails with an
      authentication error that maps to a `StudioError`.
- [x] One session on the bridge: start, prompt, streamed events, a permission request that waits for the
      user, interrupt, stop. Proven against a scripted fake of the SDK.

Carries over: the single adapter, the session and permission mapping, the authentication error shape, and
the finding that a project hook runs unprompted. Superseded: the key store, the write-only command, the
isolated environment, and bundling the executable.

**Second half: the user's own Claude Code.** Ran on 24 November 2026 with the owner's go-ahead. The spike
machine had no `claude` command (only the desktop app's copy, used through a spike-only override) and its
sign-in had expired, so the live-turn item did not run.

- [ ] (partly: found through `PATH` and an override; from a simulated launcher only "not installed" was seen, and the install-location lookup passed a stub test only) The adapter finds the user's `claude` executable and reads its version, in development and from the
      packaged app started from a desktop launcher (which does not get the terminal's `PATH`).
- [x] (same version only; reached `init` and the authentication error, no turn completed) The SDK drives that executable (`pathToClaudeCodeExecutable`), and installs without its own
      bundled one. If not, drive the executable's non-interactive mode directly.
- [x] ("ready" seen only with an API key, not a subscription) Status without a turn: not installed, not signed in, ready, and the credential source. The command
      comes from Claude Code's documentation.
- [ ] (**not run: the sign-in had expired**) A real turn on the sign-in streams; approve and deny both work; interrupt stops it; usage is reported;
      the agent reports a subscription source, not an API key.
- [x] With `ANTHROPIC_API_KEY` set in the environment, the Studio shows that the key, not the subscription,
      is in use.
- [ ] (partly: `/proc/<pid>/fd` sampled every 2 ms, inotify and a grep; no `strace`, so a short open could be missed) The Studio's process never reads a credential file or keychain entry (checked by tracing file opens).
- [x] (they load; they cannot yet load without also stopping the user's own hooks) Whether project settings load the files `ak skill install --assistant claude` writes
      (`.claude/commands`), and whether they can load without the project's hooks.

**Pass:** a turn runs on the user's own sign-in with no credential entered into, stored by or passed through
the Studio; permission requests map to the approval pattern; the packaged app can start the user's Claude
Code. Anthropic's confirmation that this use is allowed is not a P0 criterion: it gates P6.

## Decision record

Rows that changed from provisional, or that the owner decided, are copied to the README decision log. All spike evidence is from Linux (WSL2) only. Every
Windows and macOS item is **Deferred — Linux only for now**. Dates are the spike date. The choices of Vite and
shadcn/ui, and the Spectrum 2 style, were the owner's from the start (23 November 2026, before P0 ran).
D1a, D5 and D12 were approved by the owner after the spikes. Everything else, including versions and
details, is "Pending owner review".

| # | Decision | Chosen | Version pinned | Spike note | Date | Approved by |
|---|---|---|---|---|---|---|
| D1 | Component library | shadcn/ui on the React Aria base, restyled to resemble React Spectrum (Spectrum 2). shadcn/ui and the Spectrum 2 style were chosen by the owner earlier; the React Aria base is confirmed on Linux. We own `tree.tsx` (not in the shadcn registry) and a virtualised `table.tsx`. Two other libraries: splitter and toasts. **Icons:** Tabler outline icons replace lucide (branding change, 25 Nov 2026; the team's brief 00 and the brand name the same set). The swap landed in `ak-studio/` on 25 Nov 2026 (`4d7fcfec`): @tabler/icons-react 3.51.0 in `packages/ui` and `apps/renderer`; lucide-react 1.77.0 in the next column is the earlier pin | shadcn 4.23.0 (style `aria-nova`), react-aria-components 1.22.1, cn 0.5.2, class-variance-authority 0.7.1, lucide-react 1.77.0, react-resizable-panels 4.24.1, sonner 2.0.8. Added in P1a (recorded 25 Nov 2026; in the P1a plan's constraints, not in this record before): react 19.3.0, react-dom 19.3.0, @types/react 19.3.0 (Task 1); @types/react-dom 19.3.0 (Task 5; released 9 Sep 2026) | [S1](../research/technology/spike-s1-components.md) | 23 Nov 2026 | shadcn/ui and the Spectrum 2 style: Dhananjaya Rajasinghe (23 Nov 2026); versions and the React Aria base pending owner review |
| D1a | Floating layers (menus, popovers, drawers, modals, toasts) | **Solid, as in Spectrum 2, not glass.** Decided in P0. Matches the Spectrum 2 style reference. S1 also found the brief's light-mode glass fill gave 2.67:1 title contrast and needed its own fill | n/a | [S1](../research/technology/spike-s1-components.md) | 23 Nov 2026 | Dhananjaya Rajasinghe |
| D2 | Styling | Tailwind CSS 4, tokens in `@theme`, default colour palette removed, shadcn's semantic names mapped onto the OAK tokens. Needs a `cn` config kept in step with the tokens | tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, tw-animate-css 1.4.0, @fontsource-variable/archivo 5.3.0, @fontsource/jetbrains-mono 5.3.0. Added in P1a (recorded 25 Nov 2026): @fontsource-variable/inter 5.3.0 (Task 6; released 19 Jul 2026); @tailwindcss/vite 4.3.5 also in `apps/desktop` (Task 6, same version) | [S1](../research/technology/spike-s1-components.md) | 23 Nov 2026 | Tailwind CSS 4 (it comes with shadcn/ui): Dhananjaya Rajasinghe (23 Nov 2026); versions and details pending owner review |
| D3 | Bundler and development loop | Vite through electron-vite. No blocker on Linux; Electron Forge fallback not needed. Cold `electron-vite build` about 1.0 s, renderer hot reload about 58 ms, main restart about 131 ms. Windows and macOS: Deferred — Linux only for now | electron-vite 6.0.0, vite 8.3.8. Added in P1a (recorded 25 Nov 2026): @vitejs/plugin-react 6.3.0 (Task 5; released 9 Nov 2026) | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Vite: Dhananjaya Rajasinghe (23 Nov 2026); versions and electron-vite details pending owner review |
| D4 | Packaging | electron-builder. AppImage and deb built and the packaged app starts on Linux. NSIS and dmg installers: Deferred — Linux only for now. Installing from an installer: not done, needs a person. Signing is P12 | electron-builder 26.18.0 | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Pending owner review |
| D5 | Typed bridge | **The in-house zod contract with the `Transport` interface, not oRPC.** Reason from S3: the same renderer code runs over Electron IPC and WebSocket, and the in-house IPC checks the sender on every message; oRPC's Electron path has no sender check. oRPC 1.16.5 also streamed, aborted and ran over WebSocket, so the choice is on those grounds, not on a failed test. Keep `handlers.ts` transport-free | zod 4.6.7; ws 8.23.0 (development WebSocket server only). oRPC 1.16.5 tried, not adopted | [S3](../research/technology/spike-s3-bridge.md) | 23 Nov 2026 | Dhananjaya Rajasinghe |
| D6 | Canvas | React Flow 13 with dagre, layout in a worker. 13 passed; 12 not needed. Costs seen: 183 to 200 ms main-thread stall when 300 nodes mount; worst single frame 50 ms in the 300-node overview. Keyboard model open (see below) | @xyflow/react 13.0.2, @dagrejs/dagre 3.1.3 | [S4](../research/technology/spike-s4-canvas-code.md) | 23 Nov 2026 | Pending owner review |
| D7 | Code viewer | CodeMirror 6, with a read-only merge view for diffs and an Ajv + `yaml` lint source. Four defaults to set: `MergeView` `diffConfig.scanLimit`, a scrolling parent, `linter` `delay`, filtering `anyOf` noise. Cold open of the Code tab missed the 200 ms target (360 to 382 ms); preload on idle is untested | codemirror 6.0.2, @codemirror/view 6.43.15, @codemirror/state 6.7.6, @codemirror/language 6.13.1, @codemirror/lang-python 6.2.1, @codemirror/lang-yaml 6.1.3, @codemirror/merge 6.12.3, @codemirror/lint 6.9.8, @lezer/highlight 1.2.5, yaml 2.9.1 | [S4](../research/technology/spike-s4-canvas-code.md) | 23 Nov 2026 | Pending owner review |
| D8 | State, data, routing | Zustand, TanStack Query and TanStack Router, as listed. **No spike exercised them**; S3 found nothing against them | Pinned 24 Nov 2026 (P1a Task 1, releases at least two weeks old): `zustand@5.1.0`, `@tanstack/react-query@5.107.1`, `@tanstack/react-router@1.170.46` | [S3](../research/technology/spike-s3-bridge.md) | 23 Nov 2026 | Pending owner review |
| D9 | Tests and design review | Vitest, Playwright and Storybook. Storybook builds with the Tailwind 4 tokens by importing `app.css`. Only vitest and one Electron smoke test are in the CI workflow; the 35-test Playwright suite is not (Linux-only `pgrep`, timing budgets) | vitest 5.1.1, @playwright/test 1.65.1, storybook 10.6.8, @storybook/react-vite 10.6.8. Added in P1a (Task 6, recorded 25 Nov 2026), each the same release as a version above: @storybook/addon-a11y 10.6.8 and @storybook/addon-vitest 10.6.8 (released 20 Nov 2026), @vitest/browser 5.1.1 and @vitest/browser-playwright 5.1.1 (18 Nov 2026), playwright 1.65.1 (13 Nov 2026) | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Pending owner review |
| D10 | Workspace and tooling | pnpm, Biome, TypeScript 7. ESLint is dropped: typescript-eslint 8.73.0 refuses TypeScript 7.0 (issue typescript-eslint#10940). Biome checked all TS and TSX files; its config is not tuned yet | pnpm 12.4.1, @biomejs/biome 2.6.8, typescript 7.0.2, Node 24.22.1. Added in P1a (recorded 25 Nov 2026): @types/node 24.19.2 (Task 1; released 9 Oct 2026) | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Pending owner review |
| D11 | Electron version policy | Provisional policy stands (latest stable at P1a start, upgrade each major). No spike tested a policy; the spikes only ran on one version | electron 45.4.1 (version the spikes ran on) | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Pending owner review |
| D12 | Forms and validation | **Strict validation.** React Hook Form with Ajv, `coerceTypes` off, so a string `"30"` for an integer `ttl` is rejected, in forms and in the YAML editor. Validators stay precompiled with Ajv standalone, because the renderer CSP blocks runtime compile. Generic rendering from the JSON schema plus a per-field override map (Optional sections, enum-like strings). Consequences: the spike validator was generated with `coerceTypes: true`, so it is regenerated; integer form fields convert to numbers on change themselves. Not checked: whether the kernel's own loader coerces | react-hook-form 7.92.0, ajv 8.20.0 (`ajv/dist/2020` and standalone), yaml 2.9.1 | [S1](../research/technology/spike-s1-components.md), [S4](../research/technology/spike-s4-canvas-code.md) | 23 Nov 2026 | Dhananjaya Rajasinghe |
| D13 | Architecture checks | dependency-cruiser with the swc parser, plus a self-test as a CI step. **Hazard:** under TypeScript 7, if `@swc/core` is absent, dependency-cruiser passes silently ("1 modules, 0 dependencies") and CI stays green. `pnpm depcruise:selftest` runs the rules on a fixture and fails if the violation is not caught. Revisit at TypeScript 7.1 | dependency-cruiser 18.9.0, @swc/core 1.16.22 | [S2](../research/technology/spike-s2-build.md) | 23 Nov 2026 | Pending owner review |
| D14 | Coding agent | **Revised 24 Nov 2026.** Owner's decision: use the subscription of the Claude Code already on the user's machine. The Studio runs the user's own installed, signed-in Claude Code (normally a subscription) through the Claude Agent SDK, behind one adapter in the main process. The Studio holds no credential, shows no login and does not ship the executable. **Ran on Linux:** the SDK against an external Claude Code (same version only), installed without its bundled executable (767 MB down to 404 MB unpacked), reaching `init` and the authentication error; status from `claude auth status`; the credential source shown; an expired sign-in and a wrong key both map to one error. **Not run:** any turn on a working subscription (streaming, approve, deny, interrupt, usage): the spike machine's sign-in had expired. **Found:** a user with only the Claude desktop app has no `claude` command; the SDK's `sessionStore` appears to read the credential file (from reading its code, not exercised) and must not be used; the spike machine runs Claude Code through the desktop app on a subscription, yet reported "not installed" and "not signed in". **Open:** Anthropic's pages do not state that a third-party app may do this; the owner confirms with Anthropic before P6 starts. That the Studio itself never takes or stores the subscription token is our reading of Anthropic's rules, awaiting the owner's confirmation. S5's results for the earlier pasted-key design (adapter, approvals, error shape, untrusted folder) carry over; its key store and isolated environment do not. **Considered, 25 Nov 2026:** the Agent Client Protocol (ACP) and Zed's `claude-agent-acp` adapter. The Studio's own interface is shaped like ACP, so a second agent is an adapter. `claude-agent-acp` itself runs the Agent SDK, so Anthropic's terms apply to it the same way (research note 04). Our reason for driving the SDK directly: the adapter would add a third-party process and dependency without changing that position. **Also open:** two third-party reports, not confirmed on an Anthropic page, that programmatic use including the Agent SDK moved to a separate usage pool in May 2026, and that Anthropic advised API keys for Agent SDK work. Both are questions for Anthropic (README open decisions 1e and 7) | @anthropic-ai/claude-agent-sdk 0.3.330 | [S5](../research/technology/spike-s5-coding-agent.md) | 24 Nov 2026 | Pending owner review; use of the subscription decided by Dhananjaya Rajasinghe |
| P1b additions | Renderer DOM tests | happy-dom as the Vitest environment for `*.test.tsx` (`*.test.ts` stay in Node), with Testing Library. Peer ranges checked against React 19.3.0: `@testing-library/react` accepts react and react-dom `^18 \|\| ^19` and needs `@testing-library/dom` `^10`; `user-event` needs `@testing-library/dom` `>=7.21.4`; `happy-dom` has no peers (Node `>=20`). `user-event` 14.6.9 is the latest release at least two weeks old (14.6.10 to 14.6.13 are 8 to 14 days old). Generated config forms (Task 10, D12): `react-hook-form` is a renderer dependency; `ajv` is a root dev dependency used only at build time by `tools/compile-schemas.mjs` (the committed `*.validate.js` import nothing, so the renderer has no `ajv` dependency). Virtualised lists (Task 16): `@tanstack/react-virtual` in `packages/ui`, as P0-plan named it for long lists | Pinned 26 Nov 2026 (P1b Task 2, releases at least two weeks old): `happy-dom@21.0.4`, `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`, `@testing-library/user-event@14.6.9`. P1b Task 10 (26 Nov 2026, D12's pins verbatim): `react-hook-form@7.92.0`, `ajv@8.20.0`. P1b Task 16 (27 Nov 2026): `@tanstack/react-virtual@3.14.26` in `packages/ui` for the streaming list (3 Nov 2026, the latest release at least two weeks old; 3.14.27 and 3.14.28 are 5 days old). It pins `@tanstack/virtual-core@3.19.11`; its peers accept react and react-dom `^16.8.0 \|\| ^17 \|\| ^18 \|\| ^19`, so React 19.3.0 is in range | n/a (no spike) | 26 Nov 2026 | Pending owner review |
| P2 additions | File watching on the desktop | `chokidar` in `apps/desktop` behind the `Watcher` port (P2-plan ruling 13): pure JavaScript, no native or optional binary dependency in this version (its one dependency, `readdirp`, has none; neither package has an install script), ESM only, needs Node `>= 22.22` (Electron 45.4.1 runs Node 24.22.3). A dev dependency like every desktop package, so electron-vite bundles it into main and the packaged app carries no `node_modules`; both are listed in `THIRD-PARTY-NOTICES.txt` | Pinned 27 Nov 2026 (P2 Task 5, the latest release at least two weeks old): `chokidar@6.0.0` (released 19 Oct 2026), which brings `readdirp@5.1.1` (6 Aug 2026) | n/a (no spike) | 27 Nov 2026 | Pending owner review |
| P2 additions | TOML parsing | `smol-toml` in `packages/runtime` (P2-plan ruling 12): KernelService reads `pyproject.toml` and `uv.lock` with it. Pure JavaScript with no dependencies and no install script; its ESM build imports no Node built-in (checked in `dist/`), so it runs in the browser for the mock transport, and `.dependency-cruiser.cjs` allows it in the runtime only. Bundled into main and listed in `THIRD-PARTY-NOTICES.txt` (BSD-3-Clause) | Pinned 27 Nov 2026 (P2 Task 9, the latest release at least two weeks old): `smol-toml@1.9.1` (released 9 Oct 2026) | n/a (no spike) | 27 Nov 2026 | Pending owner review |

**Where a spike changed a provisional choice.** D5 was "own contract; adopt oRPC if it streams". oRPC
streamed, so the rule did not trigger; the owner chose the in-house contract on the sender-check and
shared-code grounds. D12 was "React Hook Form with a JSON-schema validator"; the spike added precompiling
(CSP) and the owner chose strict. D13 was "dependency-cruiser plus small scripts"; it needs the swc parser
and a self-test. D10 stays Biome, with ESLint ruled out. D1's primitive base was open and is now React Aria.
D1a (solid layers) replaces the P1a design gate's open choice between solid and glass. The remaining rows
match the provisional choice.

**Notes on the claims in the record.**

- "Components read as the same family as Spectrum 2" is a pass **by measurement only** (sizes, radii,
  borders, focus ring, pressed push-in match). The side-by-side visual check needs a person.
- Token claims cover the variants actually used. Unused variants of generated components (combobox chips,
  sub-menus, kbd) still carry shadcn defaults (`text-sm`, `shadow-lg`, `rounded-sm`). Tailwind's default
  colours were removed; its default font sizes and shadows were not.
- Canvas keyboard model is **open**. Tab reaches the first node only after all the edges (the 300th press
  with 299 edges). `edgesFocusable={false}` fixes that but loses edge keyboard access. Left to the P3 design
  gate.

## Checklist

- [x] Desk research
- [ ] Execution plan followed: [P0-plan.md](P0-plan.md) ([research/technology/tech-stack-evaluation.md](../research/technology/tech-stack-evaluation.md)). Linux only; Windows and macOS not run
- [ ] Constraints C1 to C8 confirmed. Met on Linux or in part; see the table below
- [ ] S1 Components and theming. Ran on Linux; visual side-by-side and screen-reader pass not done
- [ ] S2 Build, run and package. Ran on Linux; Windows and macOS and CI not run
- [ ] S3 The bridge. Ran on Linux; cancel on Windows and macOS not run
- [ ] S4 Canvas and code. Ran on Linux, software-rendered; cold-open target missed; real-GPU check not done
- [ ] S5 Coding agent. The pasted-key half ran on Linux and is superseded; the mechanics of the user's-own-Claude-Code half ran; a turn on a working subscription has not
- [ ] Decision record complete and approved. Drafted; the owner chose Vite and shadcn/ui (and the Spectrum 2 style) on 23 Nov 2026 before P0 ran; D1a, D5 and D12 approved after the spikes; the rest pending owner review
- [x] Spike code deleted, 25 Nov 2026, at the owner's request. It was never pushed; the findings and measurements are in `research/technology/`

## Exit criteria

- Every row of the decision record is filled, with a pinned version. **Met in draft**, except D8, which no
  spike exercised and has no pinned version, and D11, which pins only the version the spikes ran on.
- Each choice has a spike note in `research/technology/`. **Met.**
- Any constraint that could not be met is written down with its consequence. **Below.**
- Owner approval of the record. **Open** for every row except D1a, D5 and D12, and for the versions and details under the owner's choices of Vite, shadcn/ui and Tailwind.

### Constraints, as shown by the spikes

| # | Result | Consequence |
|---|---|---|
| C1 | Met by measurement for the components built; the look-alike check by eye is not done. Glass is dropped (D1a). Unused generated variants keep shadcn defaults | A person compares the pairs at the P1a design gate; unused variants are restyled when first used |
| C2 | Met on Linux: tree, virtualised sortable table (5,000 rows), drag and drop, combobox, menus, context menu, command palette, panels, tabs, toasts | Own `tree.tsx` and `table.tsx`; two extra libraries (splitter, toasts) |
| C3 | Keyboard: met for every component built. Screen-reader pass: **not done, needs a person** (accessibility-tree snapshots only). Canvas keyboard model open | Screen-reader pass at the P1a design gate; canvas keyboard at the P3 design gate |
| C4 | Met: the same renderer code ran in a browser over WebSocket and in Electron over IPC | None |
| C5 | Linux only. **Windows and macOS: Deferred — Linux only for now** | Run the CI workflow on three systems before P1a relies on it |
| C6 | Linux: met. **Windows and macOS: Deferred — Linux only for now** | As C5 |
| C7 | Linux: met on both transports (10,000-line burst, worst frame 17 ms; cancel leaves 0 child processes). **Windows and macOS cancel: Deferred — Linux only for now.** `taskkill /T /F` and `process.kill(-pid)` on macOS are untested | The vitest cancel test runs in CI on all three; the Playwright bridge specs are Linux-only until the `pgrep` counter is made portable |
| C8 | Risks noted: React Flow 13.0.2 is seven days old; one dependency-cruiser release is on the pnpm minimum-release-age exception list; TypeScript 7 blocks ESLint; `cn` config must track the tokens | Pin exactly; review the exception; revisit at TypeScript 7.1 |

### Deferred: Windows and macOS

- Windows and macOS: the one-command build and run, the cancel test, the NSIS and dmg installers, and the
  three-system CI workflow (`.github/workflows/studio-spike.yml`, written, parsed, never executed).
- Not verified on a runner: the Linux `sysctl kernel.apparmor_restrict_unprivileged_userns=0` step.

### Not run: the coding agent on the user's own Claude Code (S5, second half)

- A real turn on a working subscription: streaming, approve, deny, interrupt, usage, and what cost figure a
  subscription reports. The spike machine's sign-in had expired. Moved to P6, which writes its own check; the spike's
  probe script was deleted with the spike code.
- A user-installed `claude` (the spike used the desktop app's copy), and any version other than the SDK's own.
- Whether the model uses the OAK commands once loaded. A resume that carries a real conversation.
- A real trace of file opens (`strace`), and a real desktop-launcher start.
- Anthropic's confirmation that a third-party app may drive the user's signed-in Claude Code (gates P6).

### Not done, needs a person

- A side-by-side visual check that the components read as the same family as Spectrum 2 (the pass is by
  measurement only).
- A screen-reader pass (NVDA, VoiceOver or Orca).
- Canvas smoothness on a real GPU display. The software-rendered runs cannot show `backdrop-filter` cost.
  Canvas nodes: solid by default (judgment, S4); a GPU comparison only if glass nodes are reconsidered.
- CodeMirror preload on idle (or on hover) to meet the 200 ms cold-open target. Measured cold open was 360 to
  382 ms; the remedy was not tried.
- Installing from an installer; watching the 10,000-line burst on a real display; closing a window
  mid-stream while the app stays alive (Windows and macOS).

## Risks

| Risk | Default |
|---|---|
| Many candidate versions are weeks or months old | Pin exact versions; prefer the previous major where the new one fails a spike |
| A spike overruns | Time-box; an overrun is itself a result and counts against the candidate |
| TypeScript 7 is not supported by a tool in the chain | Fall back to TypeScript 6; revisit later |
| The desktop app is against the trend: framework vendors moved to command-line-served localhost web UIs, and LangGraph Studio and Letta retired their desktop apps (team research) | Electron is still chosen because the Studio runs the user's own Claude Code, Terraform and toolchain, and owns the project folder. The hedge is the browser-safe renderer and the swappable transport (C4, D5) |
