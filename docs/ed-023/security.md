# Security review

ED-023 adds a source-free private-port compatibility gate and production execution gating. It does not expand learner privileges. Parent code does not evaluate learner source. Compilation/execution remain in an opaque iframe with only `allow-scripts`; CSP sandbox, no-referrer and restricted parent frame-src remain enforced. Dedicated preview host headers and exact parent allowlist are retained.

Invalid origin strings are rejected without echoing their raw contents. Client configuration includes public origins only after validation; usernames, passwords, paths, queries, fragments, non-HTTPS production origins and same-site targets are rejected. No credentials or deployment secrets are required by this implementation. Build artifacts with invalid fake credential input are checked separately; never use real secrets as test fixtures.

The sandbox regression suite probes parent DOM/cookies/localStorage, parent navigation, popup/forms, fetch/XHR/beacon/WebSocket/EventSource, images, scripts, workers, object/media/font/CSS vectors, link redirects and WebRTC/STUN canaries. Message suites cover forged, malformed, stale and cross-challenge traffic. Evidence and actual counts are in [verification.md](verification.md).

## Residual risks

- CSP and iframe sandbox are the boundary. JavaScript guards (WebRTC, navigation and timers) are defense in depth, not universal network isolation.
- Self-navigation may initiate a request to an allowed preview origin before the parent observes a second load and removes the frame. Do not place privileged authenticated endpoints, sensitive cookies or user data on that host.
- Learner code shares the runtime realm and can tamper with instrumentation. The build identity is not host authentication or cryptographic execution attestation.
- Transformed loop guards, timeouts, heartbeats and fresh frames reduce accidental hangs; recursion, DOM expansion, native calls, memory pressure and browser renderer scheduling cannot be universally contained in browser JavaScript.
- Cleanup grading revision v2 observes actual setInterval/clearInterval cancellation for the tested effect setup/dependency replacement/unmount scenarios. Its browser timer instrumentation is bounded to the tested APIs and disposable grading realm. It does not prove absence of all timers, observers, subscriptions, network requests, native resources or intentional tampering.
- WebKit/Safari and real device behavior remain unverified here. Web Locks and browser storage can be unavailable; the existing persistence coordinator fails visibly unsaved rather than falling back to unsafe cross-tab overwrite.
- Separate production domains, deployed headers, browser behavior, cookie policy and app/preview rollout remain release prerequisites. No production infrastructure has been configured or changed.
