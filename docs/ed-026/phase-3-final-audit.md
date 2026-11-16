# ED-026 Phase 3 — Final Audit Complete

**Recommendation: COMMIT-READY for the reviewed local Phase 3 scope. This is not a production-readiness claim.** Nothing is staged or committed. Phase 4 was not started.

## 1. Verified baseline and safety snapshot

Branch `main`, HEAD `a2a4131f8503f629b66e755494f5156dc75252f5`, empty index. The initial inventory was exactly **376 files**: 359 tracked modifications and 17 new files, with no deletions. A fresh initial working-tree run passed **2,496 tests / 60 files**, independently reproducing the reported unit baseline.

Before any repository cleanup, all 376 paths were copied with their relative paths and SHA-256 hashes into `/tmp/explain-dev-ed026-phase3-final-audit/snapshot/`. Every copy was read back and verified. `snapshot-manifest.json` records modified/new/deleted state and baseline hashes. No initial file was deleted. All 169 protected ED-023 artifacts matched the Phase 3-start ledger; their hashes were recorded separately and verified again at the end.

`next-env.d.ts` is tracked, not ignored, and originally matched SHA-256 **`0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`**. Builds generate production declaration paths; after each build it was restored only after checking that its current bytes were the expected generated variant. It matches the original bytes/hash at the end. The user's `.prettierrc.json` also matches the original snapshot exactly, including `semi: false`.

## 2. Complete original classification

| Category                            | Count | Disposition                                                                  |
| ----------------------------------- | ----: | ---------------------------------------------------------------------------- |
| A — Required implementation/tooling |    10 | Retained                                                                     |
| B — Required tests/documentation    |    11 | Retained, with necessary audit updates                                       |
| C — Mixed feature and formatting    |     4 | Reconstructed from HEAD plus required feature edits                          |
| D — Unrelated formatting/support    |   351 | All restored exactly first; one subsequently received a confirmed defect fix |
| E — Unresolved/unsafe               |     0 | None after investigation                                                     |

[phase-3-scope-classification.tsv](phase-3-scope-classification.tsv) contains all **376 paths**, with category, reason, action and restoration safety. It classifies the original diff, not files newly added by this audit. Its `local-environment.ts` row records the later confirmed-defect exception.

For 350 D files, equality with the installed Prettier formatter proved the changes matched the final `semi: false` pass or the recorded two-pass sequence (`semi: true`, then `semi: false`). The remaining D file, `diagnostic-accessibility.test.ts`, contained exactly two known whitespace-normalization adaptations for formatted JSX/CSS fixtures. Reversing those adaptations reproduced formatter output. Restoring the test and fixtures together preserves the original stricter assertions. No uncertain file was restored.

Every D restoration used explicit `git show a2a4131:<path>` content checked against the baseline hash. The target was checked against its snapshot hash immediately before writing. There was no broad restore/reset, stash, clean or repository-file deletion. At final verification, **350 D files remain HEAD-identical**. The sole exception is the narrowly corrected `src/lib/storage/local-environment.ts` described below.

## 3. Four mixed files surgically cleaned

- `README.md`: scoped formatting commands and their explanation only.
- `src/components/learning/article-layout.tsx`: only the activity-control import and rendered control (two added lines).
- `src/components/navigation/category-navigation.tsx`: only the icon import and shared Your Progress link, exact active state, no prefetch and existing dismissal callback.
- `src/components/lab/lazy-boundary.test.ts`: only the intentional lesson-control boundary update and two new client-boundary cases. The formatter-only dynamic-import regex relaxation was removed with its formatted fixture.

Existing file style is preserved. Applying `semi: false` to entire mixed integration files would recreate unrelated formatting. The format scripts therefore explicitly name only new Phase 3 implementation/tests, the checkpoint test and UI runner. Scoped `yarn format:check` passes. The old `phase-3-formatting-files.txt` remains unchanged as a historical pre-cleanup manifest; it is not the final scope.

## 4. Final inventory and dependency review

The final diff is **30 files: 10 tracked modifications and 20 new files**, plus the separately protected 169 pre-existing untracked QA artifacts. [files.txt](files.txt) and `phase-3-feature-files.txt` enumerate exactly those 30 paths, including this report and the classification report. There are no unexplained files or deletions.

Accounting: retain 25 original A/B/C paths, restore all D paths, re-add the one confirmed source correction, add the existing native harness correction, its new unit test, and two new audit documents: **25 + 1 + 1 + 1 + 2 = 30**. All 17 initial new Phase 3 files remain present. All six new production modules match their pre-cleanup snapshot byte for byte; only tests, documentation/tooling and the confirmed foundation defect changed during the audit.

Package/lockfile review finds only the previously authorized exactly pinned Prettier **3.10.1** dev dependency and explicit scoped scripts. The lockfile adds its five-line entry only. No runtime dependency, alternative lockfile, install or upgrade was introduced during this audit. No generated QA/build files are in the 30-file scope.

## 5. Architecture and functional integrity

