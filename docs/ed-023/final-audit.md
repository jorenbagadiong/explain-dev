# ED-023 final audit and commit review — 2026-11-14

## Baseline and scope

Branch `main`, starting HEAD `a527e4eed05bf3bf1e863e312a90c2a0979cdffe`; reported ED-022 commits `7353dd2` and `a527e4e` verified in history. The index was empty. There were 18 modified tracked files and 196 untracked ED-023 files, including generated QA evidence. `next-env.d.ts` is tracked, not ignored, and unchanged at audit start.

The commit is limited to the explicit paths in [files.txt](files.txt): implementation/configuration, unit tests, handwritten QA tools and milestone documentation. Generated screenshots, logs, JSON reports, dependency dry-run output and build files are excluded and retained locally. No ED-015 work, existing lesson content, old milestone QA evidence, dependency/lockfile changes or `next-env.d.ts` belongs in this commit.

Before testing, SHA-256 snapshots were taken of all 1,182 tracked and 196 untracked files. Builds may regenerate `next-env.d.ts`; only its recognized generated import-path variant may be restored from the exact saved bytes. No reset, stash or clean is used.

## Actual-code findings

- Parent checks the exact iframe window, opaque origin, protocol and execution-source identity before transferring a source-free probe. It transfers learner source only after a matching build/session/run ready response on that private port. Runtime checks its exact allowlisted parent and accepts init once, matching the probe. A missing/malformed/mismatched identity never establishes compatibility.
- Nonces, run IDs, exact message schemas, rejection bounds, frame reload detection and deadlines remain active. Cleanup closes old ports/listeners and removes frames. Run retry creates a new frame/session. Editing or replacing a grading job invalidates the previous job ID; parent and persistence validation prevent stale/cross-challenge results from updating the new draft.
- Production configuration requires exact HTTPS origins on separate sites; missing, invalid and same-origin values resolve to blocked execution and `frame-src 'none'`. Local fallback requires the explicit local flag and loopback parent/runtime. Vercel markers prohibit the local profile. The conservative suffix check can reject safe public-suffix hosting pairs; it is not a public suffix list.
- Execution controls and keyboard execution are disabled when blocked, while editing, saving, progress, assistance and reading remain available. A configuration alert sits outside the hidden mobile preview panel.
- Iframe remains `sandbox="allow-scripts"`, with opaque origin and no referrer. Preview CSP, parent-origin allowlist, WebRTC guards, error-as-text rendering and disposable grading behavior are preserved. Parent application code never evaluates learner source.
- Cleanup revision v2 instrumentation stays confined to the disposable grading realm, with interval/callback bounds, actual instrumented cancellation observations and native handle disposal. It does not prove that all possible resource leaks or deliberate tampering are prevented. Browser JavaScript guards do not provide universal network/CPU/memory isolation.
- Explicit editor tabindex retains the existing Tab indentation/Escape+Tab exit and visible focus boundary. Grading frames restore app focus if autofocus takes it. Visual save state remains immediate; successful-save announcements wait for two quiet seconds and match the persisted revision, while detailed unsaved errors announce immediately. Pending edits cannot announce a stale save.

No additional implementation defect was verified during this audit, so the implementation and behavioral tests were not changed to obtain historical counts. Documentation is updated to distinguish the authorized final commit from the original implementation's no-commit scope, identify local generated evidence excluded from Git, and correct two inherited runner usage comments (actual paths and the required explicit local profile).

## Fresh verification

Required lint, typecheck, all 2,176 unit tests in 44 files, and default production build passed. All browser runs listed below completed successfully; final preserved-byte checks match the audit-start snapshots. Browser artifacts and command logs for this audit are written under `/tmp/explain-dev-ed023-final-audit/`, using temporary runner copies with only the evidence-output prefix changed. `NODE_PATH` points to the existing project dependencies for axe resolution. No test assertions or application behavior are changed in those copies.

## Limits

WebKit and privileged system dependencies are not installed or attempted in this audit, as instructed. The prior missing-library blocker remains. Real Safari, iOS/Android, screen readers, high contrast/zoom and incomplete blended-background contrast checks remain unverified. Automated axe results are not manual WCAG conformance. Firefox native-code stalls can share the parent thread; inherited unsafe unbounded-native-hang scenarios remain explicitly skipped there.

Public release still requires owner-selected isolated HTTPS hosting, deployed header/CSP and compatibility/rollback checks, browser/device/assistive-technology coverage and review of residual risks. No ED-024 work, push, merge, tag or deployment is performed.

## Completed browser regressions

| Suite | Chromium | Firefox |
| --- | ---: | ---: |
| Five-challenge grading programs | 63/63 | 63/63 |
| Five-challenge UI, independent storage and assistance | 136/136 | 136/136 |
| Grading protocol and stale/cross-challenge results | 65/65 | 65/65 |
| Original Counter regression | 99/99 | 99/99 |
| Compatibility gate/retry on dedicated local host | 35/35 | 35/35 |
| All 119 lessons/eight groups/learning modes | 24/24 | 24/24 |
| Navigation at five widths, both themes | 171/171 | 171/171 |
| Cleanup v1-to-v2 history/draft migration | 5/5 | 5/5 |
| Accessibility scenarios | 9/9; zero axe violations | 9/9; zero axe violations |
| Dedicated security/editor/resource matrix | 162/162 | 159/159 |
| Missing production configuration: all five editors stay usable | 42/42 | 42/42 |

No deviation from the expected unit/dedicated matrix/automated axe baselines. Successful-save live-region sampling produced one announcement for four paced edits in each engine. axe incomplete contrast checks remain manual follow-up, not passes. All listed suites completed without failed assertions or unexpected collected errors.

| Additional final checks | Chromium | Firefox |
| --- | ---: | ---: |
| Explicit fallback security/editor/resource matrix | 147/147 | 144/144 |
| Invalid production origin with fake credentials | 42/42 | 42/42 |
| Same-origin production preview rejected | 42/42 | 42/42 |

The fresh fake-credential scan found zero marker occurrences in client scripts or generated page artifacts. Invalid/missing/same-origin builds retain all five editors, persistence, assistance, Reset/undo, Clear Progress and reading, while sending no runtime requests. The last production build uses the default missing-origin profile and blocks execution.

## Final scope and preserved bytes

The explicit commit manifest contains 46 files: 18 modified tracked files plus 28 new implementation/test/tool/documentation files. All 1,182 tracked file bytes match the final-audit start snapshot after preserving `next-env.d.ts`; the 18 existing modifications are the original reviewed ED-023 work relative to HEAD. The audit adds documentation clarifications, its final report and usage-comment corrections only. Dependencies and Yarn lockfile are unchanged.

All 169 excluded generated QA artifacts match their original hashes and remain untracked locally. No generated screenshot/log/JSON report, build output, ED-015 file, old milestone evidence or `next-env.d.ts` is in the commit manifest. `next-env.d.ts` SHA-256: `0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`.

The staged file list must equal `files.txt` exactly, and `git diff --check` plus the full staged diff are reviewed before creating `fix(practice): harden Coding Lab runtime and accessibility (ED-023)`. The final audit authorizes this local commit only. Generated evidence remains available under `/tmp/explain-dev-ed023-final-audit/` for review; the original local artifacts are preserved separately.
