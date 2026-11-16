# ED-026 Phase 4 — Independent Final Audit Complete

**Verdict: COMMIT-READY for the audited local Phase 4 scope. Not a production-readiness claim.** Nothing is staged or committed. This report supersedes the implementation-stage verification counts and compares bundles against the required `0eab3d0` baseline. Historical reports are retained unchanged.

## 1. Baseline, complete diff and safety snapshot

Verified before editing: branch `main`, HEAD `0eab3d0a36c6b79abc2b543e86e9bed4c8facdae`, empty index, exactly **11 intended files** (four tracked modifications, seven new files). Fresh baseline: **2,504 tests / 61 files passed**. The current bytes matched the implementation-stage hash ledger, but the report was not treated as proof: the complete source/diff, all four reports, actual canonical engines, storage/lock helpers, dashboard readers and browser runner were reread.

All 11 paths were copied to `/tmp/explain-dev-ed026-phase4-final-audit/snapshot/`; each copy was read back and SHA-256 verified. `snapshot-manifest.json` records each path, category and original hash. A tracked-file ledger protects every other repository file. The **169 protected ED-023 artifacts** matched the original ledger before and after work. Original `next-env.d.ts` SHA-256: **`0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`**. It was preserved after every build using an exact original/generated-variant guard. The `semi: false` configuration, ignore rules and dependency files are unchanged.

## 2. Complete classification and final scope

| Path                                                | Category                | Audit disposition                                                      |
| --------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------- |
| `docs/ed-026/files.txt`                             | Required documentation  | Updated authoritative final inventory                                  |
| `docs/ed-026/phase-4-accessibility.md`              | Required documentation  | Historical implementation report preserved                             |
| `docs/ed-026/phase-4-implementation.md`             | Required documentation  | Historical integration plan/evidence preserved                         |
| `docs/ed-026/phase-4-performance.md`                | Required documentation  | Earlier d9a78c2 comparison preserved; corrected baseline below         |
| `docs/ed-026/phase-4-verification.md`               | Required documentation  | Historical 174-check report preserved                                  |
| `docs/ed-026/tools/verify-phase4.cjs`               | Required test           | Extended with independent edge cases and canonical download validation |
| `src/components/lab/lazy-boundary.test.ts`          | Required test           | Existing Phase 4 additions preserved; no assertions weakened           |
| `src/components/progress/backup-recovery-tools.tsx` | Required implementation | Two reproduced export defects minimally fixed                          |
| `src/components/progress/backup-recovery.tsx`       | Required implementation | Lazy launcher preserved                                                |
| `src/components/progress/progress-dashboard.tsx`    | Required implementation | Canonical-reader integration preserved                                 |
| `src/components/progress/progress-ssr.test.ts`      | Required test           | SSR boundary additions preserved                                       |
| `docs/ed-026/phase-4-final-audit.md`                | Required documentation  | New independent report                                                 |

Initial classification: **3 implementation, 3 test, 5 documentation; zero mixed/unnecessary/unexpected files**. Final classification: **3 implementation, 3 test, 6 documentation = 12 files** (four tracked modifications, eight new files). The report adds a justified twelfth file; no artificial 11-file cap was imposed. [files.txt](files.txt) is exact.

Relative to the verified working-tree snapshot, only the tools implementation, its browser runner and the inventory changed; this report is new. All other initial feature files remain byte-identical. No canonical engine, lesson, grading, protocol v5, sandbox, security header, theme/preference module, package/lockfile or unrelated formatting changed. No generated output is in scope. No dependency installation, repository-wide formatting, reset, restore, stash, clean or deletion was performed.

## 3. Independent method and confirmed defects

Source review traced data from native File selection through the canonical UTF-8/schema reader, private validated-data ref, read-only preview, one-use capability and actual write/readback result. Fresh unit tests, both production profiles and new disposable Chromium/Firefox contexts were used. Probes were run against the unmodified implementation before code edits. Fault injection is explicitly distinguished from native behavior; no production test hooks or substitute storage engine were added.

### F1 — An export could download JSON the importer rejected

