# Protocol compatibility

Protocol: **5**. Runtime identity: 64 lowercase hexadecimal SHA-256 characters, derived by `scripts/lab-build.mjs`. Both must match exactly. App package version is not a compatibility condition.

| Message | Transport | Required verification |
| --- | --- | --- |
| hello | frame → parent window | exact frame source, opaque origin, channel, protocol, build |
| probe | parent → frame + transferred port | exact allowlisted parent source/origin, channel, protocol, build, session, run; no source |
| ready | frame → private port | exact schema, protocol, build, session and run |
| init | parent → private port | exact schema, matching probe identity, source size/name, optional known challenge ID; accepted once |
| events/theme | private port | existing exact schemas, session/run, challenge/revision validation |

No source is sent on hello or probe. A window-level ready does not establish compatibility. Incorrect ready messages are rejected; without a valid ready the deadline fails closed. Duplicate hello cannot obtain a second channel. Frame reload/navigation closes the session. A replaced frame's port is closed, and old run/session messages cannot complete a new run.

Older/newer, missing/malformed protocol/build and different execution-source identities fail closed. Runtime changes during partial rollout or rollback intentionally require a matching app/runtime pair. Retrying Run after updating the host starts a new frame/session; no app reload is required. Cached stale artifacts still fail safely.

`tools/verify-compatibility.cjs` exercises matching, v4, v6, missing/malformed protocol, missing/malformed/different build, delayed ready, stale nonce, future run, window-only ready, duplicate hello, reload during probe, wrong-ready build and safe retry. Its trace records whether any source crossed before verification. The existing grading protocol suite separately covers stale/cross-challenge/forged results.

The build ID is self-reported by the configured trusted runtime. It detects accidental deployment skew, not a malicious replacement host that lies about its identity. HTTPS, host access control, immutable hashed assets and deployed CSP remain prerequisites. Grading is local learning feedback and cannot provide tamper-proof certification once learner code shares the runtime realm.

## Deployment and rollback procedure (owner action; not performed)

Build both artifacts from the same locked execution inputs. Check that the app's public build identity matches the runtime's hello. Publish immutable runtime assets before updating its HTML; then update the app. Verify mismatch behavior and retry on the deployed origins. During rollout execution may temporarily block, with editor/drafts still usable.

Roll back the app and preview artifact as a pair from a retained known-compatible build. Do not disable compatibility checks or silently switch to the local fallback. Verify headers, both identities, one Run and one grading run after rollback. Existing draft/completion revision rules remain independent from protocol identity; a protocol-only release does not erase learner progress.
