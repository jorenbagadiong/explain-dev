# Local performance measurements

Historical implementation measurements from 2026-11-12; raw generated measurement files are preserved locally and excluded from the commit. The final audit does not claim a new performance benchmark.

Fresh production builds, Node 22.20.0 / Yarn 1.22.22, installed Chromium/Firefox; local desktop with no network throttling. `before-assets.json` was captured at the clean ED-022 baseline HEAD before source changes. `after-assets.json` uses the final UI and explicit local fallback profile. Script response bodies include idle parent link prefetch; gzip is Node zlib level 9, not actual CDN/Brotli transfer size. Runtime is measured separately and never counted as ordinary lesson JavaScript.

| Surface | Before raw B | After raw B | Delta raw B | Before gzip B | After gzip B | Delta gzip B |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ordinary lesson | 556,764 | 556,764 | 0 | 168,810 | 168,810 | 0 |
| Counter Practice | 1,066,731 | 1,070,487 | +3,756 | 338,985 | 340,187 | +1,202 |
| Preview runtime | 783,418 | 784,234 | +816 | 218,692 | 219,006 | +314 |

The ordinary lesson matches ED-022's published measurement. The fresh baseline runtime is slightly larger than the earlier ED-022 report (783,183 raw / 218,601 gzip); the final ED-022 audit commit `a527e4e` changed interval advancement/probing after that earlier measurement. This comparison uses the actual rebuilt clean-HEAD artifact. No dependency or lockfile change is part of ED-023.

The Practice parent adds about 0.35% estimated gzip for configuration validation, handshake gating and save announcements. The runtime adds about 0.14% for probe/ready and the explicit fallback guard. Ordinary lessons still download no editor/compiler/grading execution graph. Index: 572,828 raw / 174,523 gzip bytes. All five challenge route totals are in the raw report. The Counter reference stays lazy: absent at entry, then 1,696 raw / 810 gzip bytes only after explicit reveal. No new dependency was added.

## Latency

`tools/measure-latency.cjs` measured a dedicated local host with fresh contexts and 15 subsequent Run actions. Existing performance marks are local only, never telemetry. Frame creation → verified private-port ready includes host load and the source-free handshake; it is not isolated network RTT. Frame creation → render includes compilation and React render. These overlapping intervals must not be added together.

| Measurement | Chromium | Firefox |
| --- | ---: | ---: |
| Navigation → first preview | 459ms | 711ms |
| Editor initialization | 26.9ms | 20ms |
| Median frame creation → verified ready | 102.6ms | 54ms |
| Median frame creation → rendered | 132ms | 70ms |
| Median Run click → preview ready (15 repeats) | 173ms | 128ms |
| Median Counter grading (15 repeats) | 101ms | 198ms |

Grading ranges: Chromium 97–116ms, Firefox 180–230ms. Both leave one interactive frame after 15 runs; separate security regressions also test 20 rapid Run clicks, 15 sequential runs, large output and navigation/frame disposal. The latency samples were collected while some other browser suites were running, so small timing differences are not statistically significant or mobile performance predictions. No pre-ED-023 latency series was captured, so no causal latency delta is claimed.

Chromium parent heap samples grew from 9,524,190 to 10,826,913 bytes in the latency run; the separate dedicated security run sampled 13,936,851 → 14,225,291 bytes. These are unforced-GC snapshots, not a leak bound. Firefox exposes no comparable heap API here. Its finite native-regex probe caused a 2,806ms parent gap; see [cross-browser.md](cross-browser.md). Fresh-frame disposal and passing guards do not prove arbitrary code cannot exhaust resources.

Reproduce assets with `node docs/ed-023/tools/measure-assets.cjs after`, latency with `ENGINE=chromium` or `ENGINE=firefox node docs/ed-023/tools/measure-latency.cjs`, against a running compatible local profile. Do not use the default blocked-production build for execution timings. Evidence: per-engine `latency.json`, Counter `grading-report.json`, and matrix `report.json` under this milestone.
