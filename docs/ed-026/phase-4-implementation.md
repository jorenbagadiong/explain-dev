# ED-026 Phase 4 integration plan

**ED-026 Phase 4 — Locally implemented, pending final audit.** No commit or deployment is authorized. The plan below was recorded after inspecting committed APIs and before application edits. Final behavior and evidence are recorded at the end.

## Verified starting state

`main` at `0eab3d0a36c6b79abc2b543e86e9bed4c8facdae`, the user-authorized standalone Prettier commit immediately after expected `d9a78c2`. The tracked tree/index are clean. The 169 untracked ED-023 artifacts match their protected hashes; `next-env.d.ts` matches its original bytes. React 19, Next 16, TypeScript strict and the unchanged `semi: false` config are present. Baseline unit results are recorded in phase-4-verification.md.

## Committed contracts inspected before code changes

- `createBackup(environment, catalog)` reads known keys and returns `{ok, json, bytes, backup, report}` or no-data/too-large. Only its canonical JSON is downloaded. The report distinguishes invalid/unsupported/unavailable omissions from absent/cleared data and unpublished lesson exclusions.
- `readBackupFile(file, catalog)` checks the 2 MiB limit before reading, decodes an ArrayBuffer with fatal UTF-8, then delegates to `parseBackupText`. It returns bounded error codes, a canonical `ValidatedBackup` and unknown-ID report. It never writes or echoes parser text.
- `previewRestore(backup, {challengeIds, lessonActivity}, environment, catalog)` captures immutable reviewed metadata and snapshots in a private one-use WeakMap plan. Selection is individual challenges plus lesson activity as one category; lessons merge by ID, selected challenges replace their records. No writes occur during preview.
- `executeRestore(preview, {confirmed: true}, environment)` uses the actual preview identity. It acquires sorted native locks, checks snapshots, validates all outputs, writes/readbacks and reports restored/refused/failed/canceled. Failed writes return verified rollback or recovery-required; those cannot be shown as success. Missing locks and contention have no unlocked fallback. The Phase 3 task-checkpoint correction remains intact.
- The dashboard uses canonical lesson and challenge read subscriptions. Its existing refresh functions can update same-tab summaries after restoration; native storage events serve other tabs. The catalog is constructed server-side and passed as stripped serializable props.

## API gaps and decisions

Canonical v1 backups do **not** contain an export completeness flag or omission report. Import therefore cannot truthfully reconstruct whether the exporting browser omitted records. Preserve the format: always explain that a file may be partial, show validated unknown/skipped data, and state that missing records are not deleted. No invented format fields or serializer are needed.

Read/preview APIs already provide the required strict contracts. No production engine change is planned. UI errors map typed codes to fixed messages, never imported draft contents. No per-lesson restore selection is invented.

## Smallest integration

Add a lightweight client launcher inside the existing dashboard. It renders a modest Backup & Recovery section and privacy text; backup/restore modules and Radix dialog load only after an explicit Manage backups action. A separate tools component owns short-lived export/import state. No lesson or Coding Lab route imports this island.

Complete exports use Blob downloads and promptly revoked object URLs. Partial exports require a separate unchecked acknowledgment and explicit Download Partial Backup action. Import keeps canonical validated data in component-local refs, uses a generation guard for racing file reads, defaults to no selection, and opens an accessible confirmation dialog only after read-only preview succeeds. Closing/canceling discards the preview. Execution synchronously consumes the UI capability and guards double submission. Every finished attempt clears imported data; another attempt requires file revalidation and a fresh preview. No automatic retry/repair occurs.

Confirmation names affected records, invalid local replacements, verification invalidation, lesson merge counts and interruption risk. Outcomes distinguish no-write refusals, verified rollback and recovery-required. Dashboard readers refresh after the engine resolves, including uncertain failures so the user can inspect actual state. Restored drafts never execute.

## Verification and scope plan

Verify exact new-file scope, scoped Prettier, lint, typecheck, full units and both production profiles. Add actual Chromium/Firefox user-flow tests using native storage/locks, downloads/file inputs, keyboard/dialog/focus, five viewport sizes/themes, axe, concurrency and explicitly labeled storage fault injection. Reuse canonical malformed-selection/capability/rollback tests and existing regression runners. Measure fresh default-profile assets against `d9a78c2`, retaining formatting baseline differences separately where useful. Keep reports in scratch; preserve protected history and original next-env bytes after builds. No dependencies, global formatting, production sandbox/protocol/header changes, automatic backups or cloud requests.

## Implemented behavior and final scope

Exactly 11 paths are listed in [files.txt](files.txt): two new UI modules, three existing dashboard/boundary/SSR integration files, one actual-browser runner, four Phase 4 reports and the inventory itself. No Phase 2/3 report, engine, storage service, challenge definition, protocol, sandbox, security header, package/lockfile, theme or preference module changed. No dependency or repository-wide formatting was run.

The launcher is server-renderable and performs the tools import only on the Manage backups event, with loading, failure/retry and close-focus handling. The tools component uses the existing Radix dialog dependency and shared buttons/tokens. The dashboard refresh callback reuses canonical lesson/challenge readers; /progress remains a Server Component route and the other routes have no tools import.

Export only uses createBackup's JSON. Complete exports request a dated device download immediately. Partial exports list omitted IDs/categories, require an initially unchecked acknowledgment and a separate Download Partial Backup action. Failure produces no empty download. Object URLs are revoked after download initiation or on unmount; raw strings stay in local transient flow refs. Only saved progress is included, not unsaved editor changes. No storage is repaired and no backup is uploaded or stored in localStorage.

Import calls readBackupFile on the native File: declared/actual byte limits and fatal UTF-8 are canonical. Bounded fixed messages hide parser details and draft contents. A generation guard rejects late results after replacement/cancel/unmount. Validation metadata is separate from the component-local canonical validated data. The chooser value, validated data, preview capability and selection clear on cancellation/completion; another execution attempt requires choosing/revalidating the file and a new preview.

Selections default to none. The canonical read-only preview appears in a named, described, focus-trapped confirmation dialog. It summarizes selected challenges/current/incoming states, lesson upsert counts, invalid local replacement, verification invalidation and interruption risk. Closing the dialog cancels the full import, never confirms. The separate checkbox/action is required. Busy and capability refs guard double submissions; the actual one-use engine preview identity is passed unchanged. No plan is forged or silently retried.

Outcomes preserve the engine distinction: success counts plus skipped-record counts; stale/held/missing-lock refusals; failed restore with verified rollback; and prominent recovery-required with stop-editing/preserve/inspect/revalidate instructions. Unavailable/unexpected outcomes conservatively avoid claiming data is intact. All completed attempts release imported data and reread actual canonical progress, including uncertain failures. Lesson-only success/confirmation explicitly leave challenge verification unchanged. Challenges restored from a backup are never described as currently verified or as having run tests.

All missing/unselected records, theme/preferences and unrelated keys remain untouched in browser tests. Unknown challenges are listed; unknown/unpublished lesson counts are shown without broken links. The v1 completeness limitation remains explicit rather than changing the format. A browser/process crash during multi-key restore may leave mixed valid records; no transaction journal, automatic recovery or crash-safe guarantee was introduced.

See [verification](phase-4-verification.md), [accessibility](phase-4-accessibility.md) and [performance](phase-4-performance.md). Locally ready for independent final audit; no staging, commit, push, merge, tag, deployment or later-phase implementation occurred.
