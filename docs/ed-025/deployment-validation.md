# Deployment validation tooling (ED-025 R1, R2, R6)

Two opt-in, read-only tools for a future, separately authorized release. Neither runs during `yarn build`, `yarn test` or development, and neither deploys, discovers projects, changes DNS/hosting settings or rolls anything back. No public URL was contacted in ED-025.

## Header check — `scripts/release/check-headers.mjs`

```sh
yarn release:check-headers --app-origin https://<app> --preview-origin https://<preview> \
  [--alias https://www.<app>] [--practice-path /practice/react/use-state-counter] [--json report.json]
# local fixtures only:
node scripts/release/check-headers.mjs --app-origin http://localhost:3118 --preview-origin http://127.0.0.1:4100 --allow-insecure-localhost
```

Origins come only from arguments or `RELEASE_APP_ORIGIN`, `RELEASE_PREVIEW_ORIGIN`, `RELEASE_APP_ALIASES`. They must be exact `https://` origins; `http://localhost`/`127.0.0.1` is accepted only with `--allow-insecure-localhost`, and such a run is labeled **LOCAL FIXTURE — not deployed-host verification**. Only GET requests are issued. Redirects are followed only among the supplied origins (plus the app's own `http://` form for the HTTPS-redirect check); a redirect to any other host is reported, not followed. No environment values other than the origins are printed. Output: a human-readable list plus optional JSON. Exit 0 when no critical check fails, 1 on any critical failure, 2 for invalid invocation.

| Scope | Critical checks | Warnings |
| --- | --- | --- |
| App | HTTPS origin; root 200 on the canonical origin; `text/html`; `nosniff`; safe `Referrer-Policy` when set; `frame-ancestors` `'none'`/`'self'` on root and Practice; Practice `frame-src` exactly the preview origin; non-Practice pages allow the preview frame (a document keeps its CSP across client navigation); HSTS present on HTTPS; each `--alias` permanently (301/308) redirects to the canonical origin | Missing `Referrer-Policy`, `Permissions-Policy`, `object-src`, `base-uri`; duplicate CSP headers; HSTS under one year; `http://` not redirecting to HTTPS |
| Preview | HTTPS origin; host name differs from the app; `preview.html` 200 on the preview origin, `text/html`, `nosniff`, no `Set-Cookie`; CSP present with `sandbox` exactly `allow-scripts`; `default-src`, `connect-src`, `frame-src`, `worker-src`, `object-src`, `form-action`, `base-uri` all `'none'`; `script-src` without broad/inline/eval sources; `frame-ancestors` an explicit allowlist that includes the app and (on HTTPS) no loopback parent; hashed runtime referenced, 200, JavaScript type, `nosniff`, no cookies; unknown paths return 404 (no SPA fallback) | Redirect on `preview.html`; duplicate CSP; extra `frame-ancestors` entries; `Permissions-Policy`; `Referrer-Policy` not `no-referrer`; `preview.html` not revalidated; runtime not immutable for a year; missing HSTS; 404 without sandbox CSP/`nosniff` |

Checks that are not applicable (HTTPS/HSTS on loopback, aliases not supplied, preview not supplied) are reported as **SKIP**, never as passed.

## Smoke test — `scripts/release/smoke-test.mjs`

```sh
yarn release:smoke --mode dry-run      --app-origin https://<app> --preview-origin https://<preview>
yarn release:smoke --mode local-fixture --app-origin http://localhost:3118 --preview-origin http://127.0.0.1:4100
PLAYWRIGHT_CORE=<installed playwright-core> yarn release:smoke --mode deployed \
  --app-origin https://<app> --preview-origin https://<preview> [--alias https://www.<app>] \
  [--expected-build-id <64 hex>] [--engine chromium|firefox] [--json smoke.json]
```

`--mode` is mandatory. `dry-run` makes no network or browser activity and reports every check as skipped ("NOT deployed-host verification"). `local-fixture` accepts only loopback origins; `deployed` refuses them. The expected build identity defaults to `scripts/lab-build.mjs` for the current checkout, so run it from the commit being released (or pass `--expected-build-id`).

| Check | Mandatory | How |
| --- | --- | --- |
| app-available, preview-available, security-headers, canonical-redirects | yes (aliases optional) | Header check above |
| runtime-identity | yes | The served hashed runtime contains the expected build ID |
| app-identity | yes | JavaScript loaded by the challenge page contains the same build ID |
| handshake | yes | Fresh browser context reaches `data-preview-status="ready"` |
| no-source-before-ready | yes | Parent-realm `MessagePort` trace (observation only, never inside the preview realm): no message with source before a `ready` was received |
| preview-execution | yes | Repo-owned Counter starter renders (`rendered` received) |
| grading | yes | Run Tests on the unedited starter completes with an "N of 7 tests passed" summary (no learner code is typed) |
| incompatible-identity | yes | In that browser only, the real runtime is served with its build ID replaced (original headers kept); execution must not reach ready and no source may be sent |
| incompatible-retry | yes | The original runtime is served again and Run reaches ready (rollback recovery, no page reload) |
| preview-unavailable | yes | Preview requests are aborted in that browser only; execution fails closed while the editor stays available |
| rollback-pair | no (skipped) | Performed by re-running the smoke test against the restored pair |

Each scenario uses a new browser context (no stored progress, service workers blocked, discarded afterwards). The tool never fills the editor or touches storage APIs itself; the app's own behavior inside the discarded context (for example a grading verification record) never reaches real users. The report records `releasePair` (origins, runtime file, build ID) for the release log.

## Intended deployment order (future, owner-authorized)

1. Build app and preview artifacts from the same commit with `LAB_RELEASE_PROFILE=production` (both builds fail on unsafe configuration).
2. Deploy the preview host (immutable hashed runtime, `no-cache` HTML).
3. Deploy the application.
4. Run `release:check-headers` against the two origins (and aliases).
5. Run `release:smoke --mode deployed` in Chromium and Firefox.
6. Record the release pair from the smoke report (commit, build ID, runtime file, origins).

During steps 2–3 execution may be blocked for users whose app and runtime do not match; editing and progress stay available (fail closed).

## Rollback (future, owner-authorized)

Roll back **both** artifacts to deployments built from one known-good commit; never mix commits and never enable the local fallback or bypass the handshake to recover. Then re-run the header check and `release:smoke --mode deployed --expected-build-id <id from the recorded pair>`. Learner progress is keyed by challenge grading revisions, not by build identity, so a protocol/runtime rollback does not clear drafts or history.

## Local-fixture evidence

See [phase-2-verification.md](phase-2-verification.md). Those runs prove the tooling and the local build; they are not deployed-host verification.