With valid saved progress and a Date constructor explicitly returning `+010000-01-01T00:00:00.000Z`, **both engines downloaded a file whose exact text the canonical importer rejected as `invalid`**. The exporter creates its timestamp using `toISOString`, while the existing import schema accepts four-digit years. This is an out-of-schema-clock edge case, not a claim that normal clocks fail.

Minimal fix: the UI calls existing `parseBackupText(result.json, catalog)` immediately before Blob allocation. If validation fails, it displays a fixed device-date/saved-progress error and creates no download. This is the canonical validator, not a second parser or format. The committed engine/API remains unchanged; the UI boundary closes the demonstrated gap without rewriting the foundation. Complete and partial downloaded bytes are independently passed back to the real canonical importer in browser tests.

### F2 — Early download setup failure leaked a Blob URL

Both engines allocated a real native Blob URL; an explicitly injected anchor-creation `SecurityError` then entered the existing error handler before URL cleanup was registered. After 1.2 seconds, each page reported **created=1, revoked=0**. Repeated failures could retain backup data until the document closed.

Minimal fix: move the existing cleanup timer registration immediately after URL allocation, before anchor creation/assignment. The timer retains the URL only; unmount still clears timers and revokes pending URLs. There is no new abstraction or persisted resource state. Expanded tests exercise URL-allocation failure, anchor-creation failure, activation failure, repeated exports and cleanup on close.

Before fixes, each six-check probe had exactly these two failures in Chromium and Firefox, with no application errors or storage mutations. Original reports/logs are preserved in `confirmed-before-fixes/`. After fixes the same probes pass **6/6 per engine**. Failed runs are not counted as passing evidence.

No other production defect was reproduced. Further changes are verification coverage and this report only.

## 4. Export integrity and completeness semantics

The only user download path calls canonical `createBackup`, then canonical import validation, then downloads the exact canonical JSON via Blob. Valid challenges and published lesson activity are included; theme, preferences and unrelated keys are excluded. Absent/cleared records are distinct from unreadable/corrupt/future-version records. Empty/failed exports do not create empty files. Partial exports identify omitted IDs/categories, require a separate initially unchecked acknowledgment and explicit download action, and remain labeled partial afterward. Cancellation/repeated clicks do not bypass acknowledgment or mutate progress.

Complete/partial downloads round-trip through the canonical importer. Filename safety is based on the now-validated four-digit-year ISO date and fixed prefix/suffix. Failure messages never quote source/parser content. URL cleanup passes normal, early-failure and unmount checks. Oversized-export refusal is exercised by existing engine tests using eight synthetic maximum-size records; the current five-challenge catalog has bounded smaller exports. The UI does not fabricate an oversized export via production hooks. Native oversized import files are separately exercised end to end.

**Valid v1 format is not proof of original completeness.** The format contains no omission/completeness field. Every validated import preview explains this, even with zero unknown IDs. Restorable counts, unknown/skipped counts and export-time partial warnings are separate concepts. No completeness field or new format was invented. Missing records are not deletions; backup captures saved progress, not pending unsaved editor text.

## 5. Import and read-only preview

`readBackupFile` enforces declared/actual 2 MiB bounds, fatal UTF-8 decoding and canonical schema validation. Actual browser tests reject invalid/empty JSON, oversized files before reading, malformed UTF-8, UTF-16 JSON, unsupported versions, missing/unexpected fields, duplicate challenge IDs, invalid known records, 50,001-character drafts, malformed grading revisions, invalid lesson activity/timestamps, wrong envelope types and prototype-pollution payloads. Native File metadata bounds and malformed injected byte-reader metadata are additionally covered by engine tests. MIME/extension are usability hints: valid canonical bytes with a text/plain extension are deliberately accepted.

Unknown challenge IDs and unknown/unpublished lesson counts are reported and excluded. Invalid known data rejects the whole import. Unknown-only data with no restorable entries is rejected. Messages are fixed codes mapped to text, with no raw parser errors or source. No imported draft executes, renders or reaches browser logs. The v1 completeness warning remains visible for valid files.

