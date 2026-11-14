# Release checklist and ED-024 recommendation

ED-023 is local hardening. The 2026-11-14 final audit authorizes an ED-023 commit after verification. Push, merge, infrastructure configuration, domain purchase and deployment remain out of scope.

## Required before public release

- Owner chooses application and isolated preview HTTPS origins on clearly separate sites. Set `NEXT_PUBLIC_LAB_APP_ORIGIN`, `NEXT_PUBLIC_LAB_PREVIEW_ORIGIN` and exact `LAB_PARENT_ORIGINS` at build time. Do not set the local profile on a release build. The conservative suffix check can reject distinct public-suffix hosting projects; use a separately owned preview domain instead of weakening validation implicitly.
- Build and retain paired app/preview artifacts with the same protocol v5 execution identity. Never use the public runtime file from an unrelated build.
- Deploy the isolated static host with its existing CSP sandbox, script hashes, frame-ancestors, permissions policy and no-referrer headers. Keep privileged endpoints, authentication and sensitive cookies off that host.
- Verify response headers on deployed HTML, runtime assets and Practice pages, redirects and cache behavior. Confirm the actual app origin matches its built allowlist. Verify the fallback cannot run on public origins.
- Exercise successful execution and grading, mismatched old/new builds, malformed identity, delayed ready, partial deployment, paired rollback and safe retry on the actual HTTPS origins. No source before verified ready.
- Run WebKit after approved system dependencies become available. Run real Safari/iOS and Android, zoom/high contrast and representative screen-reader workflows. Review incomplete automated contrast checks and actual announcement timing.
- Review Firefox shared-thread blocking, navigation and resource limits, grading instrumentation limits and local-only progress risks. Re-evaluate browser security behavior on deployed origins.
- Preserve existing learner data and verify all five challenge IDs/revisions, restoration without execution, explicit conflict handling and historical/current verification semantics in the deployed build.
- Review [security.md](security.md), [accessibility.md](accessibility.md), [cross-browser.md](cross-browser.md), [performance.md](performance.md) and the exact evidence in [verification.md](verification.md). Local passing checks are not release approval.

## Rollback

Retain immutable preview assets and the corresponding app artifact. Roll back both to one known-compatible identity and verify CSP/parent allowlist, a Run and grading before reopening execution. Mixed pairs fail closed; never bypass the handshake or enable fallback to resolve rollout skew. The browser progress schema and challenge revisions are unchanged by ED-023, so rollback must not clear drafts/history.

## Recommended ED-024

Complete release validation and operations documentation before expanding the lab: owner-approved host/domain choice, deployed header/compatibility/rollback checks, WebKit/Safari/device/assistive-technology coverage, manual contrast follow-up and an explicit risk decision. These are proposals for a future authorized milestone, not deployment actions taken here.
