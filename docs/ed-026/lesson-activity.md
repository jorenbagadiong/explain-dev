# Lesson activity (ED-026)

Module: [`src/lib/storage/lesson-activity.ts`](../../src/lib/storage/lesson-activity.ts). Key: `explain-dev:v1:lesson-activity`.

## Principle

Only an explicit learner action records lesson activity. Opening, navigating to, scrolling, reading time, visibility and mode switches never write anything. Completion is something the learner states and can reverse; it is never inferred.

## Schema (version 1)

```json
{
  "version": 1,
  "writeRevision": 3,
  "lessons": [
    {
      "lessonId": "use-state",
      "status": "completed",
      "startedAt": "2026-11-15T09:00:00.000Z",
      "completedAt": "2026-11-15T09:40:00.000Z",
      "updatedAt": "2026-11-15T09:40:00.000Z",
      "mode": "learn"
    }
  ]
}
```

Cleared tombstone: `{ "version": 1, "cleared": true, "writeRevision": 4 }`.

| Field | Rule |
| --- | --- |
| `version` | Exactly `1`; a higher number decodes as **unsupported** and is never overwritten |
| `writeRevision` | Safe integer ≥ 1, increases on every write including clears |
| `lessons` | Array, ≤ 1,000 entries, unique `lessonId`s |
| `lessonId` | Lowercase slug ≤ 64 characters (no paths or URLs) |
| `status` | `"started"` (then `completedAt` must be `null`) or `"completed"` (then `completedAt` must be a date) |
| `startedAt`, `updatedAt`, `completedAt` | Strict `YYYY-MM-DDTHH:mm:ss.sssZ` that round-trips through `Date` |
| `mode` | `"learn"`, `"review"`, `"interview"` or `null`: the article mode at the time of the action |

Every object must be a plain object with exactly these keys (so `__proto__`, `constructor` or any extra key is rejected). Raw records over 200,000 characters are invalid. Dates are browser-clock hints, not evidence.

### "Opened" versus started/completed

"Opened" is intentionally **not stored**. A lesson with no entry reads as `not-started` whether or not it was opened. `started` and `completed` exist only after an explicit action. `updatedAt` is the last meaningful (explicit) activity.

### Unknown and unpublished lessons

The decoder checks ID shape, not publication, so a record stays valid if a lesson is later unpublished; such entries are preserved on rewrite but never surfaced: `deriveLessonStatus` returns `not-started`, `lastLessonActivity` and resume skip them, export excludes them (and reports the backup as partial), and new actions on unpublished IDs are refused before storage or locks are touched.

## Actions (pure)

| Action | not started | started | completed |
| --- | --- | --- | --- |
| `start` | → started | refreshes `updatedAt`/`mode` | unchanged (never regresses) |
| `complete` | → completed (`startedAt` = now) | → completed (keeps `startedAt`) | unchanged |
| `uncomplete` | unchanged | unchanged | → started (`completedAt` = null) |

No-op actions return the same array and cause no write. Derivations: `deriveLessonStatus`, `lastLessonActivity` (latest `updatedAt`, ties by lesson ID).

## Writes and concurrency

`updateLessonActivity` and `clearLessonActivity` each:

1. Refuse with `locks-unavailable` if Web Locks are missing (never write unprotected).
2. Acquire the `explain-dev:v1:lesson-activity` lock without waiting; `locked` if another tab holds it.
3. Re-read storage under the lock. `invalid`/`unsupported` records are never overwritten.
4. Compare the stored `writeRevision` with the caller's `expectedRevision` (the snapshot the learner acted on). A mismatch is a visible `conflict`, never last-writer-wins.
5. Write and require exact readback. On mismatch, restore the previous raw value and verify that rollback. Verified rollback reports `readback-mismatch`; failed or unverifiable rollback reports `recovery-required`. Quota and access failures are reported as `quota`/`unavailable`.

Unlike the challenge session, there is no long-lived in-memory copy: every operation re-reads under the lock, so a stale tab can only fail with `conflict`. `subscribeLessonActivity` (storage + pageshow events) lets a future UI refresh its snapshot.

## Clearing and tombstones

Clearing writes the data-free tombstone (as ED-021 does per challenge) instead of removing the key. Cooperating writers keep `writeRevision` increasing, so stale actions after clear or restore fail with `conflict`. One tombstone covers all lessons. Clearing a corrupt record requires explicit `discardInvalid` and a recoverable, own, safe positive `writeRevision` on a bounded version-1 object. Repair increments that revision instead of restarting at 1. Unknown revision history reports `recovery-required` without writing; exhausted safe integers also refuse writes. Future-version records are never cleared.

This guarantee covers the app's cooperating writers and retained revision history. Direct key deletion, arbitrary record rewrites by other scripts or devtools, browser eviction, and interrupted storage durability are outside Web Locks protection. No schema or second progress store was added.
