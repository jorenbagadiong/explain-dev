# ED-026 Phase 2 — Final Audit Complete

**Recommendation: commit-ready for the Phase 2 data foundation. This is not a production-readiness claim.** Final verification: 2026-11-16, Asia/Taipei. No Phase 3 work, UI, backend, API, dependency installation, staging, commit, push or deployment was performed.

## Baseline and scope

- Branch `main`; starting and final HEAD `02956942c740cbd672855da8d5133aaac24fa1af`.
- The starting implementation had 19 intended files and 2,423 passing unit tests. The earlier untouched-snapshot run confirmed that count. The final implementation has 21 intended files and 2,484 tests: 61 additional audit regressions, with no existing assertion removed or weakened.
- Catalog inspected from the actual server module: 119 published lessons, five challenges, and no starter source in serialized challenge definitions.
- Initial tracked modification: `src/components/lab/lazy-boundary.test.ts`. The other 18 intended files were untracked. The final inventory adds this report and `tools/verify-concurrency.cjs`: [files.txt](files.txt), reproduced below.
- Existing challenge-progress storage, lesson pages, grading definitions, runtime, protocol v5, security headers, package manifest and lockfile are unchanged. The only tracked diff is the 25-line addition of seven import-boundary tests.

The execution environment restarted before the audit resumed. Earlier temporary evidence was lost, so final lint, typecheck, all unit tests, both builds, native-browser checks, requested browser regressions and bundle measurements were rerun into `/tmp/explain-dev-ed026-final-audit/`. The original protected-artifact hash ledger was also lost; the preservation check below identifies the fresh resumed checkpoint rather than claiming that ledger survived.

## Confirmed defects and minimal fixes

| Finding | Fix and regression evidence |
| --- | --- |
| Activity readback failure attempted rollback but swallowed rollback failures, leaving an ambiguous unsaved record | Verify rollback readback. Return `readback-mismatch` only after verified rollback; otherwise `recovery-required`. Tests cover rollback exceptions and persistently denied reads. |
| Repairing corrupt activity could restart its revision at 1, allowing a stale revision to match again | Recover only an own, safe positive revision from a bounded plain version-1 object. Explicit clear and restore increment it. Unknown revision history refuses with `recovery-required`; exhausted counters refuse before writing. Native two-tab regressions cover repair followed by stale actions. |
| Resume accepted malformed date strings that `Date.parse` normalizes | Require the strict ISO/calendar round-trip validator before adding a candidate. |
| `Blob.text()` silently replaced malformed UTF-8 bytes inside imported learner source | Read browser file bytes, recheck size, and decode using fatal UTF-8 validation. Invalid bytes return `malformed`, with no draft echoed. Text-only injected sources remain supported. |
| Private restore plans still referenced mutable import/catalog objects; nested confirmation metadata could change | Capture canonical independent record, completion, lesson and definition copies; deeply freeze displayed metadata. Mutating caller-owned data after preview no longer changes execution. |
| Runtime-invalid selections could throw or treat a truthy non-boolean as lesson selection | Validate exact plain-object selection keys, a string array without holes, and an actual boolean before storage access. |
| Missing/null confirmation options could throw | Treat everything except literal `confirmed: true` as cancellation, with no locks or writes and the preview still usable. |

Product fixes are limited to four new modules (`lesson-activity.ts`, `resume.ts`, `backup.ts`, `restore.ts`) and their tests. No storage schema, additional progress store, grading rule or production component was introduced.

## Activity, concurrency and resume

Source review and tests cover exact keys, plain objects, strict version/timestamps, prototype payloads, duplicate IDs, 1,000-entry and 200,000-character limits, explicit start/complete/uncomplete transitions, no-op writes, publication filtering, tombstones and future/corrupt protection. Unpublished entries remain structurally readable for preservation but cannot receive new actions, become resume candidates or be exported as published progress.

Writes use the existing native Web Locks API with non-waiting exclusive acquisition. Under the lock, the current revision is reread and compared with the caller's snapshot. Concurrent losers receive `locked` or `conflict`; an explicit fresh retry preserves different-lesson updates. There is no unprotected fallback when locks are absent. Valid clears and restores retain increasing local revisions, preventing stale cooperating tabs from resurrecting activity. Read/write/quota failures never report success; unverifiable recovery is explicit.

