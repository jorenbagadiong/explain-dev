# ED-026 Phase 4 verification

**ED-026 Phase 4 — Locally implemented, pending final audit.** Verified locally on 2026-11-16, Asia/Taipei. Baseline/final branch main, HEAD 0eab3d0a36c6b79abc2b543e86e9bed4c8facdae. This is the separately authorized formatting commit after the prompt's expected d9a78c2; it is not an unexplained baseline change. No dependencies, commits or deployments were performed.

## Static results

| Check                                   | Actual result                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Fresh pre-edit baseline                 | 2,501 tests / 61 files passed                                                                               |
| Final unit suite                        | **2,504 tests / 61 files passed**                                                                           |
| Lint                                    | Passed, zero warnings                                                                                       |
| Typecheck                               | Passed, repeated after original next-env restoration                                                        |
| Scoped Prettier                         | Passed on changed implementation/tests; runner/reports checked explicitly with their scoped ignore override |
| Local-profile production build          | Passed, 132 static outputs                                                                                  |
| Default production build                | Passed, 132 static outputs                                                                                  |
| Pristine d9a78c2 default baseline build | Passed, 132 static outputs                                                                                  |
| git diff --check                        | Passed                                                                                                      |

Three added unit cases cover initial SSR without file/restore tools, the opt-in launcher's static boundary, and the tools' use of canonical engines without execution/server-catalog imports. Existing assertions remain intact. The canonical backup/restore suite already exercises invalid selections, forged confirmation, forged/replayed capabilities, snapshot mutation, revision reconciliation, all malformed formats/UTF-8/size limits, unknown IDs, immutable previews, quota/readback/partial-write failures, rollback and failed rollback. These existing tests ran in the full suite; no duplicate engine was created for the UI.

## Chromium and Firefox results

Node 22.20.0, Yarn 1.22.22, installed Playwright core 1.64.1. Chromium 156.0.8078.4 and Firefox 157.0; fresh disposable contexts, real native storage and locks. Legacy regression runners use a scratch cwd/report paths so historical artifacts cannot be overwritten.

| Suite                                                                                  |    Chromium |     Firefox |
| -------------------------------------------------------------------------------------- | ----------: | ----------: |
| **New full Phase 4 UI/security/accessibility flow (local profile)**                    | **174/174** | **174/174** |
| New core export/validation/selective restore smoke (default blocked-execution profile) |   **60/60** |   **60/60** |
| Existing Phase 3 dashboard/activity UI                                                 |     131/131 |     131/131 |
| Native storage/concurrency/restore                                                     |       40/40 |       40/40 |
| Lesson/practice integration                                                            |     231/231 |     231/231 |
| Experience/persistence/assistance                                                      |     136/136 |     136/136 |
| Grading programs                                                                       |       63/63 |       63/63 |
| Protocol v5/stale results                                                              |       65/65 |       65/65 |
| Curriculum/modes                                                                       |       24/24 |       24/24 |
| Navigation/themes                                                                      |     171/171 |     171/171 |
| Existing accessibility                                                                 |         9/9 |         9/9 |
| Compatibility/retry                                                                    |       35/35 |       35/35 |
| Cleanup migration                                                                      |         5/5 |         5/5 |
| ED-025 headers/diagnostics                                                             |       30/30 |       30/30 |
| ED-025 WebRTC realm restrictions                                                       |       10/10 |       10/10 |
| Passive tracking, local/default profiles                                               |  18/18 each |  18/18 each |

Final runs report zero failures/application errors. New full flows include complete/partial/failed downloads, explicit partial acknowledgment/cancellation, URL revocation, size-before-read, UTF-8/UTF-16/JSON/version/duplicate/schema/prototype/timestamp rejection, unknown records, no default selection, no-write preview/cancel, single/multiple/lesson-only restoration, exact unselected/missing/theme/preference preservation, verification invalidation/history/hints/solution retention, same/cross-tab readers, consumed previews, double click, stale snapshot refusal, an actual open Coding Lab editor lock and fresh retry after editor closure, two simultaneous restore tabs (exactly one success), unavailable locks/storage, quota/readback failures, verified rollback, failed rollback and recovery instructions. Racing file reads cannot resurrect an older preview. No imported draft executes or appears in page/live messages. Application upload requests were absent in every scenario; source uses only Blob downloads/local File reads and canonical storage APIs.

The actual production UI and real storage/locks are used for normal, stale, editor-lock and simultaneous-tab cases. Storage denial, missing locks, quota, second-write failure, readback mismatch and rollback denial are explicitly injected browser faults, not substitutes for native concurrency testing. The opaque-origin native harness also exercises a genuine browser SecurityError. Malformed runtime selection/confirmation/capability inputs remain covered by engine tests because the UI does not expose those objects.

## Failure history and corrections

The first full Chromium run completed 169 checks but failed 12 assertions: the file label was below the requested 44px target in all ten viewport/theme checks, and two focus checks observed before Radix's asynchronous close restoration completed. That failed report/log is preserved in initial-phase4-failures; it is not passing evidence. The label now has a real 44px target. Focus tests wait for the exact same required file-input focus condition rather than accepting a different target. No assertions were weakened. Review additionally corrected lesson-only wording so it never claims untouched challenge verification changed. Added cases verify that wording and simultaneous-tab restoration. Corrected full runs pass 174/174 per engine.

Existing regressions ran on the local build; the later changes were confined to the lazy backup tools' label/copy and their new tests, leaving those existing route/execution boundaries unchanged. The full new matrix reran on the corrected local build, followed by the default build's 60-check core matrix and passive checks. Production readiness and crash atomicity are not inferred from these local results.

## Evidence, preservation and remaining limits

Fresh evidence lives under /tmp/explain-dev-ed026-phase4/: baseline/protected hashes, initial failure reports, per-engine phase4 reports/screenshots, default-smoke reports, all regression logs/results, native reports, pristine baseline builds and asset inventories. Generated evidence is excluded from the exact 11-file inventory. No historical Phase 2/3 report was overwritten.

All 169 protected artifacts and original next-env.d.ts are hash-verified unchanged, as are the user's semi:false config, package/lockfile, canonical engines, lesson content, sandbox, protocol and security boundaries. Index empty; no deletion, reset, stash, clean, commit, push, merge, tag or deployment.

WebKit/system libraries were not installed. Safari, physical devices, manual screen readers/zoom/forced colors and deployed origins remain unverified. Browsers may evict/deny storage; disk durability and crash-interrupted multi-key rollback are not guaranteed. Original backup files remain the user's recovery source. Canonical v1 files cannot identify original export omissions, so completeness is never inferred on import. Existing ED-025 release blockers remain unchanged. Recommendation: proceed to independent final audit before committing this milestone.
