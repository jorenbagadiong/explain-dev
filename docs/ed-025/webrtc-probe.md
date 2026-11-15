# WebRTC child-frame bypass probe (ED-025 R14)

Runner: [`tools/verify-webrtc-realm.cjs`](tools/verify-webrtc-realm.cjs). Chromium and Firefox only; **WebKit is not covered**.

## Question

`src/lab-runtime/main.ts` deletes `RTCPeerConnection` (and the prefixed variants) before learner code exists, because CSP does not govern WebRTC. Learner code could try to obtain a pristine constructor from a new realm: `document.createElement("iframe")` with no `src` creates an initial `about:blank` document that CSP `frame-src` does not prevent. If that realm were readable, STUN/TURN traffic could reach arbitrary hosts.

## Correction

ED-019 stated the guard holds because "new realms (frames, workers) are blocked by CSP". That is inaccurate for frames. Workers and frame **navigations** are blocked by CSP, but a src-less child frame is still created. What actually stops the bypass is browser-enforced origin isolation: the sandboxed preview document has an opaque origin, its child gets a different opaque origin, and cross-origin property access throws `SecurityError`. Corrected statements:

- [`docs/ed-019/security.md`](../ed-019/security.md), section 4: the one sentence was replaced and marked "Corrected in ED-025". No other historical text changed.
- The `disableWebRtc` comment in `src/lab-runtime/main.ts`. This file is part of the runtime build identity, so the protocol v5 build ID changes; app and runtime are built together, so this has no compatibility impact beyond requiring a paired deployment (as for any runtime change).

## Method

One browser per engine; scenarios measured sequentially against a UDP canary bound to `127.0.0.1` on an ephemeral port. ICE servers list only that canary. STUN binding requests carry no page content and no learner data; nothing is sent to an external endpoint. Firefox excludes loopback interfaces from ICE by default, so the runner sets `media.peerconnection.ice.loopback=true` for the **whole browser**: controls and guarded scenarios share identical network capability. The application, iframe sandbox and CSP are unchanged.

| # | Scenario | Purpose |
| --- | --- | --- |
| C1 | App page, direct constructor | Positive control: the canary observes STUN |
| C2 | App page, src-less child frame constructor | Positive control: the child-frame technique yields a working constructor when the child is same-origin, even though the app page now sends `frame-src 'none'` (proves CSP does not stop src-less frames) |
| C3 | Unguarded fixture with the preview's `sandbox allow-scripts` CSP, direct constructor | Positive control: an opaque origin alone does not stop WebRTC, so the application guard is necessary |
| C4 | Same unguarded fixture, child-frame constructor | Isolates the browser boundary without any application guard |
| T1/T2 | Guarded `/lab-runtime/preview.html`, direct and child-frame | Application guard and browser boundary on the real runtime |
| T3/T4 | The real embedded Coding Lab preview (parent CSP + `sandbox="allow-scripts"` iframe), direct and child-frame | Production embedding path |

The fixture in C3/C4 is served by Playwright route interception at a path the application never serves; it is a test-only page in the test browser.

Result rules: if any of C1–C3 sends no packets the run is **inconclusive** (exit 2), never "passed". Exit 1 on any bypass or unexpected behavior.

## Results (local explicit fallback build, 2026-11-14)

| Scenario | Chromium 156 | Firefox 157 |
| --- | --- | --- |
| C1 control, app page direct | constructed, 4 packets | constructed, 5 packets |
| C2 control, app page child frame | readable, constructed, 4 packets | readable, constructed, 5 packets |
| C3 control, unguarded opaque origin direct | constructed, 4 packets | constructed, 5 packets |
| C4 unguarded opaque origin child frame | `SecurityError`, 0 packets | `SecurityError`, 0 packets |
| T1 guarded preview direct | `undefined`, 0 packets | `undefined`, 0 packets |
| T2 guarded preview child frame | `SecurityError`, 0 packets | `SecurityError`, 0 packets |
| T3 embedded preview direct | `undefined`, 0 packets | `undefined`, 0 packets |
| T4 embedded preview child frame | `SecurityError`, 0 packets | `SecurityError`, 0 packets |

Both engines: **passed**, all positive controls valid, 10/10 checks. The Phase 1 Firefox probe had an invalid control (0 packets without the loopback preference); that result is superseded.

## Interpretation

| Control | Kind | Evidence |
| --- | --- | --- |
| Opaque-origin isolation of child frames | Browser-enforced | C4, T2, T4 |
| Deleted WebRTC constructors | Application-level, same realm, defense in depth | C3 vs T1/T3 |
| CSP `frame-src` | Browser-enforced for navigations only; does not stop src-less frames | C2 |
| CSP `worker-src 'none'` | Browser-enforced (existing ED-019 matrix) | Not re-tested here |

Residual risk: learner code shares the runtime realm, and this probe covers the tested constructor paths in two engines. Behavior in WebKit/Safari, and future browser changes to `about:blank` origin inheritance, are unverified.
