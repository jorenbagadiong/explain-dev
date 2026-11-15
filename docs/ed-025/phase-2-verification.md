# ED-025 Phase 2 — verification

**Result: locally verified, not production validated.** 2026-11-14/15, Node 22, Yarn 1.22.22, Playwright core 1.64.1, Chromium 156.0.8078.4, Firefox 157.0. Baseline `main` at `09a9072`. Nothing was staged, committed, pushed, deployed or installed. Raw logs and JSON reports are local evidence under `/tmp/explain-dev-ed025/` and are not part of the change set.

## Static checks

| Check | Baseline (`09a9072`) | Final |
| --- | --- | --- |
| `yarn lint` | passed | passed, zero warnings |
| `yarn typecheck` | passed | passed |
| `yarn test` | 2,225 tests / 49 files | **2,314 tests / 54 files**, all passing |
| `yarn build` (default) | passed, execution blocked | passed, execution blocked; all routes static |
| `LAB_RELEASE_PROFILE=production next build` with local or missing preview config | n/a | **fails** as designed (`requires a dedicated HTTPS preview configuration`) |
| `LAB_PARENT_ORIGINS=http://localhost:3118 node scripts/build-preview-host.mjs` | built a "production" host | **exits 1**; `yarn build:preview-host:local` builds |

The 89 new unit tests: diagnostics accessibility (7), application headers (16), configuration/profile validation (27), deployment header checker (27, simulated HTTPS fixtures plus real loopback servers), smoke runner (14), less 2 inherited header tests rewritten in place. No inherited assertion was removed.

## Browser suites

Two committed ED-023 runners compared the Practice CSP against the old exact string (`verify-blocked.cjs`, `ed020-regression-verify-matrix.cjs`); with it, those checks fail (dedicated matrix 161/162 and 158/159). In the final audit they were updated in the repository to the exact new policy `base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src <value>`: still exact-match, the same `frame-src` value, every added directive pinned. The final-audit results below come from the **original repository runner files**, executed with the working directory set to a scratch folder containing only symlinks to their inputs (`.next`, `preview-host`, `src`, `docs/ed-013`). This is necessary because the ED-023 runners hard-code report paths inside `docs/ed-023/`, where the 169 protected QA artifacts live; their reports were written to scratch instead, and the artifacts' hashes were compared before and after.

| Suite (profile) | Chromium | Firefox |
| --- | ---: | ---: |
| ED-024 integration: mappings, progress, navigation, return-to-lesson, axe (fallback) | 231/231 | 231/231 |
| Five-challenge experience, persistence, assistance (fallback) | 136/136 | 136/136 |
| Five-challenge grading programs (fallback) | 63/63 | 63/63 |
| Protocol v5, stale/forged/cross-challenge results (fallback) | 65/65 | 65/65 |
| 119 lessons, eight groups, learning modes (fallback) | 24/24 | 24/24 |
| Navigation, five widths, both themes (fallback) | 171/171 | 171/171 |
| Cleanup revision migration (fallback) | 5/5 | 5/5 |
| Accessibility scenarios (fallback) | 9/9, zero axe violations | 9/9, zero axe violations |
| Compatibility gate and retry (fallback) | 35/35 | 35/35 |
| Compatibility gate and retry (dedicated-local) | 35/35 | 35/35 |
| Original Counter regression (dedicated-local) | 99/99 | 99/99 |
| Security/editor/resource matrix (dedicated-local) | 162/162 | 159/159 |
| Security/editor/resource matrix (fallback) | 147/147 | 144/144 |
| Blocked: missing production configuration | 42/42 | 42/42 |
| Blocked: credential-bearing invalid origin | 42/42 | 42/42 |
| Blocked: same-origin production target | 42/42 | 42/42 |
| **New** ED-025 headers + diagnostics accessibility (`verify-phase2.cjs`, fallback) | 30/30 | 30/30 |
| **New** WebRTC child-frame probe (`verify-webrtc-realm.cjs`, fallback) | 10/10, controls valid | 10/10, controls valid |

All counts equal the historical baselines. The fake credential marker from the invalid-origin build appears in zero files under `.next/static` and `.next/server`. The local dedicated host was built with the new `--local` profile.

### Defect found and fixed during verification

