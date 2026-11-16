# ED-026 Phase 3 implementation after scope cleanup

Baseline: `main`, `a2a4131`; 119 published lessons and five challenges. No Phase 4 work, staging, commit or deployment is authorized in this audit. Final evidence and recommendation are in [phase-3-final-audit.md](phase-3-final-audit.md).

## Application boundaries

- `/progress/page.tsx` remains a Server Component. It constructs the Phase 2 catalog on the server and passes only published lesson metadata and stripped challenge definitions to the client dashboard. Starter bundles and server catalog modules do not enter the client graph.
- `ProgressDashboard` delegates validation, all four challenge statuses and resume selection to canonical Phase 2/ED-024 readers. It shows 119 available lessons, explicit started/completed counts, five challenges and at most six recent lessons. Loading and unreadable records never masquerade as zero progress or successful completion.
- Resume links use canonical identifiers/routes. Unknown/unpublished IDs, malformed records and invalid resume candidates are excluded. Clock skew is explained. Lesson completion is an explicit declaration, not an assessment or proof of mastery.
- The shared `CategoryNavigation` adds Your Progress to desktop/mobile navigation, retains drawer dismissal and exact active-route semantics, and disables dashboard prefetch. Existing curriculum branches remain unchanged.
- `ArticleLayout` adds only the activity-control import and rendered control. Existing lesson content, all learning modes, teaching examples and CSS remain baseline bytes.

## Explicit activity and read-only subscriptions

`LessonActivityControl` calls the canonical writer only from Start Learning, Mark Complete or Undo Completion handlers, passing the displayed revision and validated current mode. Busy guards prevent duplicate requests. No optimistic completion, automatic retries, repair, clearing or passive write is introduced. Failures remain visible until an explicit read-only refresh. Stable focusable buttons use guarded `aria-disabled`; refresh remains mounted to preserve focus.

`useLessonActivity` shares a read-only snapshot cache, not another persisted store. SSR starts with a deterministic loading snapshot. Same-tab actions refresh it; native storage/pageshow/focus events refresh other consumers. Listener cleanup resets the cache when unused. Challenge records use a dashboard-scoped read-only external store, filtered native events and no polling or editing lease. Returning from the existing workspace rereads saved drafts; manual refresh handles arbitrary same-tab external changes.

## Confirmed foundation correction

The final audit reproduced a Firefox race with actual localStorage and Web Locks: both tabs could report a successful revision-1 write for different lessons. This is the only production Phase 2 modification, permitted by the task's confirmed-defect exception.

`withExclusiveLocks` now retains all acquired locks across a MessageChannel task boundary before the canonical read/transaction and after the transaction or rollback. A microtask is insufficient for task-scoped storage snapshots. Revision checks, sorted nonblocking acquisition and fail-closed contention remain unchanged. There is no unlocked fallback. Ports close after delivery; missing/throwing platform support propagates to the canonical failure result. Nothing runs on import or SSR. This does not provide crash atomicity, disk durability or coordination with writers that ignore the lock.

Three deterministic unit tests cover read/write checkpoint ordering, rollback before release and refusal without running storage work. Native browser stress retains strict one-winner/conflict and two-lesson preservation assertions. The native fixture now waits for both storage views after direct setup removal and before observing retry results, and reads the retry revision from the retrying tab. `RACE_REPEATS=1000` enables expanded races; invalid repeat counts throw. No grading, sandbox, protocol or security-header code changed.

## Formatting and scope

The original formatter pass is historical: 351 formatting-only paths were restored from exact HEAD bytes, and four mixed files were reconstructed narrowly. One restored file, `local-environment.ts`, subsequently received only the confirmed concurrency correction above. The three earlier whitespace-tolerant test adaptations were removed with their formatted fixtures; original stricter assertions are preserved.

Prettier 3.10.1 remains the previously requested, exactly pinned development dependency. No dependency was installed/upgraded during this audit. The user's `semi: false` config is unchanged. `format` and `format:check` name only new Phase 3 implementation/test files, the new checkpoint test and the UI runner. Legacy integration files keep baseline formatting; repository-wide formatting would contradict the minimal-diff requirement.

[files.txt](files.txt) and `phase-3-feature-files.txt` list the exact final 30 paths. `phase-3-formatting-files.txt` is retained unchanged as the historical pre-cleanup list, not the current scope. `phase-3-scope-classification.tsv` explains every original path. No new Phase 3 file was deleted. No backup/import/export/clear-progress UI, assessment model, authentication, API, database or gamification was added.
