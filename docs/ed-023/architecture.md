# ED-023 architecture

This is a local hardening milestone, not production release approval. Baseline: clean `main`, HEAD `a527e4eed05bf3bf1e863e312a90c2a0979cdffe`; ED-022 commits `7353dd2` and `a527e4e` are ancestors. No dependency additions, lesson changes, persistence format changes, or new challenges are intended.

## Decision

Retain the shared editor, disposable iframe, compiler, grader and persistence service. Extend their existing private MessagePort protocol with a source-free compatibility probe. Protocol v5 deliberately rejects v4: v4's window-level init transfers code before proving the new compatibility contract. No remote compatibility lookup or downloadable policy is used.

Separate the app's UI version from an exact execution-source identity. `scripts/lab-build.mjs` hashes sorted execution runtime files, compiler, diagnostics, protocol, grading schema, Vite configuration, Yarn lockfile, and the identity script itself. Independent app and preview builds from those same inputs agree; UI-only releases can remain compatible. Changes to those inputs require a paired runtime. This is a deterministic source/dependency contract, not binary reproducibility or remote attestation. Origins and build profile are separately validated, not part of the hash.

## Flow

1. Validate sanitized configuration and the actual parent origin before mounting a frame.
2. Load the configured preview with `sandbox="allow-scripts"`, no same-origin permission, and no referrer.
3. Receive a protocol/build hello from that exact frame with opaque `null` origin.
4. Transfer a private port carrying only protocol, build, random session and run ID.
5. Verify ready on that port against all those values.
6. Transfer learner source and optional challenge ID on the verified port; start the render/grading deadline.
7. Dispose the port and frame on replacement, error, navigation, timeout or grading completion.

The hello deadline covers the probe phase too. Existing heartbeat, frame source checks, message validation, bounded rejection count, run/challenge validation and stale-result handling remain in place. Execution and grading still use fresh documents. Restored code stays inert until Run or Run Tests.

## Configuration

`preview-host/config.mjs` is shared by build and client target validation. The client receives only a sanitized resolved target and build identity, never raw rejected origin input. Missing or invalid production configuration produces a usable reading/editor build with execution blocked and Practice `frame-src 'none'`.

Production requires exact HTTPS `NEXT_PUBLIC_LAB_APP_ORIGIN` and `NEXT_PUBLIC_LAB_PREVIEW_ORIGIN`, on clearly separate sites. Exact same host/origin and matching last-two-label suffixes are rejected. This conservative check can reject safe public-suffix pairs (including separate `vercel.app` projects); it is not a public suffix list implementation. Choose separate dedicated registrable domains for release, and verify actual deployed headers and cookies.

Local operation requires explicit `NEXT_PUBLIC_LAB_PREVIEW_MODE=local`, loopback parent and (if dedicated) loopback preview origin. Local mode is rejected when Vercel deployment markers are present, including preview deployments. The fallback runtime also requires the explicit local build flag and its actual loopback URL. `yarn dev` sets the explicit local flag; `yarn dev:isolated` uses the dedicated local host. Other hosting must never set local mode in its release build; even a mistakenly uploaded local build refuses non-loopback parents.

Configuration failure disables execution controls and keyboard execution, displays an accessible error, and leaves code editing, draft persistence, reading, hints, reference solutions, Reset/undo and Clear Progress available. Reset changes code but does not run when execution is unavailable.
