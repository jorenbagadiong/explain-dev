# Production configuration validation (ED-025 R11)

Shared logic: [`preview-host/config.mjs`](../../preview-host/config.mjs) (`resolvePreviewConfiguration`, `deploymentMarker`, `assertReleaseConfiguration`, `previewHostProfileProblems`). Consumers: `next.config.ts`, `scripts/build-preview-host.mjs`, `src/lib/lab/preview-target.ts` and tests.

## What changed

| Gap from the Phase 1 audit | Before | After |
| --- | --- | --- |
| Production preview-host build accepted loopback parents | `LAB_PARENT_ORIGINS=http://localhost:3118 yarn build:preview-host` produced a host marked `production` | The default (production) profile rejects any loopback or non-HTTPS parent and exits 1 before building. Loopback testing uses the explicit `--local` profile (`yarn build:preview-host:local`). Mixed lists are rejected. |
| Local fallback on non-Vercel hosts relied on client checks | Only `VERCEL`/`VERCEL_ENV` blocked `NEXT_PUBLIC_LAB_PREVIEW_MODE=local` | Generic hosting markers (`VERCEL`, `VERCEL_ENV`, `NETLIFY`, `CF_PAGES`, `RENDER`, `RAILWAY_ENVIRONMENT`, `AWS_APP_ID`, `FLY_APP_NAME`) block it. A local build that names a non-loopback `NEXT_PUBLIC_LAB_APP_ORIGIN` is blocked (`local-origin`). The local/dev preview-host profiles refuse to build under those markers. |
| Unsafe release builds could silently ship blocked or local execution | Build succeeded with execution blocked | Declaring `LAB_RELEASE_PROFILE=production` makes **both** builds fail unless the app resolves to the dedicated cross-site HTTPS configuration and the host uses the production profile. Any other non-empty value fails. |

Marker detection is a heuristic; it is not relied on alone. The explicit release declaration, the existing runtime loopback checks (`previewTargetAllowed` in the app, the runtime's own origin check in `src/lab-runtime/main.ts`) and the deployment header check remain independent layers. Error messages name the marker or the position of the bad origin, never environment values.

## Expected behavior by environment

| Environment | App build | Preview-host build | Result |
| --- | --- | --- | --- |
| Local development | `yarn dev` (`MODE=local`) or `yarn dev:isolated` | `build:preview-host:dev` (defaults to `http://localhost:3000`) | Same-origin fallback or dedicated-local on loopback. Unchanged. |
| Local production-like testing | `NEXT_PUBLIC_LAB_PREVIEW_MODE=local [NEXT_PUBLIC_LAB_PREVIEW_ORIGIN=http://127.0.0.1:4100] yarn build` | `LAB_PARENT_ORIGINS=http://localhost:3118 yarn build:preview-host:local` | Executes on loopback only. **Changed command:** the earlier `yarn build:preview-host` with a loopback parent now fails with instructions to use `--local`. |
| CI verification | As local production-like testing (`CI`/`GITHUB_ACTIONS` are not hosting markers) | `--local` | Executes on loopback in the CI browser. A CI system that sets a hosting marker must not use local profiles. |
| Vercel preview deployment | Production mode with exact origins; `VERCEL*` markers present | Production profile | Local profiles are refused. The app's `appOrigin` must equal the page origin, so per-branch preview URLs show execution **blocked** (fail closed) unless separately configured. |
| Public production deployment | `LAB_RELEASE_PROFILE=production NEXT_PUBLIC_LAB_APP_ORIGIN=https://… NEXT_PUBLIC_LAB_PREVIEW_ORIGIN=https://…` | `LAB_RELEASE_PROFILE=production LAB_PARENT_ORIGINS=https://<app> yarn build:preview-host` | Both builds fail on any unsafe value; otherwise the dedicated cross-site configuration and HSTS are built. |

Default `yarn build` with no configuration is unchanged: execution is blocked (`frame-src 'none'`), all editors, drafts, hints and reading stay available.

## Validation matrix (tests)

`src/lib/lab/release-profiles.test.ts`, `src/lib/lab/release-config.test.ts`, `src/lib/security/app-headers.test.ts`:

| Case | Expected | Covered |
| --- | --- | --- |
| Local mode, no origin / loopback app origin / loopback dedicated preview | Executable on loopback | Unit |
| Local mode + each of the eight hosting markers | `blocked: local-deployment` | Unit (each marker) |
| Local mode + public app origin | `blocked: local-origin` | Unit |
| Local mode + credential-bearing app origin | `blocked: invalid-origin`, raw value not echoed | Unit |
| Forged same-origin/dedicated-local target on a public parent | Not allowed at runtime | Unit |
| `LAB_RELEASE_PROFILE=production` with missing, local, dedicated-local, same-site or loopback-app config | Throws | Unit; real `next build` fails for `same-origin` and `missing-origin` |
| `LAB_RELEASE_PROFILE=prod` | Throws | Unit |
| Release profile with valid separate HTTPS origins | Passes | Unit |
| Production host: loopback, `127.0.0.1`, mixed public+loopback parents | Rejected; message has no raw origin | Unit + real CLI |
| Production host: missing / malformed parent | Exit 1 | Real CLI |
| `--local` with public parent, or with `NETLIFY` set | Exit 1 | Real CLI |
| `--dev` with `VERCEL` set; `--dev --local` together | Exit 1 | Real CLI |
| `--local` with loopback parent | Builds | Browser regression build (see verification) |

All CLI rejections exit before Vite runs or `preview-host/dist` is touched.
