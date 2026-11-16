# Backup format and resume ordering (ED-026)

Module: [`src/lib/progress/backup.ts`](../../src/lib/progress/backup.ts). The codec returns validated data and reports; the download/upload UI is a later phase. Nothing is ever sent over the network.

## Envelope (format version 1)

```json
{
  "format": "explain-dev-backup",
  "formatVersion": 1,
  "exportedAt": "2026-11-15T09:00:00.000Z",
  "challenges": [ { "version": 1, "challengeId": "react-use-state-counter", "…": "canonical ED-021 record" } ],
  "lessonActivity": { "version": 1, "lessons": [ { "lessonId": "use-state", "status": "completed", "…": "…" } ] }
}
```

`lessonActivity` is `null` when there is none. `challenges` is an array (never an object keyed by ID, so an ID cannot become a prototype key). Exactly these five top-level keys are allowed.

**Never included:** theme, the dormant ED-003 preferences, cookies, any other localStorage key, build/runtime compatibility identity, preview-host or session data, secrets, tombstones, corrupt or future-version records, unpublished lesson IDs.

## Export and completeness

`createBackup(environment, catalog)` reads exactly the five challenge keys and the lesson activity key.

| Local state | Challenge result | Lesson result | Makes the backup partial |
| --- | --- | --- | --- |
| Valid record | Included as stored (draft, historical completion, current verification, best score, hints, solution-viewed flag) | Published entries included | — |
| No record | `not-saved` | `none` | No |
| Cleared tombstone | `cleared` | `cleared` | No |
| Corrupt | `invalid` | `invalid` | **Yes** |
| Future version | `unsupported` | `unsupported` | **Yes** |
| Storage read throws | `unavailable` | `unavailable` | **Yes** |
| Entries for unpublished lessons | — | excluded, counted in `excludedUnpublished` | **Yes** |

The report has `complete` (nothing that exists locally was left out) and `hasData`. With no data the result is `{ ok: false, error: "no-data" }`; a serialized backup over 2 MiB is `{ ok: false, error: "too-large" }`, so export never produces a file import would refuse. Export never writes storage.

## Import validation

`readBackupFile(file)` checks `file.size` before reading. Browser files are read as bytes, checked again against 2 MiB, and decoded with fatal UTF-8 validation: malformed bytes return `malformed` instead of silently substituting characters in learner source. Text-only injected sources remain supported. `parseBackupText(text)` checks UTF-16 length and UTF-8 byte length (≤ 2 MiB) before `JSON.parse`. Results are error codes only. Parser messages, which can quote the input (and so a draft), are discarded. Valid Unicode and JSON-escaped UTF-16 code units are preserved losslessly, including escaped lone surrogates allowed by the existing draft string schema.

| Check | Result on failure |
| --- | --- |
| Size | `too-large` |
| JSON syntax | `malformed` |
| Plain object with `format: "explain-dev-backup"` | `not-a-backup` |
| `formatVersion` integer > 1 (or `lessonActivity.version` > 1) | `unsupported-version` |
| `formatVersion === 1`, exact envelope keys, strict `exportedAt`, ≤ 50 challenge entries | `invalid` |
| Each challenge entry: plain object with a slug `challengeId` | `invalid` |
| Repeated `challengeId` | `duplicate-challenge` |
| Known challenge: `version` 1, not a tombstone, passes `isStoredProgress` for the current definition (exact keys, consistency, hint bounds, sizes) | `invalid` (whole import) |
| Unknown challenge ID | Skipped and listed in `report.unknownChallenges` |
| `lessonActivity`: `null` or exactly `{version: 1, lessons}` passing the lesson schema | `invalid` |
| Unpublished lesson entries | Skipped and counted in `report.unknownLessons` |
| Nothing restorable remains | `no-restorable-data` |

Accepted records are rebuilt field by field into new plain objects (`copyChallengeProgress`, `copyLessonActivityEntry`); the parsed objects are never reused.

### Grading integrity

For every imported challenge: current revision rules are applied (`reconcileProgress`: an outdated grading revision keeps its historical completion and resets best score and verification), and **current verification is always removed**. A restored draft therefore reads at most "Previously completed" until the learner reruns the current tests. Completion is never manufactured: a record without completion stays without one. `revisionChanged` and `verificationRemoved` are reported per challenge. Imported drafts are strings only and are never evaluated.

## Resume ordering

Module: [`src/lib/progress/resume.ts`](../../src/lib/progress/resume.ts). `deriveResumeCandidates({ catalog, lessonActivity, challengeRecords, now })` is pure; `readChallengeRecords` reads only the five known keys.

- **Lesson candidates:** active lesson activity entries for published lessons, timed by `updatedAt`.
- **Challenge candidates:** records whose status (via the ED-024 summary) is `in-progress`, `previously-completed` or `currently-verified`, for challenges whose canonical lesson is published. Time = latest of `lastEditedAt`, historical `completion.at` and current-revision `verification.at` (after `reconcileProgress`, so an outdated verification never counts), falling back to `savedAt`. Empty, cleared, unstarted, corrupt, future-version, unreadable and unknown records are ignored.
- **Order:** most recent first. Candidate timestamps must pass the strict ISO date validator, including calendar round-trip checks. Timestamps more than five minutes ahead of the browser clock are ordered as "now" and flagged `clockSkewed`. Ties: challenges before lessons (a saved draft is directly resumable), then by ID.
- **Result:** `candidates` (all, status as stored), `primary` (the first that is not a completed lesson; a completion is never offered as "continue" and status is never upgraded), and `fallback` (the static "Introduction to React" entry point, not derived from tracking).
