# Selective restore safety (ED-026)

Module: [`src/lib/progress/restore.ts`](../../src/lib/progress/restore.ts). The selection UI is a later phase; this is the engine.

## API

1. `previewRestore(validatedBackup, { challengeIds, lessonActivity }, environment, catalog)` is **read-only**. Selection must be a plain object with exactly a string-array `challengeIds` and boolean `lessonActivity`; malformed runtime input reports `invalid-selection` before accessing storage. It rejects empty, duplicate or out-of-backup selections and unavailable storage, refuses (`unsupported-current`) to replace any future-version record, flags recoverable corrupt records in `replacesInvalid` so replacing them is never silent, and returns current-versus-incoming state per challenge (state, status, last edit, `revisionChanged`, `verificationRemoved`) and lesson counts (`added`, `replaced`, `kept`). It snapshots the current raw value of every target key. Corrupt lesson activity without a recoverable safe version-1 revision reports `recovery-required` rather than resetting its history.
2. `executeRestore(preview, { confirmed }, environment)` writes only with `confirmed: true` (otherwise, including missing or malformed confirmation, `canceled`, nothing touched, preview still usable).

The write plan lives in a module-private `WeakMap` keyed by the preview object. It captures canonical copies of imported records, nested completion evidence, lesson entries and challenge definitions. Confirmation metadata is deeply frozen. Later mutations of caller-owned import, catalog or selection objects cannot change the reviewed plan. Callers cannot forge a plan, and a confirmed execution attempt consumes the preview before lock acquisition (`invalid-preview` on replay); cancellation and unavailable locks leave it usable.

## Execution

1. `locks-unavailable` if Web Locks are missing.
2. Acquire every target lock without waiting, **in sorted name order**: the per-challenge names already held by open Coding Lab sessions (`explain-dev:v1:challenge-progress:<id>`) and `explain-dev:v1:lesson-activity`. If any is held, nothing runs and every acquired lock is released (`locked`, with the blocking ID). Active Coding Lab sessions are never bypassed.
3. Synchronously, while all locks are held:
   1. Re-read every target and compare with the preview snapshot (`changed` on any difference, nothing written).
   2. Build every new record and validate it with the canonical validator before the first write. Challenges: imported verification stays removed, `savedAt` = now, `writeRevision` = previous (including a tombstone's) + 1. Lesson activity: per-lesson upsert (backup entries replace the same lesson; other local lessons kept), `writeRevision` + 1, including a recovered damaged version-1 revision. Unsafe revision increments refuse the whole selection before any write. Imported revision counters never determine the next local revision.
   3. Write each record, then read it back and require an exact match.
4. Release all locks.

Only selected keys are ever written. Unselected challenges, the dormant preferences, the theme and every unrelated key are untouched (asserted in tests). Learner code is never run.

## Failure and rollback

On the first write, readback or access failure, writing stops immediately. Every attempted key (in reverse order) is checked: a key that still holds its snapshot is left alone (a failed `setItem` does not change the value); otherwise the snapshot is restored (`removeItem` if it did not exist) and verified. The result is always `failed` with `reason` (`quota`, `unavailable`, `readback-mismatch`), the failing ID, `rollback: "complete" | "failed"`, `recoveryRequired`, and `keysNeedingRecovery`. Partial restores are never reported as success.

| Scenario | Result |
| --- | --- |
| Confirmation false | `canceled`, no locks, no writes |
| Coding Lab tab open on a selected challenge | `refused: locked`, no writes |
| Web Locks unavailable | `refused: locks-unavailable` |
| Target edited in another tab after preview | `refused: changed`, no writes |
| Quota or access failure mid-restore | `failed`, earlier writes rolled back and verified |
| Readback mismatch | `failed`, rollback attempted and verified |
| Rollback cannot restore a key | `failed`, `recoveryRequired: true`, keys listed |

## Limitations (stated, not hidden)

- **localStorage has no multi-key transactions.** This is not atomic. Web Locks exclude only cooperating writers (this app's challenge sessions, lesson activity writers and restores); devtools, extensions or other scripts on the origin are not excluded.
- **Synchronous window.** From snapshot check to final readback the work is one synchronous task, so a reload, navigation or other script on the page cannot interleave. A browser or OS crash, killed process or power loss can still stop it partway; the result is a mix of old and new records, each individually valid, with no in-app record that a restore was interrupted.
- **Durability.** Browsers persist localStorage to disk asynchronously; a completed write is not guaranteed durable after a crash.
- **Rollback can fail** for the same reason the write failed (quota, revoked access); that case is reported as recovery-required, never as success.
- **No journal.** This phase adds no persisted transaction journal. Crash-interrupted multi-key restores therefore cannot be reliably detected or recovered automatically. A journal and its own recovery protocol would need a separate design if crash detection becomes a requirement.
