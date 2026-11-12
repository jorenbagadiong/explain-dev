# ED-022 final audit — 2026-11-12

## Git baseline and authorized scope

The audit began on clean `main`, HEAD `7353dd2d2f6e587a037cc02498d9f77169706d16`, with no staged, unstaged or untracked files. The difference from the earlier reported `aefb368` is explained by the user's subsequent explicit request to commit ED-022. `7353dd2` is that implementation commit, whose parent is `aefb368`; ED-021 is `ed2cfbf`.

That earlier commit includes generated QA evidence under the earlier authorization. This audit does not amend/rewrite it. The current request authorizes a separate reviewed follow-up with the specified ED-022 commit subject, excluding generated artifacts and unrelated work. No reset, stash, clean, push, merge, tag or deployment is used. ED-023 is not started.

`next-env.d.ts` was clean at audit start. Its exact bytes were snapshotted, restored after the production build, checked again before staging and excluded from the commit. Generated rerun logs/reports/screenshots and temporary copies of existing runners are kept under `/tmp/explain-dev-ed022-audit-20261112/`, never staged. Existing committed QA evidence is unchanged.

## Findings and verified fixes

The five typed challenge entries resolve existing lessons and use one editor, preview runtime, private-port protocol and ED-021 persistence service. The per-ID test allowlist, schema validation and keyed workspace lifetime correctly prevent cross-challenge state/results reuse. No dependency, lockfile, ordinary-lesson content, preference schema, storage coordinator, compiler, host policy or CSP changes were needed. Existing runtime/DOM non-null assertions rely on trusted static scaffold or produce sandbox errors; test Window casts are mocks. No unrelated refactoring was performed.

Three timer-harness compatibility defects were reproduced:

1. Ordinary timer callbacks were called with an undefined receiver in strict modules, instead of the sandbox Window. A unit regression failed before the fix; a valid browser fixture now passes with the correct receiver.
2. Native cancellation accepts a numeric-string ID; the probe used strict Map lookup and falsely reported that valid cleanup leaked. Both clearInterval and clearTimeout regression tests failed before the fix. Cancellation now applies signed-long conversion once and clears both the virtual registration and native reservation.
3. Advancing several deadlines inside one act batch falsely rejected a valid effect using a state dependency and resubscribing after each tick. A browser fixture failed mounted/remount/cadence checks before the fix. The grader now flushes React after each interval deadline, retaining a 100-deadline aggregate bound.

The cleanup grading revision advances to `effect-cleanup-behavior-v2`; stable IDs, content/starter revisions and the other four contracts remain unchanged. v1 completion remains historical, with source/hints/reference history preserved. Current verification and best current-revision score are invalidated. A dedicated read-only migration suite verifies the transition without rewriting storage or another challenge's record.

## Exact follow-up commit allowlist

```text
docs/ed-022/challenges.md
docs/ed-022/final-audit.md
docs/ed-022/grading.md
docs/ed-022/implementation.md
docs/ed-022/tools/fixtures.cjs
docs/ed-022/tools/verify-cleanup-migration.cjs
docs/ed-022/verification.md
src/content/labs/react/effect-cleanup.ts
src/lab-runtime/challenge-grader.ts
src/lab-runtime/interval-probe.test.ts
src/lab-runtime/interval-probe.ts
```

This is a follow-up to the existing ED-022 commit, not a restaging of its 171 implementation/evidence files. `git diff --check`, the complete diff, exact staged paths and absence of package/lockfile/generated/next-env/unrelated changes are reviewed before committing.

## Executed checks

Baseline: lint/typecheck and 2,151 unit tests pass. Final: `yarn lint`, `yarn typecheck`, `yarn test` (2,155 tests, 43 files), and `yarn build` pass. The four new unit cases explain the count change. The focused before-fix log contains three expected regression failures; the separately reproduced effect-resubscription fixture also failed before its correction.

All processes below completed with exit code zero; reports contain zero failed checks or collected unexpected errors. The original counts remain unchanged except for the three new valid grading fixtures and four added unit tests. All 119 lessons, eight curriculum groups and existing learning modes remain functional.

| Browser suite | Chromium 156.0.8078.4 | Firefox 157.0 |
| --- | ---: | ---: |
| All-five grading programs | 63/63 | 63/63 |
| UI, persistence, hints/solutions, Reset/undo/Clear, themes/responsive | 136/136 | 136/136 |
| Protocol v4, stale/foreign results, navigation | 65/65 | 65/65 |
| Original Counter grading/isolation | 99/99 | 99/99 |
| Sandbox/network/editor matrix (development fallback) | 147/147 | 144/144 |
| 119 lessons, groups, learning modes and preferences | 24/24 | 24/24 |
| Cleanup v1 → v2 preservation | 5/5 | 5/5 |
| Sidebar/mobile/history branches | 171/171 | covered by shared UI/navigation checks; separate 171-check suite not repeated |

Each engine accepts 20 valid reference/alternative programs and rejects the same 43 incorrect/error/timeout programs. The leak fixture that suppresses visible updates but leaves its timer alive still fails the actual registration checks. New fixtures verify Window callback receivers, numeric-string cancellation and correctly cleaned resubscription after state changes.

The sandbox matrices exercise the development fallback and finite HTTP/STUN/navigation/resource vectors; their dedicated-host-only subsection is not represented as tested here. The separate 65-check protocol suite exercises current parent validation across all five challenge pages. No Safari/WebKit or deployed-host pass is claimed.

All new generated evidence remains at the temporary path above. Existing browser runners are copied there with only output/fixture paths redirected; the new migration runner writes a report only when REPORT_PATH is explicitly supplied. No tracked QA report or screenshot is overwritten.

## Security, persistence and limitations

Learner source is compiled/executed only in an opaque `sandbox="allow-scripts"` iframe. The parent never evaluates it. Initial preview source remains the trusted static starter; restored drafts are inert until explicit Run/Run Tests. Each grading request creates a disposable frame; the interactive preview is independent. Protocol v4 exact-key/type/size validation, known challenge/test IDs, session/run/source/origin/private-port binding, stale-result rejection, escaped feedback, deadlines and teardown remain intact. The timer controller and observations are not exposed to learner code or the parent.

Per-challenge drafts, completion, current verification, historical completion, hints and solution-view flags remain independently scoped. Reset is undoable and retains history; Clear is confirmed and removes only its intended challenge data, retaining the existing data-free tombstone. Reference viewing/copying neither replaces the editor nor earns completion. No unsafe storage fallback or cross-device promise is introduced.

The timer probe observes only intercepted intervals and controlled callback deadlines; it cannot prove arbitrary resource-leak freedom, emulate every browser timer detail or resist deliberate same-realm tampering. Recursive timeouts, listeners, observers, promises and other resource types are outside its proof. Passing tests demonstrate the finite educational contract, not universal leak prevention or certification.

Remaining ED-023 release blockers are unchanged: dedicated production preview hosting/origin separation/deployed CSP/header verification, Safari/WebKit, physical devices and assistive technologies. The same-origin Firefox fallback can freeze on uninstrumented blocking code. CPU/memory/network probes are finite, learner TypeScript is not typechecked, unavailable Web Locks disables saving visibly, and abrupt process termination can lose pending edits. No production release approval is implied.
