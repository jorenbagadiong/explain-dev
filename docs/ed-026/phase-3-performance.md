# ED-026 Phase 3 final bundle audit

Fresh measurements after scope cleanup and the confirmed storage fix, against commit `a2a4131`. Both builds use the same installed dependencies, Node 22.20.0 and the default production profile. The baseline was built from a fresh `git archive` in scratch with an independent copy of existing node_modules; no package was installed. Baseline/final servers ran on loopback ports 3119/3118.

The browser records actual parent-frame script bodies, including existing prefetch loads, and compresses each script separately with gzip level 9. These are script-body totals, not network-transfer timing, isolated feature bytes or Core Web Vitals measurements.

| Route                                   | HEAD raw / gzip bytes |  Final raw / gzip bytes | Delta raw / gzip bytes |
| --------------------------------------- | --------------------: | ----------------------: | ---------------------: |
| `/progress`                             |   Route did not exist |   **575,889 / 174,288** |              New route |
| `/frontend/react/use-ref`               |     562,409 / 170,758 |   **572,920 / 173,901** |   **+10,511 / +3,143** |
| `/frontend/react/use-state`             |     562,409 / 170,758 |   **572,920 / 173,901** |   **+10,511 / +3,143** |
| `/frontend/react/introduction-to-react` |     562,409 / 170,758 |   **572,920 / 173,901** |   **+10,511 / +3,143** |
| `/practice`                             |     566,337 / 172,156 |   **567,121 / 172,361** |        **+784 / +205** |
| `/practice/react/use-state-counter`     |   1,073,707 / 341,622 | **1,084,002 / 344,716** |   **+10,295 / +3,094** |

The baseline `/progress` request loads a 404 shell (553,501 / 167,298), not a dashboard. Its numerical shell difference is +22,388 / +6,990; that is not a like-for-like dashboard delta. The table correctly reports the new route total.

## Chunk accounting

- Two changed shared chunks account for **+754 raw / +196 gzip**: 28,131/8,829 → 28,452/8,961 and 49,209/16,290 → 49,642/16,354. They include the shared navigation addition and chunk partitioning. Other common framework chunks are byte-size-identical.
- The lesson chunk changes from **8,908/3,460** (`3pgzq2p18r0y4.js`) to **18,665/6,407** (`3pnk4xaf4aze8.js`): **+9,757/+2,947**. Together with the shared changes this exactly accounts for **+10,511/+3,143**. Added clients are the explicit lesson control and shared read-only activity subscription; their canonical activity writer/validator and lock helper supply integrity/error handling.
- The previous broad-format report measured lesson growth of +3,061 gzip. The final increase is **82 bytes higher**, not lower. Its reported lesson chunk was 18,434/6,325; the final chunk is +231/+82 relative to that. This small change follows the required task-checkpoint correction. No separate isolated A/B build attributes individual minified bytes to that helper; the final numbers include the reduced source and fix together. Scope cleanup removes source noise, not necessarily compiled bytes.
- The Practice directory adds another 30 raw/10 gzip in one route chunk, while a same-raw-size chunk rename changes gzip by −1: 754+30 = **784 raw**, 196+10−1 = **205 gzip**. It loads no lesson-control or dashboard-specific chunk.
- Counter already loaded the lesson chunk before this feature, through the existing server-rendered canonical Lesson link's default Next.js prefetch. Both fresh inventories reproduce that pattern. Its total delta is the lesson delta (+10,511/+3,143), another route chunk (+30/+10), the renamed same-size chunk (0/−1), and lazy workspace chunk partitioning (−246/−58): exactly **+10,295/+3,094**. No unrelated prefetch behavior was changed to conceal this cost.
- The new dashboard-specific chunk is 21,634 raw/6,794 gzip. The shared Your Progress link and lesson/dashboard links disable dashboard prefetch. Dashboard text does not enter ordinary lesson scripts.

## Dependency and execution boundaries

Actual loaded lesson/dashboard scripts have zero hits for `.cm-scroller`, `sucrase`, `parseExprAtom`, `grading-result`, `explain-dev-backup`, `no-restorable-data` and `/lab-runtime/runtime.js`. The intentional Counter route does contain editor/grading markers. Marker scans are corroborating heuristics: the source-graph tests additionally reject CodeMirror, Sucrase, Acorn, grading/runtime, sandbox, backup/restore and server catalog imports from the new clients.

The catalog is constructed and stripped on the server. Clients use canonical readers and known keys, stable subscriptions and listener cleanup. No polling, draft evaluation, grading, editing lease or duplicate persistence store is added. Prettier remains a development dependency and does not enter client bundles.

The ~3.1KB lesson increase (about 1.84% of its baseline gzip total) pays for explicit activity controls and data integrity. No zero-growth target was imposed. Removing lock/error handling to reduce bytes would undermine the task's reliability requirement. No unaccounted heavy dependency was found.

Fresh `before-assets.json` / `after-assets.json`, per-route script inventories and marker results are under `/tmp/explain-dev-ed026-phase3-final-audit/`. They are excluded from the Git scope. Existing historical asset evidence is unchanged. These local measurements do not establish deployed performance or production readiness.
