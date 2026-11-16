# ED-026 Phase 3 final verification

Verified 2026-11-16, Asia/Taipei, after scope cleanup. Baseline/final branch `main`, HEAD `a2a4131`. This supersedes the pre-cleanup 376-file / 2,496-test / 116-UI-check report. The full findings and commit recommendation are in [phase-3-final-audit.md](phase-3-final-audit.md). No staging, commit, push, merge, tag, deployment, dependency installation or Phase 4 work occurred.

## Static checks

| Check                               | Actual result                                    |
| ----------------------------------- | ------------------------------------------------ |
| Fresh initial working-tree baseline | 2,496 tests passed / 60 files                    |
| Final `yarn test`                   | **2,501 passed / 61 files**                      |
| `yarn lint`                         | Passed, zero warnings                            |
| `yarn typecheck`                    | Passed after restoring original `next-env.d.ts`  |
| `yarn format:check`                 | Passed on explicit new-file scope, `semi: false` |
| Local-profile production build      | Passed, 132 static outputs                       |
| Default production build            | Passed, 132 static outputs                       |
| `git diff --check`                  | Passed                                           |

The committed Phase 2 baseline has 2,484 tests. Phase 3 retains those and adds 17: canonical summary/publication/loading/error/status/revision/resume cases, deterministic SSR, import boundaries and storage checkpoint ordering. This audit added fully completed/unknown-record tests and three checkpoint tests. Restoring formatter-only fixtures also restored the original stricter source-sensitive assertions.

## Chromium and Firefox

Node 22.20.0, Yarn 1.22.22, installed Playwright core 1.64.1; Chromium 156.0.8078.4 and Firefox 157.0. All execution regressions below ran against the rebuilt local profile after the concurrency correction. Native storage builds and runs the actual canonical modules on an isolated secure loopback origin.

| Suite                                  |             Chromium |              Firefox |
| -------------------------------------- | -------------------: | -------------------: |
| Phase 3 dashboard/control UI           |          **131/131** |          **131/131** |
| Original native-storage matrix         |            **40/40** |            **40/40** |
| Native stress, `RACE_REPEATS=1000`     |      **2,038/2,038** |      **2,038/2,038** |
| Isolated stale-write/tombstone guards  | 3/3 aggregate checks | 3/3 aggregate checks |
| Lesson/practice integration            |              231/231 |              231/231 |
| Experience, persistence and assistance |              136/136 |              136/136 |
| Grading programs                       |                63/63 |                63/63 |
| Protocol v5, stale/forged results      |                65/65 |                65/65 |
| Curriculum and learning modes          |                24/24 |                24/24 |
| Navigation and responsive themes       |              171/171 |              171/171 |
| Existing accessibility scenarios       |                  9/9 |                  9/9 |
| Compatibility/retry                    |                35/35 |                35/35 |
| Cleanup revision migration             |                  5/5 |                  5/5 |
| ED-025 headers/diagnostics             |                30/30 |                30/30 |
| ED-025 WebRTC realm restrictions       |                10/10 |                10/10 |
| Passive tracking, local profile        |                18/18 |                18/18 |
| Passive tracking, default profile      |                18/18 |                18/18 |

The isolated guards perform 1,000 stale revision attempts and 1,000 stale-after-clear attempts per engine; these are three aggregate assertions, not 2,000 separately counted checks. Native stress repeats the strict different-lesson race and explicit retry assertions 1,000 times, then runs the remaining original checks. There is no retry-until-pass wrapper or relaxed success predicate.

UI checks include start/complete/undo, guarded start after completion, repeat-completion behavior, reload, same-tab refresh/navigation, real cross-tab events, all four challenge states, all 119 lessons completed, unknown/unpublished/URL-shaped IDs, recent-six cap, validated resume/modes, future clocks, corrupt/future/denied storage, missing locks, held locks, stale conflicts, tombstones, quota and focus recovery. Five widths (360, 390, 768, 1024, 1440), both themes, reduced motion, mobile navigation, back/forward, no overflow/clipped controls and 44px targets were checked. Each engine reports zero application errors and zero axe violations across 23 new-feature scans.

## Failure investigation, not a clean first run

The original concurrent browser run first exposed a retry assertion failure. Diagnostics showed a successful writer returned revision 2 with both lessons while an immediate read in the other tab still saw revision 1: a fixture observation race. A synchronized 1,000-race Firefox run then independently found a real lost-update defect at trial 357: both writes returned success at revision 1. It timed out on the subsequent convergence check; this failed run is not counted as passing evidence.

A narrow canonical lock-helper fix now crosses task boundaries before reading and after writing/rollback while retaining every lock. The fixture synchronizes direct setup removal and retry observations without removing any strict assertion. Both final 1,000-race runs and original 40-check matrices pass. Deterministic unit tests verify ordering. No other production Phase 2 module changed.

Pre-fix failure evidence is preserved in scratch diagnostic/converged logs and `native-firefox-stress-failure.json`. The first original native log path was reused by its unchanged rerun before the later reproducible stress failure was captured; `native-initial-failure-summary.json` explicitly records that limitation. No claim is made that the first full failure report survived.

## Evidence and limits

Fresh evidence is under `/tmp/explain-dev-ed026-phase3-final-audit/`: verified original snapshot and manifest, classification, mixed-file reconstruction plans, per-suite logs/results, browser reports/screenshots, native stress and isolated-guard reports, and fresh baseline/final asset inventories. Browser runners write to scratch, including legacy scripts whose report paths are hard-coded. Protected historical ED-023 evidence is never used as fresh passing evidence.

Storage-denial/quota/missing-lock UI cases use labeled injected environments; the native matrix also exercises the browser's actual opaque-origin SecurityError. Multi-process native locks/storage are real. These checks do not prove disk durability, crash atomicity or safety against arbitrary unlocked third-party writers. WebKit, privileged libraries, real devices and manual screen readers were not installed/tested. Dedicated-host/full security matrices and deployed release tooling were not rerun because their source boundaries remain HEAD bytes. Existing ED-025 public-release blockers remain.
