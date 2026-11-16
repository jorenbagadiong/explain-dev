# ED-026 Phase 2 — progress data architecture

Baseline: `main` at `0295694`, clean tracked worktree, empty index, 169 untracked ED-023 QA artifacts, `next-env.d.ts` SHA-256 `0f706298…bf8fcc`, 119 published React lessons, five Coding Lab challenges. This phase adds the data foundation only: no `/progress` page, no backup UI, no lesson tracking control, and no change to any existing page.

**Status: data foundation audited; see [phase-2-final-audit.md](phase-2-final-audit.md) for final verification and limitations.**

## Storage keys and owners

| Key | Canonical owner | Writers | Change in ED-026 |
| --- | --- | --- | --- |
| `explain-dev:v1:challenge-progress:<id>` (×5) | `lib/storage/challenge-progress.ts` (ED-021), decoder `lib/lab/progress-read.ts` | Challenge page session; ED-026 restore (selected records only, same lock names) | Unchanged schema and modules |
| `explain-dev:v1:lesson-activity` | **New** `lib/storage/lesson-activity.ts` | Explicit learner actions; ED-026 restore | New, see [lesson-activity.md](lesson-activity.md) |
| `explain-dev:v1:preferences` (ED-003, dormant) | `lib/storage/preferences.ts` | None | Untouched, never read, exported or restored |
| `theme` (next-themes) | next-themes | Theme toggle | Untouched, never exported or restored |

No module enumerates localStorage. Every read names an explicit key.

## Modules

| Module | Role | Client-safe |
| --- | --- | --- |
| `lib/storage/local-environment.ts` | Injectable storage/lock/clock environment; `withExclusiveLocks` (sorted, non-waiting, all-or-nothing) | Yes |
| `lib/storage/lesson-activity.ts` | Lesson activity schema, decoder, pure actions, locked writes, tombstone clear, read-only listener | Yes |
| `lib/progress/resume.ts` | Pure resume derivation from lesson activity and challenge records | Yes |
| `lib/progress/backup.ts` | Backup export with completeness report; hostile-input import validation | Yes |
| `lib/progress/restore.ts` | Read-only preview; confirmed, locked, verified, rollback-aware restore | Yes |
| `lib/progress/catalog.ts` | Builds plain data from the registries (published lessons, challenge definitions with starter source removed) | **Server only** |
| `lib/progress/test-support.ts` | In-memory storage with failure injection and a `navigator.locks`-compatible fake | Tests only |

The client-safe modules import only `progress-read.ts`, `lesson-progress-summary.ts`, `article-mode.ts` and each other. They never import `progress.ts` or `progress-definition.ts` (both reach `grading.ts`), the challenge or lesson registries, CodeMirror, Sucrase, Acorn, the runtime or the preview. Registry data reaches them only as the serializable `ProgressCatalog` produced on the server, so a future `/progress` page can stay a Server Component that passes the catalog to small client islands. Enforced by `src/components/lab/lazy-boundary.test.ts` (verified to fail when a grading import is added).

No module touches storage at import time or during SSR. `browserProgressEnvironment()` must be called from an effect or event handler.

## Ownership rule

Challenge progress keeps its single canonical owner. The backup layer never decodes with its own rules: it calls `decodeProgress`/`isStoredProgress`/`reconcileProgress` from `progress-read.ts` and the lesson activity decoder, and restore writes only records those validators accept. It holds no state between calls and is not a source of truth.

## Deliberate scope limits

- No lesson tracking control was added. Unit tests cover actions against controlled lock fakes. The isolated loopback-only `tools/verify-concurrency.cjs` additionally runs the actual storage modules with native Web Locks, localStorage and two browser tabs in Chromium and Firefox. It creates no production route or control and ships no client code to the 119 lesson pages.
- Existing pages, lesson-to-practice links and article modes are unchanged; a browser test confirms browsing writes nothing and no page ships the new modules.
- No transaction journal: see [restore-safety.md](restore-safety.md).

See also [backup-format.md](backup-format.md) and [phase-2-verification.md](phase-2-verification.md).