Resume remains read-only. It excludes empty, cleared, corrupt, unsupported, unreadable, unknown and unpublished data; reconciles grading revisions before considering verification; excludes completed lessons from the primary continuation target; clamps excessive future-clock skew; and breaks ties by challenge-before-lesson, then ID. No activity returns only the static introductory fallback.

## Backup and hostile import findings

- Export reads only the five known challenge keys and the lesson key, without enumerating storage. Theme and dormant ED-003 preferences remain outside the format.
- All five valid records export faithfully, including drafts, hints, solution state, historical completion and current stored verification. Missing data and tombstones do not make an otherwise complete export partial. Corrupt, future-version, unreadable records and excluded unpublished entries do. Reports identify challenge IDs/reasons or the lesson-activity record and excluded-entry count; reports never include draft source.
- Empty or fully unavailable data produces `no-data`, with completeness/availability reporting. Partially readable storage can still produce an explicitly partial backup. Oversized export is refused rather than producing an unimportable file.
- Imports enforce a 2 MiB byte limit, exact envelopes, supported versions, bounded entry counts, canonical validators, strict dates, duplicate detection and known-ID validity. Malformed known records reject the whole import. Unknown challenge IDs and excluded lesson entries are reported; nothing restorable rejects the import.
- Tests cover prototype payloads, 10,000-level nested hostile fields, maximum-size escaped drafts for all five challenges, excessive strings, invalid Unicode bytes/escapes, invalid revisions and inconsistent completion metadata. Parser and reader exceptions return codes without reflecting input or exception text.
- Accepted records are rebuilt from canonical fields. Valid Unicode and JSON-escaped UTF-16 units, including escaped lone surrogates permitted by the existing draft schema, are preserved losslessly. Invalid UTF-8 file bytes are rejected rather than substituted.
- Parsing, preview and export never write storage or execute learner code. Native browser tests restore executable-looking marker text and load it through the actual `ChallengeProgressSession`; the source remains inert.

## Grading revision and selective restore findings

Every accepted import removes current verification, even when the imported revision is current. Outdated grading revisions retain historical completion, reset incompatible verification/best-score evidence, and never manufacture completion. Incomplete or edited drafts cannot import a passing state. A subsequent genuine local grading result can establish new verification under the unchanged grading rules.

Restore previews are read-only, private, immutable snapshots. Only explicitly selected keys are planned. Execution requires literal confirmation, holds all selected locks in deterministic sorted order, and compares every raw target snapshot before writing. An actual open challenge session's native lease blocks restore. Forged, reused or stale previews cannot execute. A confirmed execution attempt consumes its preview; lock refusal therefore requires a new preview. Missing locks and canceled confirmation do not consume it.

All selected records are serialized and canonically validated before the first write. Local revisions, including tombstones and recoverable damaged lesson counters, determine the next revision; imported counters do not. Maximum safe integer exhaustion refuses the entire selection before any write. Lesson restore upserts selected incoming lessons while retaining other local lessons. Unselected challenges and unrelated storage keys remain untouched.

Each attempted write requires exact readback. On failure, attempted keys are checked in reverse order; unchanged keys are left alone, changed snapshots are restored and verified. Results distinguish complete rollback from `recoveryRequired` and list keys needing recovery. Unit tests cover quota failure after an earlier successful write, generic failures, readback mismatch and unsuccessful rollback. These cases are never reported as successful or atomic restores.

## Verification performed

Node 22.20.0, Yarn 1.22.22, Playwright core 1.64.1; Chromium 156.0.8078.4 and Firefox 157.0.

| Check | Final result |
| --- | --- |
| `yarn lint` | Passed, zero warnings |
| `yarn typecheck` | Passed; repeated successfully after restoring original `next-env.d.ts` |
| `yarn test` | **2,484 passed / 58 files** |
| `NEXT_PUBLIC_LAB_PREVIEW_MODE=local yarn build` | Passed, all routes static |
| `yarn build` (default production profile) | Passed, all routes static |
| `git diff --check` | Passed |

