# ED-026 Phase 2 — verification

**Implementation verification record, 2026-11-15.** The independent final audit, targeted fixes and fresh 2026-11-16 verification are documented in [phase-2-final-audit.md](phase-2-final-audit.md). The historical results below describe the implementation before those fixes. Node 22, Yarn 1.22.22, Playwright core 1.64.1, Chromium 156.0.8078.4, Firefox 157.0. Baseline `main` at `0295694`. Nothing staged, committed, pushed, deployed or installed. Implementation evidence was under `/tmp/explain-dev-ed026/`; final-audit evidence uses `/tmp/explain-dev-ed026-final-audit/`. These scratch logs are not part of the change set and are ephemeral.

## Static checks

| Check | Baseline (`0295694`) | Final |
| --- | --- | --- |
| `yarn lint` | passed | passed, zero warnings |
| `yarn typecheck` | passed | passed |
| `yarn test` | 2,314 / 54 files | **2,423 / 58 files**, all passing |
| `yarn build` (default, plus explicit local fallback profile) | passed | passed; all routes static |

New unit tests (109): lesson activity 36, resume 10, backup codec 37, restore 19, import boundaries 7. No existing assertion was changed or removed; `lazy-boundary.test.ts` only gained tests.

### Coverage map

| Area | Covered cases |
| --- | --- |
| Lesson activity | 19 invalid schemas (incl. `__proto__`/extra keys, impossible dates, duplicates, oversize), future version, explicit start/complete/undo, no-regression and no-op writes, unpublished refusal, conflict on stale revision, held lock, missing Web Locks, corrupt/future records never overwritten, explicit `discardInvalid`, tombstone against stale tabs, blocked storage, quota, readback mismatch with restore |
| Resume | Empty fallback, lesson newer/older than draft, equal timestamps, completed lesson never primary, future-skewed clamp, unknown lesson/challenge, cleared/corrupt/future/unstarted/unreadable records, outdated-revision verification excluded, catalog-level publication, read-only key access |
| Export | Five valid records, faithful copy, theme/preferences/build ID excluded, partial (corrupt, future, unreadable, unpublished lessons), cleared/empty, blocked storage, no lesson activity, round trip |
| Import | Valid backup, verification always removed, revision rules without manufactured completion, 24 rejection cases (malformed with draft marker never echoed, wrong/future/zero/string versions, missing/extra fields, duplicates, tombstones, hint overflow, URL-shaped IDs, invalid/duplicate/future lesson activity, nothing restorable), 4 prototype-pollution payloads, unknown IDs reported, canonical copies, byte-based 2 MiB limit before reading, drafts never evaluated |
| Restore | Selection errors, read-only preview, future-version refusal, corrupt flagged, unavailable storage, single/multiple/lessons-only/mixed, sorted lock order, unselected/theme/preferences preserved, cancel, forged and reused previews, held challenge lock, missing locks, compare-before-write, quota and access failure with verified rollback, readback mismatch, failed rollback → recovery-required, real `ChallengeProgressSession` lease blocks restore and a restored draft loads as previously completed |
| Boundaries | Each client-facing module reaches no package, lab module, `grading.ts`, `progress.ts`, `progress-definition.ts`, registries, catalog, preferences, content, runtime or components; catalog unreachable from any `"use client"` file; no existing page reaches the new modules |

### Mutation checks

Each safety rule was temporarily broken and the suite was confirmed to fail, then the file was restored byte for byte: keeping imported verification (3 failures), removing compare-before-write (1), ignoring held locks (2), skipping confirmation (1), lesson last-writer-wins (2), a lock helper that ignores unavailable locks (3), allowing extra envelope keys (1), rollback re-flagging unchanged keys (3), resume ignoring lesson publication (1, after adding a catalog-level test), and adding a grading import to `backup.ts` (boundary test fails).

## Defects found during implementation

- Rollback reported a key as needing recovery when its failed `setItem` had left the value unchanged. Rollback now skips keys that still hold their snapshot. Two tests had also assumed the wrong write order (writes run in sorted ID order) and were corrected so each failure lands after a successful write.
- TypeScript narrowing errors on decoder unions in `backup.ts` and `restore.ts` were fixed by narrowing explicitly.

## Browser verification

Inherited runners are the **original repository files**, executed with the working directory set to a scratch folder holding only symlinks to their inputs, because the ED-023 runners hard-code report paths inside `docs/ed-023/` (the protected artifacts).

| Suite (profile) | Chromium | Firefox |
| --- | ---: | ---: |
| **New** no passive tracking (default build) | 18/18 | 18/18 |
| **New** no passive tracking (fallback build, includes Coding Lab) | 18/18 | 18/18 |
| ED-024 integration (fallback) | 231/231 | 231/231 |
| Experience, persistence, assistance | 136/136 | 136/136 |
| Grading programs | 63/63 | 63/63 |
| Protocol v5, stale/forged results | 65/65 | 65/65 |
| Curriculum: 119 lessons, groups, modes | 24/24 | 24/24 |
| Navigation, five widths, both themes | 171/171 | 171/171 |
| Cleanup revision migration | 5/5 | 5/5 |
| Accessibility scenarios | 9/9 | 9/9 |
| Compatibility gate and retry | 35/35 | 35/35 |
| ED-025 headers and diagnostics accessibility | 30/30 | 30/30 |
| Fallback security matrix | 147/147 | 144/144 |

The new runner visits home, four lessons (switching all three modes and scrolling), Practice and a challenge, plus lesson → challenge client navigation without editing. It intercepts `Storage.setItem`/`removeItem`/`clear` and asserts no `explain-dev:` write, no lesson-activity key, no Explain Dev keys at all afterwards, no loaded script containing lesson-activity or backup code, and no application errors.

The dedicated-host matrix, blocked production profiles and deployment tooling were not rerun: no runtime, protocol, header, configuration or preview-host file changed in this phase.

## Bundle impact

Built client chunks containing lesson-activity or backup markers: **0**. ED-024 measurement tool, default build, gzip of parent scripts:

| Route | ED-025 final | ED-026 Phase 2 | Delta |
| --- | ---: | ---: | ---: |
| Lessons (`use-ref`, `use-state`, introduction) | 170,758 | 170,758 | 0 |
| Practice directory | 172,156 | 172,156 | 0 |
| Counter challenge | 341,622 | 341,622 | 0 |

## Preservation

`next-env.d.ts` matches its original SHA-256 after every build. The 169 ED-023 artifacts are byte-identical to their start-of-phase hashes. HEAD `0295694`, empty index. The last `.next` is the default (blocked) production build.

## Remaining work and risks

- No UI yet: the `/progress` dashboard, the explicit lesson tracking control, export download and import/selection UI are later phases. The final audit adds a separate isolated browser harness for native lesson-activity locks and storage; no production UI is needed for those checks.
- Restore is not atomic; crash-interrupted restores are not detectable (see [restore-safety.md](restore-safety.md)).
- Timestamps are browser-clock hints; backups from a skewed device can reorder resume candidates (future dates are clamped).
- Local backups do not replace synchronization, and nothing here changes the ED-025 public-release blockers.
