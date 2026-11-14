# ED-023 implementation and scope

Git baseline: clean `main` at `a527e4eed05bf3bf1e863e312a90c2a0979cdffe`. Both reported ED-022 commits `7353dd2` and `a527e4e` were verified. Baseline lint/typecheck/build passed; 2,155 unit tests passed in 43 files. Ignored build/cache directories already existed. `next-env.d.ts` was recorded byte for byte before building.

## Changes

- `preview-host/config.mjs`, `next.config.ts`, `src/lib/lab/preview-target.ts`: shared strict origin/profile policy, sanitized build configuration, exact actual-parent validation and blocked-production CSP.
- `scripts/lab-build.mjs`, Vite/Vitest configuration, protocol and runtime: deterministic execution-source identity, v5 source-free probe/private-port ready, init only after compatibility validation, explicit loopback fallback flag.
- `preview-frame.tsx`: verify build/session/run readiness before source transfer; preserve existing port lifetime, frame, message, watchdog and grading protections.
- `practice-workspace.tsx`: disable/guard execution when configuration is unavailable, retain editing and progress tools, and show a configuration alert outside the mobile-hidden preview panel.
- `code-editor.tsx`: explicit editable tabindex. `learning-progress.tsx`: immediate visual save accuracy plus coalesced, revision-aware successful-save announcements and immediate detailed unsaved warnings.
- `package.json`, `scripts/dev-isolated.mjs`: explicit local profile on both runtime and app development builds. No new packages, package-manager changes or lockfile edits.
- Protocol/config/sandbox tests updated to assert the new contract; 21 added configuration/handshake cases. Existing behavioral/persistence tests remain enabled. ED-023 browser tools copy/adapt prior runners so old QA artifacts and v4 evidence are preserved.
- README adds current lab setup/configuration behavior and links to release limits. Nine required milestone documents, test reports, screenshots and reproduction tools live under `docs/ed-023/`.

Exact commit scope: [files.txt](files.txt). The final audit on 2026-11-14 authorizes an ED-023 commit only; see [final-audit.md](final-audit.md). Generated screenshots, logs, JSON reports and the WebKit dependency dry-run are retained locally, excluded from the commit, and not required to build the app. The original implementation did not stage or commit changes.

## Scope preserved

No new challenges or grading features, authentication, backend services, lesson edits, storage schema/key changes, animation libraries or 3D work. Five challenges retain their existing shared editor, sandbox, protocol, grader and persistence architecture. Cleanup stays on behavioral revision v2; all other grading revisions are unchanged. Historical completion and current-draft verification retain ED-021/022 semantics.

Final byte comparisons use the initial SHA-256 snapshot for every tracked file. ED-015, all 119 lessons, old QA evidence, Yarn lockfile and `next-env.d.ts` must be unchanged. Next.js rewrites its generated type imports during builds; only that recognized generated variant is restored from the saved original after the final build. Unexpected bytes stop restoration rather than overwriting concurrent work.

## Findings addressed

The old hello/init flow could send learner source before proving runtime compatibility. Unconfigured production builds silently selected fallback. Those are replaced by fail-closed verification and explicit local-only execution profiles. The audit also verified an inaccessible CodeMirror scrolling region and excessive save announcements, then retested the fixes. The mobile configuration warning is now visible even when the Preview panel is hidden.

Remaining release limitations and the owner's declined WebKit dependency installation are documented explicitly; no unavailable engine or assistive technology check is counted as passed.
