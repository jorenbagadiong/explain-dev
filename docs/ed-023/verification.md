# ED-023 verification

Local implementation and QA on 2026-11-12, Node 22.20.0 / Yarn 1.22.22. Baseline `main` HEAD `a527e4eed05bf3bf1e863e312a90c2a0979cdffe`, clean before work. No commit, push, merge or deployment. The original generated evidence remains local and is excluded from the final commit. [files.txt](files.txt) now lists the exact source/documentation commit scope; the fresh 2026-11-14 audit is recorded in [final-audit.md](final-audit.md). `git-review.json` is historical pre-commit local evidence.

## Static checks

| Check | Baseline | Final |
| --- | --- | --- |
| `yarn lint` | passed | passed, zero warnings |
| `yarn typecheck` | passed | passed after build and again with original next-env bytes |
| `yarn test` | 2,155 passed / 43 files | 2,176 passed / 44 files |
| `yarn build` | passed | passed; final default production configuration is blocked safely |

The extra 21 unit cases cover strict production/local configuration and source-free compatibility validation. Existing storage, grading, compiler, protocol, lesson and navigation coverage stays enabled. Old assertions that intentionally expected automatic fallback/v4 init were updated for the required new contract; malformed/stale/security assertions were retained. The inherited whitespace-origin test now asserts blocked local configuration instead of accepting whitespace as fallback.

## Browser checks executed

Chromium 156.0.8078.4 / Firefox 157.0, local production app at `http://localhost:3118`; isolated host `http://127.0.0.1:4100` allowlisted for that exact app. Profiles are explicit local test profiles, not deployed HTTPS production hosts.

| Suite | Chromium | Firefox | Evidence |
| --- | ---: | ---: | --- |
| Five-challenge grading programs, including cleanup v2 | 63/63 | 63/63 | `<engine>/final-grading.json` |
| Five-challenge UI, independent progress and responsive experience | 136/136 | 136/136 | `<engine>/experience.json` |
| Grading protocol, forged/stale/cross-challenge results | 65/65 | 65/65 | `regression/protocol-<engine>.json` |
| Original Counter behaviors and regression | 99/99 | 99/99 | `regression/<engine>-dedicated/grading-report.json` |
| Compatibility gate and retry, dedicated local + explicit fallback | 35/35 each profile | 35/35 each profile | `<engine>/compatibility.json` (latest fallback) and per-profile stdout |
| Dedicated isolation/editor/security/resource matrix | 162/162 | 159/159 | `regression/matrix/<engine>-dedicated/report.json` |
| Explicit fallback matrix | 147/147 | 144/144 | `regression/matrix/<engine>-fallback/report.json` |
| 119 lessons, eight groups, modes and preferences | 24/24 | 24/24 | `regression/curriculum-<engine>.json` |
| Collapsible navigation, five widths, both themes | 171/171 | 171/171 | `regression/ed017/<engine>/branch-verification.json` |
| Cleanup revision migration without execution/data loss | 5/5 | 5/5 | `<engine>/cleanup-migration.json` |
| Accessibility scenarios | 9/9; zero axe violations | 9/9; zero axe violations | `<engine>/accessibility.json` |
| Invalid credential-bearing production origin blocked | 42/42 | 42/42 | `<engine>/blocked-invalid.json`, `invalid-bundle-scan.json` |
| Same-origin production target blocked | 42/42 | 42/42 | `<engine>/blocked-same-origin.json`, `same-origin-configuration.json` |
| Missing production configuration blocked | 42/42 | 42/42 | `<engine>/blocked-missing.json` |

Each blocked-profile run checks all five editors: disabled execution, zero iframes/runtime requests, correct restrictive CSP, accessible configuration warning, saving/restoration without execution, hints, solution reveal, Reset/undo, explicit Clear Progress and reading access. A fake credential marker was absent from client scripts and generated page artifacts; rejected raw input was replaced by a fixed sanitized reason. Real secrets were not used.

The 136-check experience suite covers distinct per-ID drafts/completion/verification/hints/reference history, editing after completion, reset/undo, clearing only the intended challenge, disabled/throwing storage, retry, references and five widths × two themes. Existing completion requires all seven behaviors and the current grading revision. Cleanup v1 restoration retains historical completion and assistance, invalidates current evidence and never executes the draft. No storage coordinator or schema changes were required.

## Coverage qualifications

WebKit was attempted and is **blocked**, not passed. User declined the privileged dependency install. Exact package list and approval decision: [cross-browser.md](cross-browser.md). Real Safari, devices and screen readers were not tested. axe incomplete contrast nodes remain for manual review; zero detected violations does not establish WCAG conformance. Firefox finite native regex blocks the parent, so inherited unbounded-native-hang checks are skipped there. One concurrent navigation run was interrupted during resource stress; its isolated rerun passed 171/171. These are stated limits, not hidden passes.

Dedicated matrix adds 15 host/protocol scenarios over the previous 147/144 fallback numbers. Grading fixtures are 63, reflecting the final ED-022 cleanup audit additions to the earlier 60. Baseline unit count is 2,155, matching the actual final ED-022 audit HEAD rather than the older 2,151 report. Tests were not removed to reproduce historical counts.

## Reproduction

Static checks: `yarn lint`, `yarn typecheck`, `yarn test`, `yarn build`. For ready fallback browser checks build with `NEXT_PUBLIC_LAB_PREVIEW_MODE=local`, then `yarn start -p 3118`. For dedicated local checks also set `NEXT_PUBLIC_LAB_PREVIEW_ORIGIN=http://127.0.0.1:4100`, build the host with `LAB_PARENT_ORIGINS=http://localhost:3118 yarn build:preview-host:local` and serve it with the same allowlist. *(Corrected in ED-025: the production `build:preview-host` now rejects loopback parents; see [configuration-validation.md](../ed-025/configuration-validation.md).)* The matrix runner owns that host and canary ports itself: stop a separately started host before running it. Run stress matrices serially across profiles/engines.

Run `node docs/ed-023/tools/<suite>.cjs`, adding `ENGINE=firefox` for Firefox, `MODE=dedicated` or `MODE=fallback` for the matrix. `verify-blocked.cjs` expects a production-blocked build; `PROFILE` selects its evidence filename. Existing Playwright/axe installations are used without installing dependencies. Performance commands and limits are in [performance.md](performance.md).

## Original implementation result (2026-11-12)

All four final static commands passed. Both generated-type and restored-original-type TypeScript checks passed. Final default build is production-safe and blocks execution without isolated origins. Local fallback/dedicated-local ready profiles and invalid credential/same-origin blocked profiles were separately built and tested; see their configuration reports and stdout logs.

`next-env.d.ts` matches its original SHA-256 (`0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`). All other tracked-file changes are the explicit ED-023 scope in `git-review.json`; ED-015, lesson content, prior QA artifacts, storage service and Yarn lockfile remain byte-identical. Staging is empty and HEAD stays at the baseline commit. No commit or deployment was performed.

Local acceptance is complete with the disclosed unavailable coverage. Production release approval remains blocked on the owner-selected isolated host, deployed headers/compatibility/rollback verification, WebKit/Safari/device/assistive-technology and manual contrast review. See [release-checklist.md](release-checklist.md).

## Final audit and commit scope (2026-11-14)

See [final-audit.md](final-audit.md) for fresh command/browser results, preserved-byte checks and commit scope. Generated evidence files named above are local artifacts, deliberately not tracked by the final ED-023 commit. No WebKit or system dependency installation is part of this audit.