File selection, validation and preview perform **zero progress writes** in actual browser instrumentation and exact before/after comparisons. Selection defaults to none. Preview shows canonical current/incoming states, lesson added/replaced/kept counts and explicit invalid-local-record replacement warnings. Imported draft source is not displayed. File replacement clears the old confirmation/capability/selection; racing old reads cannot resurrect it. Cancel/close/finished attempts release sensitive refs and chooser values. No file content is stored in another browser key or global application state.

## 6. Selection, confirmation and capabilities

Selection matches the canonical contract exactly: individual known challenges and lesson activity as one category. Empty/unknown/duplicate/malformed runtime selections are independently rejected in existing engine tests before storage access. UI controls do not invent per-lesson granularity.

The actual `RestorePreview` identity is retained in a private ref and passed unchanged. The committed engine's module-private WeakMap captures canonical copies and freezes reviewed metadata. Literal `confirmed: true` is required; forged/cloned/reused previews and malformed confirmation are covered by executed unit tests. The UI also checks confirmation, displayed review, summary, capability and synchronous busy state; it consumes its ref before awaiting the engine, including when the engine would leave a missing-lock capability reusable.

Browser cases verify one/multiple/lesson-only/mixed selections, double clicks, cancel/reopen, file replacement during confirmation and an out-of-band checkbox change behind an open dialog. The latter invalidates the capability: stale confirmed state causes no write or success. No security claim relies solely on disabled buttons. Normal keyboard-only file selection, selection, review, acknowledgment and final restore all work. Unselected and missing records remain unchanged.

## 7. Native concurrency, verification and restore outcomes

Fresh real localStorage and native Web Locks are used for stale previews, cross-tab changes, an actual Coding Lab editor lease and simultaneous restore tabs. The actual editor blocks restore without changes; closing it permits a freshly revalidated attempt. Two concurrent restore tabs yield exactly one success and one explicit refusal, with one revision increment. The canonical sorted locks, task checkpoints, snapshot checks, output validation and readback were inspected; no unlocked fallback or automatic conflict retry exists.

Current draft verification is always removed by canonical import and again by restore serialization. Valid historical completion/hints/solution state are preserved according to revision rules. Imported counters never determine the next local write revision. Lesson-only restoration leaves challenge verification untouched and says so. Same-tab refresh invokes the existing canonical readers; native events update other tabs and resume/status summaries. No second progress store exists.

| Actual engine outcome                      | UI assessment                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `restored` after verified readback         | Success counts, skipped counts and verification invalidation; never claims grading ran |
| Stale snapshot / held lock / missing locks | Clear refusal, no silent overwrite, fresh file/preview required                        |
| Failed write with `rollback: complete`     | Explicit failed restore with verified rollback, not success                            |
| Failed/unverified rollback                 | Prominent recovery warning; no intact-data claim, automatic retry or timeout dismissal |
| Unavailable/unexpected coordination result | Conservatively requests inspection rather than promising nothing changed               |
| Cancel                                     | No write; validated data/preview discarded                                             |

Quota failure, readback mismatch, second-write failure and rollback denial are labeled injected browser faults; normal/stale/editor/two-tab cases use native APIs. Recovery guidance says stop editing affected challenges, preserve the original file, inspect current progress and revalidate before another attempt. Source review confirms no timer hides that warning; only subsequent explicit flow actions clear it.

**Browser/process interruption is not crash-atomic.** Individual localStorage keys can be valid while a multi-key operation leaves a mix of old/new records. The engine has no durable journal, cannot reliably detect a killed process and cannot promise disk durability or protect against writers that ignore the locks. No live-crash atomicity result or transactional guarantee is claimed.

## 8. Privacy, security and architecture

The new code contains no upload, telemetry, fetch, unsafe navigation, HTML injection or learner-code evaluation path. Download is a local Blob; import is a native local File read. Browser traffic monitoring distinguishes ordinary application/static GETs from POST/PUT/PATCH, sensitive URL/body canaries and outgoing socket frames. No backup uploads or draft canaries appeared in requests, socket frames, console or error messages. Exact comparisons preserve theme, dormant preferences, foreign keys and all unselected progress. Prototype payloads leave Object.prototype unchanged.

