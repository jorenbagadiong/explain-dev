# ED-024 implementation

Starting branch/HEAD: `main`, `68dc40d50c47175dc1450501457b7a1fb97e56f2`. The index and tracked worktree were clean; 169 generated ED-023 artifacts were already untracked and are preserved. Initial tracked/untracked hashes and `next-env.d.ts` bytes were saved under `/tmp/explain-dev-ed024/` before implementation.

Changes:

- Typed canonical-plus-supplemental relationship resolver and integrity tests.
- Server-rendered contextual cards after Learn content, using existing metadata and styling; no new article body content or routes.
- Shared read-only progress decoder extracted without changing its schema/behavior, and four-state summaries on lessons and the Practice directory.
- Controlled origin-ID return links with refresh/new-tab support and validated mode vocabulary. Existing canonical lesson links remain available for direct/invalid contexts.
- Small article URL-mode synchronization island, preserving static server Learn content and the existing mode controls/slots.
- Directory links to the actual associated published lessons, with canonical links first and no editor/runtime on the index.
- Verified accessibility fix: scrollable lesson code examples are keyboard-focusable, named and have an inset visible focus outline. Code text, typography and ED-015 visual styling are preserved.
- Mapping, progress, navigation, server rendering and client import-boundary tests; a new Chromium/Firefox integration runner writes evidence only under `/tmp/explain-dev-ed024/`.

The first full unit run detected the new Practice section's redundant ID as an unmatched table-of-contents anchor. Removing the unneeded ID preserved all existing anchor tests unchanged. The first browser scan found keyboard-inaccessible mobile code scrollers; the CodeBlock focus attributes address that verified defect. Initial Chromium harness setup tried storage instrumentation in `about:blank`; setup is now scoped to the app origin, with application errors still reported rather than filtered.

Exact changed paths: [files.txt](files.txt). Architecture and progress semantics: [architecture.md](architecture.md). Actual verification and limits: [verification.md](verification.md). Bundle data: [performance.md](performance.md).

No dependency, lockfile, sandbox/CSP, protocol, grading implementation, reference solution, challenge definition, article body, preference schema or storage coordinator change. The read codec is shared through the original progress API; existing grading mutations remain intact. No staging, commit, push, merge, tag or deployment is authorized in ED-024.