`/progress` remains a Server Component route. The canonical catalog is built/stripped on the server; client imports of its type are erased. The dashboard and activity controls use canonical readers, statuses and resume derivation. The read-only React subscriptions are caches of those snapshots, not a second persisted progress store.

Preserved behavior includes desktop/mobile navigation, explicit start/complete/undo, loading/error distinctions, recent-six activity, all four challenge states, readable-source resume selection, validated canonical lesson/challenge/mode links, cross-tab events, manual refresh and stable keyboard focus. All 119 published lessons and five challenges remain present. All lesson route/content/registry files match HEAD. Unknown/unpublished IDs are excluded; URL-shaped IDs and invalid resume candidates cannot become links. Completion remains an explicit learner declaration, not mastery evidence.

Actions pass the displayed revision, do not optimistically claim success, and never silently retry a conflict. Unsupported/corrupt/denied storage remains visibly unavailable and unchanged. Missing locks and held locks fail closed; no unlocked saving fallback or automatic repair exists. Browsing, mode changes, navigation and scrolling do not write activity. Both profiles' passive-tracking checks pass.

All runtime/grading/protocol/security-header boundaries, preview host, challenge-progress writer, dormant preferences, backup/restore engines and existing lesson content remain HEAD bytes. Import graph tests and loaded-script scans find no CodeMirror, Sucrase, Acorn, grading runtime, sandbox or backup/restore engine in lesson/dashboard dependencies.

## 6. Confirmed defects and narrow corrections

### Native observation race

The first concurrent native run failed a fresh-retry assertion. Later diagnostics captured a successful retry with both lessons at revision 2 while the other tab's immediate read still saw revision 1. The harness had also removed fixture storage directly in one tab without waiting for the second tab to observe setup. These were real test-harness synchronization defects.

The fixture now waits for both views after direct setup removal and for committed retry visibility. It obtains the expected revision from the retrying tab. The strict one-winner/conflict and final two-lesson/revision-2 assertions remain intact; timeouts fail the suite. `RACE_REPEATS` enables stress without retrying failures and rejects invalid counts. No assertion was relaxed to accept two successes or lost data.

### Confirmed Firefox lost update

A synchronized pre-fix 1,000-race run independently reproduced a critical production defect at trial 357: both tabs reported successful revision-1 saves containing different individual lessons. Synchronizing the fixture did not fix it. This justified the task's explicit exception allowing a confirmed Phase 2 foundation correction.