The `/progress` route remains a Server Component. Its stripped canonical catalog is serializable; client imports of catalog types erase. The separate launcher loads tools only on an explicit action. Read-only subscription caches remain authoritative reader views, not persisted stores. Import graphs and loaded-script scans exclude backup/restore from lessons and Coding Lab, and exclude editor/compiler/grading/sandbox modules from the dashboard/tools. All 119 lesson routes/content and five challenge definitions remain unchanged. Protocol v5, execution boundaries and security headers are unchanged and their regressions pass.

## 9. Actual verification after fixes

| Check                                         | Result                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| Fresh baseline units                          | 2,504 / 61 files passed                                                  |
| Units after fixes                             | **2,504 / 61 files passed**                                              |
| Lint                                          | Passed, zero warnings                                                    |
| Typecheck                                     | Passed, repeated after original next-env restoration                     |
| Scoped Prettier                               | Passed on implementation, tests and this report; no repository-wide pass |
| Local-profile production build                | Passed, 132 static outputs                                               |
| Default production build                      | Passed, 132 static outputs                                               |
| Fresh pristine 0eab3d0 default baseline build | Passed, 132 static outputs                                               |
| git diff --check / final scope                | Passed; 12 explained files, empty index                                  |

| Fresh browser suite                             |    Chromium |     Firefox |
| ----------------------------------------------- | ----------: | ----------: |
| Expanded Phase 4 full matrix, local profile     | **222/222** | **222/222** |
| Expanded default-profile core matrix            | **108/108** | **108/108** |
| Original independent defect probes, after fixes |         6/6 |         6/6 |
| Native storage/concurrency                      |       40/40 |       40/40 |
| Phase 3 dashboard/activity                      |     131/131 |     131/131 |
| Lesson/practice integration                     |     231/231 |     231/231 |
| Experience/persistence/assistance               |     136/136 |     136/136 |
| Grading                                         |       63/63 |       63/63 |
| Protocol v5/stale results                       |       65/65 |       65/65 |
| Curriculum/modes                                |       24/24 |       24/24 |
| Navigation/themes                               |     171/171 |     171/171 |
| Existing accessibility                          |         9/9 |         9/9 |
| Compatibility/retry                             |       35/35 |       35/35 |
| Cleanup migration                               |         5/5 |         5/5 |
| ED-025 headers/diagnostics                      |       30/30 |       30/30 |
| ED-025 WebRTC restrictions                      |       10/10 |       10/10 |
| Passive tracking, local/default                 |  18/18 each |  18/18 each |

All final runs have zero failures/application errors. No assertion was weakened. Added coverage explains the increase from the prior 174/60 browser counts; unit count is unchanged because the new regressions exercise the real UI in browsers. Node 22.20.0, Yarn 1.22.22, installed Playwright core 1.64.1, Chromium 156.0.8078.4 and Firefox 157.0 were used. Legacy runners write through a scratch cwd/report path; protected artifacts are never test output targets.

## 10. Accessibility

Five widths (360, 390, 768, 1024, 1440), both themes and reduced motion pass native keyboard/dialog/focus and viewport checks. File labels/descriptions, selection labels, explicit acknowledgment, modal title/description, focus trapping/restoration, readable statuses and alert warnings were inspected. Keyboard-only native file picker through confirmed restore succeeds. Shared targets fit the viewport and meet the tested 44px minimum. Mobile-light Chromium and desktop-dark Firefox confirmation screenshots were visually inspected, including visible focus and wrapping.

**26 full-matrix axe scans per engine, zero violations**; default-profile coverage adds **five scans per engine**, also zero violations. These include partial/future/unpublished export warnings, invalid-file alerts and recovery-required state. Existing accessibility suites pass separately. Incomplete axe items remain manual-review tasks. No manual screen-reader, forced-colors, 200% zoom, real-device or Safari/WebKit verification is claimed; this is not WCAG certification. No WebKit/system dependencies were installed.

## 11. Fresh bundle measurements against 0eab3d0

