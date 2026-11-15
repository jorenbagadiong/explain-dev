# Application security headers (ED-025 R9)

Source of truth: [`src/lib/security/app-headers.mjs`](../../src/lib/security/app-headers.mjs), returned unchanged by `next.config.ts` `headers()`. The isolated preview host policy in [`preview-host/policy.mjs`](../../preview-host/policy.mjs) is not changed.

## Before and after

| Path | Before ED-025 | After ED-025 |
| --- | --- | --- |
| Every application route (home, 119 lessons, Practice directory and challenges, 404s, `/_next/*`) | No security headers, except `/practice/*` which sent CSP `frame-src <preview>` | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, display capture, motion sensors, payment, USB disabled), `X-Frame-Options: DENY`, and one CSP: `base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; frame-src <preview>` |
| `frame-src <preview>` value | Practice only | Same value as before on Practice, now on all app pages: `'none'` when execution is blocked, `'self'` for the explicit local fallback, the exact preview origin for dedicated modes |
| `/lab-runtime/*` (same-origin local fallback document) | Preview policy (`sandbox allow-scripts`, `frame-ancestors 'self'`, …) | **Unchanged.** The application rule excludes this path, so it receives no `X-Frame-Options` or `frame-ancestors 'none'` that would stop the app embedding it |
| HSTS | None | `Strict-Transport-Security: max-age=31536000` only when the build resolves to the validated **dedicated HTTPS** configuration; never for loopback/local profiles |

Two disjoint rules mean each path gets exactly one CSP:

| Rule source | Sets |
| --- | --- |
| `/:path((?!lab-runtime/).*)` | All application headers including the single application CSP (and HSTS when dedicated) |
| `/lab-runtime/:path*` | Existing preview policy |

Verified against a real `next start` build with `curl -I` (lessons, home, `/frontend`, `/practice`, a challenge, `/practice-notes`, `/_next/static/*`, 404s, `/lab-runtime/preview.html`): exactly one CSP header on each.

## Why one CSP for every page (regression found and fixed during ED-025)

The first implementation sent `frame-src 'none'` on non-Practice pages and the preview origin only on Practice. The inherited ED-024 integration suite then failed in Chromium: following "Open Build a Counter" from the useState lesson left the preview `stopped`, with a `frame-src` violation for `/lab-runtime/preview.html`. A document keeps the CSP it was loaded with across App Router client-side navigation, so the lesson's `frame-src 'none'` still applied on the challenge. Per-route frame policies cannot work in a single-page navigation model.

The fix gives every application page the same CSP, with `frame-src` limited to the configured preview. This is still strictly tighter than before ED-025 (lessons previously had no `frame-src` at all) and keeps Practice's value unchanged. Guards against recurrence:

- Unit: every application path in every preview mode yields one identical CSP.
- Browser (`tools/verify-phase2.cjs`): lesson → challenge via the real in-app link reaches `ready` with zero CSP violations, in both engines and themes.
- Deployment check: `app/root-allows-preview-frame` is a critical check.

## Why each directive

- `frame-ancestors 'none'` + `X-Frame-Options: DENY`: no application page may be framed (clickjacking of Clear Progress, Reset or Reveal). `X-Frame-Options` is for older browsers; modern browsers use `frame-ancestors`.
- `frame-src <preview>`: the only frame any app document may load is the configured Coding Lab preview.
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`: the app uses no plugins, `<base>` or forms; these remove legacy injection vectors at no cost.
- `Referrer-Policy: strict-origin-when-cross-origin`: states the modern browser default explicitly so host defaults cannot weaken it. The preview iframe keeps its own `referrerpolicy="no-referrer"`.
- `Permissions-Policy`: the app needs no device features; this also prevents delegating them to the preview iframe.
- HSTS: browsers ignore HSTS over plain HTTP and loopback profiles must keep working, so it is emitted only for the validated HTTPS dedicated build. `includeSubDomains`/`preload` are deliberately omitted (they affect every subdomain of the owner's domain; owner decision). The deployment header check requires HSTS on an HTTPS app, whether the app or the host sends it.

## CSP protections not enforced (documented limitation)

`script-src`, `style-src` and `default-src` are intentionally absent:

- All 119 lessons and the Practice pages are statically prerendered. The App Router's inline flight-data scripts and the `next-themes` bootstrap script are inline. A script policy would need either `'unsafe-inline'` (no meaningful protection) or per-request nonces, which require dynamically rendering every page through middleware/proxy (losing static generation). Next.js does not provide automatic hash-based CSP for these inline scripts.
- Inline `style` attributes are used by components and libraries; `style-src` without `'unsafe-inline'` would break rendering.

The application CSP therefore does **not** mitigate XSS script execution. That remains reliant on React's escaping, no `dangerouslySetInnerHTML` in application code, and keeping learner code inside the isolated preview, where the preview CSP and iframe sandbox remain the boundary. A nonce-based script policy is an architecture decision (dynamic rendering, caching cost) and is deferred.

## Browser verification

`tools/verify-phase2.cjs` (Chromium and Firefox, light and dark): zero `securitypolicyviolation` events on a lesson, home, the Practice directory and a challenge; the theme bootstrap still runs; the article mode control hydrates and updates the URL; lesson → challenge client navigation and direct challenge loads reach `ready`; a lesson framed by a foreign page loads none of the app's script chunks (with an unframed positive control). Results: [phase-2-verification.md](phase-2-verification.md).

## Not verified here

Deployed CDN behavior (header merging, host-added HSTS, redirects) can only be checked against real origins with [`scripts/release/check-headers.mjs`](deployment-validation.md). No deployment was performed.
