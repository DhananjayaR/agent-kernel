# P12 · Packaging and release

Scope: the "P12 · Packaging and release" section of [P4-P12.md](../P4-P12.md#p12--packaging-and-release), plus
what earlier phases deferred to it. Process: [team-process.md](../team-process.md); template:
[P-template.md](../P-template.md).

**Outcome.** Signed installers for Windows, macOS and Linux, built in CI from a tag, with CI green on all three
systems, the manual pass done, the name, identifier, licence and version settled, a real About panel with a manual
"update available" route, and the PRD's acceptance run (section 6) passed on each system.

**Design gate.** Sub-plan [P12.00](P12.00-design-gate-about-and-layout.md): About and the update notice, and the
P1a sign-off of the base component set; the shell layout and minimum window width are P3.00's row (a), which P12.00
copies into the P1a table (and checks on Windows and macOS). Only P12.07 (the screen)
depends on it.

```mermaid
flowchart LR
  P1200[P12.00 Design gate] --> P1207[P12.07 About and update notice]
  P1206[P12.06 Release operations] --> P1207
  P1201[P12.01 CI Windows and macOS] --> P1202[P12.02 Packaged app Win and mac]
  P1201 --> P1203[P12.03 .cmd on Windows CI and login PATH]
  P1201 --> P1204[P12.04 Project folder Win and mac]
  P1205[P12.05 Name, licence, version] --> P1208[P12.08 Signing and installer workflow]
  P1202 --> P1208
  P1202 --> P1209[P12.09 Manual pass and build from source]
  P1203 --> P1209
  P1204 --> P1209
  P1207 --> P1209
  P1208 --> P1210[P12.10 Acceptance run and phase close]
  P1209 --> P1210
```

| Id | Sub-plan | Depends on | Size | Status |
|---|---|---|---|---|
| P12.00 | [Design gate: About, update notice, shell layout](P12.00-design-gate-about-and-layout.md) | P3.00 | S | Not started |
| P12.01 | [CI on Windows and macOS](P12.01-ci-on-windows-and-macos.md) | none | M | Not started |
| P12.02 | [The packaged app on Windows and macOS](P12.02-packaged-app-on-windows-and-macos.md) | P12.01 | M | Not started |
| P12.03 | [Windows `.cmd` tools on a real runner and the macOS login-shell PATH](P12.03-windows-cmd-tools-and-macos-login-path.md) | P10.02, P12.01 | M | Not started |
| P12.04 | [The project folder on Windows and macOS](P12.04-project-folder-on-windows-and-macos.md) | P12.01 | S | Not started |
| P12.05 | [Name, identifier, licence and version](P12.05-name-identifier-licence-and-version.md) | none | S | Not started |
| P12.06 | [Release operations: `release.about` and `release.notices`](P12.06-release-operations.md) | none | S | Not started |
| P12.07 | [About and the update notice](P12.07-about-and-update-notice.md) | P12.00, P12.06 | M | Not started |
| P12.08 | [Signing, notarisation and the installer workflow](P12.08-signing-and-installer-workflow.md) | P12.02, P12.05 | L | Not started |
| P12.09 | [The manual pass and build-from-source instructions](P12.09-manual-pass-and-build-from-source.md) | P12.02, P12.03, P12.04, P12.07 | M | Not started |
| P12.10 | [The acceptance run and the phase close](P12.10-acceptance-run-and-phase-close.md) | P3.20, P6.19, P7.17, P4.23, P5.13, P8.14, P9.06, P9.10, P9.11, P10.19, P11.07, P12.08, P12.09 | L | Not started |

P12.01, P12.05 and P12.06 can start on day one, beside P12.00. P12.01 should be taken as early as the team can
(see "Timing" below).

## Carried in

| Item | From | Taken by |
|---|---|---|
| CI on Windows and macOS: add them back to the matrix of `.github/workflows/studio.yml` (deferred since P1a; P3's process kept Linux only) | P1a, team-process.md | P12.01 |
| The first CI run on a runner: the Electron user-namespace step, the visual baselines made on WSL2, `patterns-streaming-list--following` flaking once under load | P2 Results ("CI and baselines") | P12.01 |
| The packaged app on Windows and macOS: asar integrity fuse, `resetAdHocDarwinSignature`, the smoke check's Windows and macOS paths, `taskkill` | P1a Linux results | P12.02 |
| Windows `.cmd` tools (`az`, `gcloud`): the re-entry check; needs the owner exception to "never a shell string" | P2 Results | P10.02 builds it (earlier in build order, behind the owner's ruling); P12.03 runs its real test on Windows CI |
| The macOS login-shell `PATH` (P2 ruling 14) | P2 Results | P12.03 |
| Case-insensitive project ids on Windows and macOS, a rename onto a folder (`EPERM` on Windows), drive-relative paths in `NodeProjectFs` | P2 Results | P12.04 |
| The manual pass on Windows, macOS and Linux (executable lookup, process cancel) | P2 Verification | P12.09 |
| The P1a sign-off of the shell layout and the base component set, and the minimum window width (1000 px) | P1a, P2 "For the owner" | P3.00 row (a) signs the shell layout and the width; P12.00 copies it and signs the base component set |
| Final name and app identifier (open decision 3) and the licence (open decision 9) | README open decisions | P12.05 |
| Source and build instructions, checked on the three systems | PRD section 5 | P12.09 |
| The Windows and macOS columns and the CI column of the P1a results table in `ak-studio/README.md` | P1a | P12.01, P12.02 fill their rows; P12.10 checks none is left "Deferred" |
| P2's Results under "Deferred" and "For the owner": nothing there stays Deferred at release | P2 | P12.10 |

## Timing

The spec README sets the re-entry point for Windows and macOS CI "before the first build leaves the team, and
before P6 starts at the latest", and P6 is the first phase that needs per-platform process trees and the macOS
login-shell `PATH` to find the user's `claude`. If the team keeps that date, take P12.01 and P12.03 right after
P3 and leave the rest of P12 for last; P12.03's `.cmd` part then waits for P10.02, or P10.02 is pulled forward with
it (the owner rules). Nothing else in the sub-plans changes either way.

## Phase close

The last sub-plan, [P12.10](P12.10-acceptance-run-and-phase-close.md), writes the `## Results` section at the end of
this README ([P4-P12.md](../P4-P12.md#p12--packaging-and-release) stays the scope and is not edited), fills the spec
README's tracker and decision log,
and the owner then signs off the release. A short phase review checks the Results against the scope document.