Both sides are fresh equivalent default-profile production builds using the same installed dependencies. The baseline was built from `git archive 0eab3d0` in a separate directory. Parent-frame script bodies are measured with gzip level 9 per script, including framework/shared code and existing prefetch. These are not network timings or Core Web Vitals.

| Route / state                                            | 0eab3d0 raw / gzip bytes |  Final raw / gzip bytes |                                       Delta raw / gzip bytes |
| -------------------------------------------------------- | -----------------------: | ----------------------: | -----------------------------------------------------------: |
| /progress, closed                                        |        575,889 / 174,288 |   **578,391 / 175,555** |                                          **+2,502 / +1,267** |
| /progress, explicitly opened                             |          No backup tools |   **606,517 / 184,054** | **+28,126 / +8,499 after opening**, relative to final closed |
| Representative lesson (all three measured lessons match) |        572,935 / 173,907 |   **573,546 / 174,558** |                                              **+611 / +651** |
| Practice directory                                       |        567,121 / 172,362 |   **567,337 / 172,910** |                                              **+216 / +548** |
| Counter                                                  |      1,084,020 / 344,724 | **1,084,631 / 345,375** |                                              **+611 / +651** |

The opened total is +30,628 raw/+9,766 gzip relative to the old cold dashboard; no old open-tools state existed. This table deliberately replaces the earlier d9a78c2 comparison rather than charging the formatting commit to Phase 4.

Shared accounting from fresh inventories: existing common chunks total 276,658/79,262 before and 276,874/79,810 after (**+216/+548**). Existing Radix dialog code is extracted from the mobile-navigation boundary, so independent gzip dictionaries/registration change without a new library. The lesson hook/storage chunk is 18,680/6,413 before and 19,075/6,516 after (**+395/+103**), split to expose existing canonical helpers to the lazy consumer. Their sum exactly accounts for lessons/Counter **+611/+651**. Source graphs and script bodies show no backup engine in those routes. Practice loads only the common change; progress adds its small launcher/route chunk. The ~28KB raw tools/codec/restore chunk is fetched only after Manage backups. Compared with the pre-audit tools chunk, both fixes add only 197 raw/56 gzip bytes; the cold page changes only by a two-byte gzip chunk-reference effect. No safety check was removed for size.

Backup/restore markers occur only in the opened tools chunk. Editor/grading markers occur only on Counter; no CodeMirror, Sucrase, Acorn, grading or sandbox module enters the dashboard. Fresh before/after inventories and marker results are in the independent scratch directory. No deployed-performance or zero-growth claim is made.

## 12. Final preservation, limits and verdict

Final branch/HEAD remain **main / 0eab3d0a36c6b79abc2b543e86e9bed4c8facdae**. Exactly **12 intended files**, four tracked modifications/eight new files, plus the separate **169 unchanged pre-existing untracked ED-023 artifacts**. Index empty; no deletions/generated output in the intended diff. Original next-env bytes, semi:false config, dependency/ignore files and every unrelated tracked file match their ledgers. No staging, commit, push, merge, tag, deployment, install, broad formatting or Phase 5 work occurred.

Evidence is scratch-only under `/tmp/explain-dev-ed026-phase4-final-audit/`: verified snapshot/classification, before-fix probe failures, final probes/matrices, regression outputs, new baseline build, asset inventories and final hash/scope review. Historical Phase 2/3/4 evidence is preserved. Temporary evidence is ephemeral and excluded from the intended inventory.

Remaining limits are explicit design/release limits: unknown original v1 completeness, local-only/evictable storage, unsaved editor text outside backups, no crash-safe multi-key restore or disk-durability guarantee, no coordination with uncooperative writers, unverified Safari/real devices/manual assistive technology/deployed origins, and the existing ED-025 production release blockers. The UI now rejects any generated export the canonical importer would refuse; direct helper callers still need a valid export environment or equivalent boundary validation. No currently exposed download path bypasses that guard.

**COMMIT-READY for this tested local milestone.** Both reproduced defects are fixed, all required local checks pass, and no important Phase 4 audit issue remains unresolved in the tested environments. This verdict does not authorize a commit or establish production readiness. Stop here; do not start Phase 5.