The default build initially failed because the sandbox denied Turbopack's CSS worker a local port. An approved unrestricted retry reused the cached failure. The cache was preserved by renaming `.next/cache/turbopack` to `.next/cache/turbopack-ed026-preserved`; no files were deleted. A fresh approved build then passed. No product configuration was changed to bypass the failure. The isolated HEAD fixture initially rejected an external dependency symlink; copying the already-installed dependencies into that fixture resolved it without an installation.

### Fresh browser results

| Suite | Chromium | Firefox |
| --- | ---: | ---: |
| **New native activity/concurrency/restore harness** | **40/40** | **40/40** |
| ED-024 integration | 231/231 | 231/231 |
| Experience, persistence and assistance | 136/136 | 136/136 |
| Grading programs across five challenges | 63/63 | 63/63 |
| Protocol v5 and stale/forged results | 65/65 | 65/65 |
| Curriculum, 119 lessons and learning modes | 24/24 | 24/24 |
| Navigation, responsive widths and themes | 171/171 | 171/171 |
| Automated accessibility scenarios | 9/9 | 9/9 |
| Compatibility gate and retry | 35/35 | 35/35 |
| Cleanup revision migration | 5/5 | 5/5 |
| ED-025 headers and diagnostics accessibility | 30/30 | 30/30 |
| ED-025 WebRTC realm security checks | 10/10 | 10/10 |
| No passive tracking, explicit local profile | 18/18 | 18/18 |
| No passive tracking, default production profile | 18/18 | 18/18 |

All listed checks passed with no reported application errors. Automated accessibility and integration axe scans reported zero violations. This is not a manual WCAG conformance assessment or assistive-technology sign-off.

The new harness bundles actual storage/restore/session modules into isolated loopback test pages using the already-installed Vite. The catalog is built on Node and only stripped serializable metadata reaches those pages. Two real tabs exercise native lock contention, explicit conflict/retry, storage events, stale actions after clear/restore, corrupt-record repair, active challenge leases, sorted restore locks, snapshot refusal, immutable plan execution and inert restored drafts. Fresh opaque-origin pages produce the browser's genuine `localStorage` getter `SecurityError`; reads and export report unavailable data correctly.

**Coverage distinction:** native locks, real localStorage, real cross-tab events and native opaque-origin denial were exercised in both engines. Missing-lock branches and deterministic quota/write/readback/rollback failures use explicitly injected environments around native storage; they do not claim the browser's real quota was exhausted. Unit suites separately use controlled lock/storage doubles. Browser/OS crashes were not simulated as proof of atomicity.

Inherited browser runners were executed unchanged with scratch working directories and read-only input symlinks, keeping their hard-coded `docs/ed-023` outputs outside protected history. The ED-024 runner's scratch copy changes only its hard-coded output prefix. No assertion was changed. Dedicated-host/full security matrices and deployment tooling were not rerun in this final audit because runtime, protocol, headers, host and configuration source remained unchanged; the relevant protocol, compatibility, header and WebRTC suites above were rerun. No WebKit or privileged system dependencies were installed.

Evidence is under `/tmp/explain-dev-ed026-final-audit/`: `lint.log`, `typecheck*.log`, `tests.log`, `build*.log`, per-suite/per-engine logs, `browser-work/docs/ed-023/` reports, native `chromium/concurrency/report.json` and `firefox/concurrency/report.json`, passive-tracking reports, and before/after asset JSON. Scratch evidence is ephemeral and is not staged or copied into historical QA directories.

## Performance and import boundaries

The actual import graph is tested: client-facing progress modules reach no packages, CodeMirror, Sucrase, Acorn, grading runtime, preview sandbox, registries, content, starter-code bundles or server catalog. The server catalog strips starter source. Existing client pages do not reach any new progress module. Built client chunks containing lesson-activity or backup markers: **0**.

A fresh default-profile build of pristine HEAD was created with `git archive` in a scratch directory, using copies of already-installed dependencies. Its actual parent-frame script bodies were measured on port 3119 and compared with the final repository build on port 3118, using the existing measurement tool with only the output directory/port adapted.