The first header implementation set `frame-src 'none'` on lessons. The inherited integration suite failed in Chromium at "lesson → Open Build a Counter": the preview stopped with a `frame-src` violation, because a document keeps its CSP across client-side navigation. Fixed by one uniform application CSP (see [security-headers.md](security-headers.md)); the suite then passed 231/231 in both engines, and `verify-phase2.cjs` asserts the soft-navigation path directly. Two checks in the new runners were also corrected during development (Tab traversal must use the editor's Escape-then-Tab exit; the framing check observes requests from outside the frame because evaluating inside a blocked frame hangs in Firefox). The final results above are from complete reruns after all fixes.

### New ED-025 browser checks (`verify-phase2.cjs`)

Per engine, light and dark: exact lesson and Practice CSP; theme bootstrap runs; lesson → challenge client navigation reaches `ready` with zero CSP violations; mode control hydrates; zero violations on lesson, home, directory, challenge; a lesson inside a foreign frame loads none of the app's chunks (with unframed positive control). At 1440 and 768px: an overflowing code frame is a named `group` in the Tab order, reached with real keyboard traversal, scrolls with arrow keys, shows a focus outline, is outside any live region and identifies the reported line; a short frame adds no tab stop; no role-less `<pre>` has a name; the reference solution stays a focusable named group; zero axe violations (WCAG 2.0–2.2 A/AA + best-practice tags) with diagnostics and the reference open.

### WebRTC probe

Passed in both engines with all three positive controls sending STUN to the loopback canary. Full table: [webrtc-probe.md](webrtc-probe.md).

## Deployment tooling against local fixtures

**These are local-fixture runs. They are not deployed-host verification.**

| Run | Result |
| --- | --- |
| `check-headers` — app `http://localhost:3118` + preview `http://127.0.0.1:4100` (dedicated-local build, real preview-host server) | 46 passed, 0 critical failures, 0 warnings, 6 skipped (HTTPS, HSTS, HTTP redirect, alias redirects) |
| `check-headers` — default blocked build, app only | 12 passed, 0 critical failures, 7 skipped |
| `check-headers` unit fixtures | Good deployment passes; 17 misconfigurations each produce the expected critical failure; off-origin redirects are never followed |
| `smoke-test --mode local-fixture`, Chromium | 12/12 mandatory checks passed; 2 optional skipped (aliases, rollback) |
| `smoke-test --mode local-fixture`, Firefox | 12/12 mandatory checks passed; 2 optional skipped |
| `smoke-test --mode dry-run` | All checks reported skipped; labeled "NOT deployed-host verification" |

Smoke coverage on the local pair: availability, headers, runtime and app build identity match, handshake, no source before verified ready, starter execution, grading, altered-identity runtime rejected without source transfer, recovery after the matching runtime returns, fail-closed when the preview host is unreachable.

## Skipped deployment checks

Not performed, because no deployment exists and none was authorized: HTTPS and HSTS on real origins, HTTP→HTTPS and alias redirects, CDN header merging and caching, the generated Vercel `config.json` header routes for the preview host, cross-site process isolation on real domains, deployed-mode smoke test, real rollout skew and rollback.

## Bundle size (default build, gzip of parent scripts, ED-024 measurement tool)

| Route | `09a9072` | Final | Delta |
| --- | ---: | ---: | ---: |
| Ordinary lesson (`use-ref`) | 170,758 | 170,758 | 0 |
| Mapped lesson (`use-state`) | 170,758 | 170,758 | 0 |
| Introduction | 170,758 | 170,758 | 0 |
| Practice directory | 172,154 | 172,156 | +2 (raw size identical; chunk rename) |
| Counter challenge | 341,252 | 341,622 | +370 (+1,006 raw) |

The challenge increase is the `ScrollablePre` component and reported-line text in the lazy workspace chunk. Headers add no client JavaScript. No unexpected increase.

## Preservation

`next-env.d.ts` matches its original SHA-256 (`0f706298…bf8fcc`) after every build. The 169 untracked ED-023 artifacts are all present and byte-identical to a hash snapshot taken mid-phase (the start-of-phase snapshot was lost with a session restart; no artifact had a modification time inside the phase, and every runner wrote to redirected output paths). Index empty; HEAD `09a9072`. The ignored `preview-host/dist` and `.next` directories were rebuilt by test builds; the last `.next` is the default (blocked) production build and `preview-host/dist` is the loopback `--local` build. The runtime build identity changed (comment edit in `src/lab-runtime/main.ts`); protocol version 5 and all message validation are unchanged.

## Residual risks and release blockers

- No isolated HTTPS preview host or domain decision; nothing verified on deployed origins.
- WebKit/Safari untested (system libraries not installed, by instruction); the WebRTC boundary result covers Chromium and Firefox only.
- No screen-reader, zoom, forced-colors or physical-device testing. The `role="group"` naming and the reported-line text are verified by markup, keyboard and axe only. ED-024's always-focusable lesson code blocks are unchanged pending that review.
- The application CSP has no `script-src`/`style-src` and does not mitigate script injection.
- Hosting-marker detection is heuristic; `LAB_RELEASE_PROFILE=production` should be set on real release builds.
- Firefox shared-thread stalls, deploy-skew downtime and local-only progress (Phase 1 R5, R6, R8) are unchanged.
- Zero axe violations is not WCAG conformance.

## Final audit (2026-11-15)

Re-verified before commit, using the **original repository runners** (see the browser-suite note above):

- Static: lint clean, typecheck clean, 2,314/2,314 unit tests in 54 files, default build passes.
- Every browser suite in the table above reproduced the same counts in Chromium 156 and Firefox 157, with the updated ED-023 runners executed unmodified from `docs/ed-023/tools/` and the ED-024 integration runner from `docs/ed-024/tools/`.
- `LAB_PARENT_ORIGINS=http://localhost:3118 yarn build:preview-host` exits 1 with the refusal message; the corrected documented command `yarn build:preview-host:local` builds a `local`-profile host.
- Local-fixture header check: 46 passed / 0 critical (dedicated-local pair), 12 passed / 0 critical (default blocked build).
- Local-fixture smoke test: 12/12 mandatory checks in each engine. With the preview host stopped, the same command exits 1 (9 mandatory failures, including handshake and runtime identity), while `preview-unavailable` passes: execution fails closed, the editor stays available and no source is sent.
- Invalid-credential build: the fake marker appears in zero build files.
- The 169 ED-023 artifacts are byte-identical before and after the final-audit runs; `next-env.d.ts` matches its original hash.

All of this is local verification. No deployed host was contacted.
