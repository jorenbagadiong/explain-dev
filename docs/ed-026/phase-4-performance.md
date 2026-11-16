# ED-026 Phase 4 bundle measurements

Fresh default-profile production builds against the requested d9a78c2 baseline, measured with Chromium 156 / Node 22.20.0. Git archives and independent copies of already-installed dependencies were used; no installation. A second pristine 0eab3d0 formatting-only baseline isolates the preceding authorized formatting commit. All three builds passed with 132 static outputs.

Figures are actual parent-frame JavaScript response-body bytes, gzip level 9 per script. Framework/shared code and existing prefetch are included. These are not compressed network timings, isolated source-file costs or Core Web Vitals measurements.

| Route / state                           |  d9a78c2 raw / gzip |        Final raw / gzip |                                              Change raw / gzip |
| --------------------------------------- | ------------------: | ----------------------: | -------------------------------------------------------------: |
| /progress, tools closed                 |   575,889 / 174,288 |   **578,391 / 175,557** |                                            **+2,502 / +1,269** |
| /progress, tools explicitly opened      | Tools did not exist |   **606,320 / 184,000** | +27,929 / +8,443 after opening, relative to final closed state |
| Lesson /frontend/react/use-ref          |   572,920 / 173,901 |   **573,546 / 174,558** |                                                **+626 / +657** |
| Mapped lesson /frontend/react/use-state |   572,920 / 173,901 |   **573,546 / 174,558** |                                                **+626 / +657** |
| Introduction lesson                     |   572,920 / 173,901 |   **573,546 / 174,558** |                                                **+626 / +657** |
| Practice directory                      |   567,121 / 172,361 |   **567,337 / 172,910** |                                                **+216 / +549** |
| Counter challenge                       | 1,084,002 / 344,716 | **1,084,631 / 345,375** |                                                **+629 / +659** |

The opened-tools total is +30,431 raw/+9,712 gzip relative to the old dashboard, but that combines the closed-dashboard increase with the explicitly gated download. No comparable old open-tools route existed.

## Investigated shared changes

The ordinary routes' growth was investigated, not assumed to be backup UI loading. Fresh formatting-only 0eab3d0 measurements show prior formatting accounts for +15 raw/+6 gzip on lessons, 0/+1 on Practice and +18/+8 on Counter. Thus Phase 4 itself adds +611/+651 on lessons and Counter, and +216/+548 on Practice, relative to the actual starting tree.

Turbopack now splits existing shared boundaries used by both mobile navigation and the lazy dialog:

- Four old common chunks (276,658 raw/79,262 gzip combined) become five common chunks (276,874/79,810): **+216/+548**. Source-module inspection confirms the existing Dialog implementation is extracted from mobile-navigation module 49731 into shared module 26999. That is existing Radix code moving across a new shared boundary, not a newly introduced library. Independent per-chunk gzip dictionaries explain why compressed growth can exceed raw registration growth.
- The lesson chunk changes from 18,665/6,407 at d9a78c2, to 18,680/6,413 after formatting, to 19,075/6,516 finally. Its Phase 4 difference is **+395/+103**. Module inspection identifies the existing activity hook/storage grouping (IDs 20998, 76759, 89873) splitting to expose canonical storage helpers to the lazy backup consumer. The old combined function is 5,321 raw bytes; the new storage function and hook wrapper are 5,241 + 474 bytes, plus registration overhead. Canonical source is unchanged. No backup/restore engine or UI module enters the lesson graph.
- The ordinary Phase 4 delta is therefore **216+395 = 611 raw**, **548+103 = 651 gzip**. Adding prior formatting produces the required d9a78c2 comparison **626/657**.
- Practice includes the common change plus a same-size renamed route chunk changing gzip by one byte versus d9a78c2: **216/549**. Counter already prefetches its canonical lesson chunk and includes the same changes, another +3 raw/+1 gzip lazy-workspace registration change and the +1 gzip rename: **629/659**. Existing prefetch behavior was not changed to hide cost.
- The progress-page chunk changes from 21,634/6,794 to 23,920/7,515: **+2,286/+721** for the launcher/integration. Combined with common +216/+548, this exactly accounts for cold-dashboard **+2,502/+1,269**.
- The actual tools chunk is **27,929 raw/8,443 gzip**, loaded only on Manage backups. The initial dashboard, lessons, Practice directory and Counter all show zero backup-format/restore-engine marker hits; only the explicitly opened tools load that codec/engine chunk.

## Boundaries and limits

Source-graph tests confirm no lesson/Coding Lab route imports the backup island; the launcher's static graph does not reach backup/restore engines. Server catalog imports are type-only in clients. The tools graph uses canonical backup/restore and existing UI primitives without CodeMirror, Sucrase, Acorn, grading/runtime or sandbox modules. Marker scans corroborate this: editor/grading markers appear only on the intended Counter route, backup markers only after opening tools. Imported drafts never execute.

The small shared overhead is measured and accounted for; there is no zero-growth claim. Keeping validation, explicit confirmation and canonical storage integrity takes priority over shaving their opt-in bundle. No unrelated prefetch, package or source changes were introduced as an optimization.

Evidence: before-assets.json, format-assets.json, after-assets.json and ordinary-module-review.json under /tmp/explain-dev-ed026-phase4/, plus each route's script inventory and fresh build trees. Evidence is scratch-only and protected historical measurements are unchanged. These results establish local bundle behavior, not deployed performance or production readiness.