| Route | HEAD raw / gzip bytes | Final raw / gzip bytes | Delta raw / gzip |
| --- | ---: | ---: | ---: |
| `/frontend/react/use-ref` | 562,409 / 170,758 | 562,409 / 170,758 | **0 / 0** |
| `/frontend/react/use-state` | 562,409 / 170,758 | 562,409 / 170,758 | **0 / 0** |
| `/frontend/react/introduction-to-react` | 562,409 / 170,758 | 562,409 / 170,758 | **0 / 0** |
| `/practice` | 566,337 / 172,156 | 566,337 / 172,156 | **0 / 0** |
| `/practice/react/use-state-counter` | 1,073,707 / 341,622 | 1,073,707 / 341,622 | **0 / 0** |

## Preservation and final Git state

- `main`, HEAD `0295694`; index empty. No Git mutation commands were used.
- `next-env.d.ts` restored byte for byte; original SHA-256: `0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`.
- All 169 protected ED-023 artifacts match their resumed checkpoint hashes. Aggregate SHA-256 of the sorted path/hash ledger: `6d16c892e07bdc22a4bef363174a9d4bf11bd6b4341ee1d1e69fe0f9ec803b37`. Earlier scratch hashes did not survive the environment restart; no runner in this audit was directed to the protected artifact locations.
- All 1,249 tracked files match their resumed checkpoint bytes after restoring `next-env.d.ts`. That checkpoint already included the intended boundary-test addition; comparison with HEAD confirms it is the only tracked diff.
- Final worktree: one tracked modified test, 20 untracked intended Phase 2 files, and the 169 pre-existing untracked QA artifacts. Ignored build/runtime outputs remain generated; the last repository build is the default production profile.

### Exact intended inventory (21 files)

```text
docs/ed-026/backup-format.md
docs/ed-026/files.txt
docs/ed-026/lesson-activity.md
docs/ed-026/phase-2-architecture.md
docs/ed-026/phase-2-final-audit.md
docs/ed-026/phase-2-verification.md
docs/ed-026/restore-safety.md
docs/ed-026/tools/verify-concurrency.cjs
docs/ed-026/tools/verify-no-passive-tracking.cjs
src/components/lab/lazy-boundary.test.ts
src/lib/progress/backup.test.ts
src/lib/progress/backup.ts
src/lib/progress/catalog.ts
src/lib/progress/restore.test.ts
src/lib/progress/restore.ts
src/lib/progress/resume.test.ts
src/lib/progress/resume.ts
src/lib/progress/test-support.ts
src/lib/storage/lesson-activity.test.ts
src/lib/storage/lesson-activity.ts
src/lib/storage/local-environment.ts
```

## Remaining risks and scope limits

- localStorage has no multi-key transaction or crash-durability guarantee. A browser/OS crash or power loss can leave a mixed restore; no journal detects that interruption. Synchronous failure rollback is verified, but rollback can itself fail and then requires explicit recovery.
- Web Locks protect cooperating writers only. External scripts, extensions, devtools, key deletion, arbitrary revision rewrites and storage eviction are outside the retained revision-chain guarantee. Unknown corrupt activity history is refused rather than reset.
- Dates are browser-clock hints. Future skew is clamped for ordering, not treated as trustworthy learning evidence.
- File limits and current catalogs are bounded; the 2 MiB export limit can refuse larger future catalogs. Text-only injected import sources cannot validate original file bytes; browser Blob/File inputs use fatal byte decoding.
- Phase 3 controls, accessible import/restore recovery UI, `/progress`, and explicit lesson tracking controls remain unimplemented. Data APIs return explicit failure states but do not themselves provide UI warnings.
- Safari/WebKit, real-device behavior, manual keyboard/screen-reader verification of future controls and deployed dedicated-host/release validation remain outside this local audit. Existing ED-025 public-release blockers are unchanged.

No unresolved critical defect was found in the audited Phase 2 data foundation. A later commit must use the explicit 21-file inventory and exclude protected QA artifacts, generated outputs and `next-env.d.ts`.
