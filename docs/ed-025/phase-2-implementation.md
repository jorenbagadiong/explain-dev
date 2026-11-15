# ED-025 Phase 2 — local release hardening (implementation)

Baseline: `main` at `09a9072`, clean tracked worktree, empty index, 169 untracked ED-023 QA artifacts, `next-env.d.ts` SHA-256 `0f70629890b72a0a82e91972cc032c04b658b26c265373cb711cf576bfbf8fcc`. The Phase 1 release-risk audit exists only as the session report; its findings R9, R10, R11, R14, R2 and R1/R6 are the approved scope. No commit, push, merge, tag, deployment, dependency or system-package change was made.

**Status: locally verified, not production validated.**

## R10 — invalid ARIA naming on `<pre>`

| Element | Before | After |
| --- | --- | --- |
| Reference solution (`learning-progress.tsx`) | `<pre tabIndex=0 aria-label>`: a name on the generic role, prohibited by ARIA 1.2 | `role="group"` added; name, focusability and selector (`pre[aria-label="Challenge reference solution"]`) unchanged |
| Diagnostic code frame (`practice-workspace.tsx`) | `<pre aria-label>` (prohibited name); not focusable, so overflowing lines could not be scrolled by keyboard | `ScrollablePre`: `role="group"`, same name ("Code around line N"); joins the Tab order **only while its content overflows** (measured on layout and on resize); visible `:focus-visible` outline |
| Diagnostic details (component stack) | Unnamed, never focusable | `ScrollablePre` named "`<Error name>` details", same overflow-only focus |
| Reported line | Indicated by colour/inset bar only; line numbers are `aria-hidden` | Visually hidden "Line N, reported line:" prefix on the highlighted line |

`role="group"` is used rather than `region` so no landmarks are added (contrast with ED-024's lesson code blocks, which are unchanged pending screen-reader review). The Problems panel is not a live region; the existing `data-lab-status` status remains the only announcement, so naming creates no duplicate announcements. New files: `src/components/lab/scrollable-pre.tsx`; tests in `diagnostic-accessibility.test.ts` and `docs/ed-025/tools/verify-phase2.cjs`.

## R9 — application security headers

See [security-headers.md](security-headers.md). One application CSP (`base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src <preview>`) plus `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` on every app route; HSTS only for the validated HTTPS dedicated build; `/lab-runtime/*` keeps the unchanged preview policy. No `script-src`/`style-src` (documented limitation).

A regression in the first version (per-route `frame-src 'none'` on lessons blocked the Coding Lab after client-side navigation) was caught by the inherited ED-024 integration suite and fixed before verification; details and the added guards are in security-headers.md.

## R11 — production configuration validation

See [configuration-validation.md](configuration-validation.md). Production preview-host builds reject loopback/non-HTTPS parents; new explicit `--local` profile (`yarn build:preview-host:local`) for loopback testing; local/dev profiles and the app's local mode refuse common hosting environments (not only Vercel); a local build naming a public app origin is blocked; `LAB_RELEASE_PROFILE=production` makes unsafe app or host builds fail.

**Workflow change:** `LAB_PARENT_ORIGINS=http://localhost:3118 yarn build:preview-host`, documented in ED-020/ED-023 verification, now fails by design. Use `yarn build:preview-host:local`. In the final audit, only the reproduction instructions in `docs/ed-020/verification.md` (line 76, which also lacked the post-ED-023 `NEXT_PUBLIC_LAB_PREVIEW_MODE=local`), `docs/ed-023/verification.md` (line 49) and the usage comment of `docs/ed-023/tools/ed020-regression-verify-matrix.cjs` were corrected, each marked; historical results were not rewritten.

## R14 — WebRTC rationale and regression

See [webrtc-probe.md](webrtc-probe.md). Corrected the CSP-only explanation in `docs/ed-019/security.md` (one sentence, marked) and the `disableWebRtc` comment in `src/lab-runtime/main.ts`. Added `docs/ed-025/tools/verify-webrtc-realm.cjs` with three positive controls and a loopback-only canary. Because `main.ts` is part of the runtime build identity, the protocol v5 build ID changes; protocol version, schemas and validation are unchanged.

## R2 / R1 / R6 — deployment validation tooling

See [deployment-validation.md](deployment-validation.md). `scripts/release/check-headers.mjs` (read-only header validation) and `scripts/release/smoke-test.mjs` (opt-in dry-run / local-fixture / deployed smoke test), exposed as `yarn release:check-headers` and `yarn release:smoke`. Neither is invoked by build, test or dev scripts (asserted by a unit test). No package was added: Node `fetch`, `node:http` and the already-installed Playwright core are used.

## Changes to existing tests

Inherited assertions that encoded the old header array were updated to the new contract without loosening what they check:

- `src/lib/lab/preview-host.test.ts`: finds the rule by source instead of array index; still asserts Practice `frame-src` is exactly the preview origin (or `'none'` when blocked), and additionally that `/lab-runtime/*` keeps the preview policy.
- `src/components/lab/sandbox-config.test.ts`: asserts the exact rule set and that the blocked build's single CSP ends in `frame-src 'none'` with `frame-ancestors 'none'`.
- `docs/ed-023/tools/verify-blocked.cjs` and `docs/ed-023/tools/ed020-regression-verify-matrix.cjs` (final audit): both compared the Practice CSP against exactly `frame-src <value>`. They now compare against exactly `base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src <value>`: still exact-match, the same `frame-src` value, and every added directive pinned. Older copies of the matrix in `docs/ed-019` to `docs/ed-022/tools` are superseded and left unchanged.

## Exact changed files

See [files.txt](files.txt).