The inferred cause is task-scoped localStorage snapshots and lock callback delivery/checkpoint ordering. Mozilla documents this storage-coherence limitation in [Bug 1740144](https://bugzilla.mozilla.org/show_bug.cgi?id=1740144). The diagnosis is supported by actual before/after native failures, not assumed from that source alone.

The only production Phase 2 change is in `withExclusiveLocks`: while every requested lock remains held, cross a MessageChannel task boundary before reading/running the transaction and after its success or rollback. A microtask alone does not finish the task. Existing sorted nonblocking acquisition, revision conflict checks, rollback/readback and fail-closed error propagation remain authoritative. Ports close after delivery. Failure to establish a boundary prevents a successful write claim. There is no new store, unlocked fallback or automatic retry.

Three deterministic unit tests verify fresh-task execution, retaining locks until writes/rollback checkpoint, and refusing contention without running storage work. After correction, **1,000 native two-tab races and explicit retries per engine pass (2,038 checks each)**, alongside the original **40/40** native matrix. A separate experiment passes 1,000 stale-revision and 1,000 stale-after-clear attempts per engine (three aggregate assertions). This verifies the tested browsers; it does not prove crash atomicity, disk durability or protection against writers that ignore the locks.

The native harness and source baseline bytes were separately copied and hash-verified before their defect fixes. Pre-fix failure logs/reports remain in scratch. The very first original native report path was reused by an unchanged rerun before the reproducible stress failure was captured; its limitation is recorded explicitly in `native-initial-failure-summary.json`.

### Additional coverage

Two summary tests add fully completed 119-lesson and unknown-record coverage. The UI suite adds guarded start/repeated completion, all-completed/recent-cap/invalid-ID cases and viewport bounds/44px checks for interactive controls. Tests increased for specific audit gaps; existing grading or protocol assertions were not changed.

## 7. Actual verification results

- `yarn format:check`: passed on the explicit new-file scope using the unchanged `semi: false` configuration.
- `yarn lint`: passed with zero warnings after source/harness corrections.
- `yarn typecheck`: passed, including the final run after restoring original `next-env.d.ts`.
- `yarn test`: **2,501 passed / 61 files**, repeated after both builds. The original working-tree baseline was 2,496/60; committed Phase 2 had 2,484/58. No existing test was removed.
- `NEXT_PUBLIC_LAB_PREVIEW_MODE=local yarn build`: passed, **132 static outputs**.
- Default `yarn build`: passed, **132 static outputs**.
- Fresh pristine `a2a4131` default build: passed, 131 static outputs (no `/progress`).
- `git diff --check`: passed. Full retained tracked/new-file scope reviewed, with no unrelated formatter churn or generated output.

| Final browser suite             |       Chromium |        Firefox |
| ------------------------------- | -------------: | -------------: |
| Phase 3 UI                      |        131/131 |        131/131 |
| Native storage                  |          40/40 |          40/40 |
| Native 1,000-race stress        |    2,038/2,038 |    2,038/2,038 |
| Isolated stale/tombstone guards | 3/3 aggregates | 3/3 aggregates |
| Lesson/practice integration     |        231/231 |        231/231 |
| Experience/persistence          |        136/136 |        136/136 |
| Grading                         |          63/63 |          63/63 |
| Protocol v5/stale results       |          65/65 |          65/65 |
| Curriculum/modes                |          24/24 |          24/24 |
| Navigation/themes               |        171/171 |        171/171 |
| Existing accessibility          |            9/9 |            9/9 |
| Compatibility/retry             |          35/35 |          35/35 |
| Cleanup migration               |            5/5 |            5/5 |
| ED-025 headers/diagnostics      |          30/30 |          30/30 |
| ED-025 WebRTC restrictions      |          10/10 |          10/10 |
| Passive tracking, local/default |     18/18 each |     18/18 each |

Final suites report no failures/application errors. Full details and failure history are in [phase-3-verification.md](phase-3-verification.md). These results supersede earlier passing reports; pre-fix failures are not counted as passing.

## 8. Accessibility

Both engines passed the new UI checks at **360, 390, 768, 1024 and 1440px**, in light/dark themes, with reduced motion. Keyboard activation, stable focus, mobile dismissal/back-forward, semantic headings/names, text statuses, polite action announcements and alert errors were checked. Interactive targets fit the viewport and meet the measured 44px minimum; no horizontal overflow or clipped controls was observed.

**23 new-feature axe scans per engine, zero violations**, with existing integration/accessibility checks also passing. Mobile-light and desktop-dark dashboard screenshots from the final run were visually inspected. Axe incomplete items remain manual-review items. No manual screen-reader, forced-colors, 200% zoom, real-device or WebKit verification is claimed; this is not WCAG certification. [phase-3-accessibility.md](phase-3-accessibility.md) records the criteria and limits.

## 9. Fresh default-profile bundle comparison

All figures are raw/gzip script-body bytes, gzip level 9 per script, including framework and existing prefetch loads.

| Route                                      | HEAD → final                              |     Delta raw / gzip |
| ------------------------------------------ | ----------------------------------------- | -------------------: |
| `/progress`                                | No dashboard → 575,889 / 174,288          |            New route |
| Representative lesson (all three measured) | 562,409 / 170,758 → 572,920 / 173,901     | **+10,511 / +3,143** |
| Practice directory                         | 566,337 / 172,156 → 567,121 / 172,361     |      **+784 / +205** |
| Counter                                    | 1,073,707 / 341,622 → 1,084,002 / 344,716 | **+10,295 / +3,094** |

The final lesson increase is 82 gzip bytes above the previous 3,061-byte report. The lesson-specific chunk likewise differs by +231 raw/+82 gzip from that report, following the checkpoint fix. Compared with HEAD, shared chunks account for +754/+196 and the lesson chunk +9,757/+2,947; their sum exactly matches the lesson delta. Counter's existing canonical-lesson prefetch explains its shared lesson chunk before/after. All remaining directory/Counter changes are accounted for in [phase-3-performance.md](phase-3-performance.md). No heavy dependency appeared in lesson/dashboard graphs or script marker scans. No isolated helper A/B size claim or deployed performance claim is made.

## 10. Final Git preservation and limitations

Final branch **`main`**, HEAD **`a2a4131f8503f629b66e755494f5156dc75252f5`**, empty index, no deletions. Exact intended scope: 30 files. All **169 protected artifacts**, original **`next-env.d.ts`** and user **`semi: false` config** match recorded hashes. No other work or generated QA evidence is included. No commit, push, merge, tag, deployment, dependency installation or Phase 4 work occurred.

The safety snapshot, full classification/proofs, controlled mixed-file reconstructions, native failure/stress evidence, browser outputs and asset inventories are under `/tmp/explain-dev-ed026-phase3-final-audit/`. Temporary evidence is ephemeral, excluded from the repository scope, and historical protected artifacts are not overwritten.

Remaining limits: WebKit/Safari and physical devices are untested; no manual assistive-technology/zoom/forced-colors certification; storage may be disabled/evicted and is browser-local; locks do not make multi-key restore crash-atomic or guarantee durable disk writes. Pending task boundaries retain locks, so stalled tabs may temporarily block another action, which remains visibly unsaved until explicit refresh/retry. Existing ED-025 public-release blockers remain: isolated HTTPS host/deployed-pair validation, script-injection CSP gaps, heuristic hosting detection and Firefox shared-thread/deploy-skew risks. See [ED-025 residual risks](../ed-025/phase-2-verification.md#residual-risks-and-release-blockers).

**COMMIT-READY for this local milestone; not production-ready.** No important Phase 3 audit defect remains unresolved in the tested Chromium/Firefox environments. Stop here; staging/commit and Phase 4 require a separate instruction.
