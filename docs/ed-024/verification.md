# ED-024 verification

Evidence and command logs are kept under `/tmp/explain-dev-ed024/`; older ED-023 evidence is not overwritten. The new `tools/verify-integration.cjs` uses the installed Playwright/axe environment and creates no project dependencies.

Final static checks passed: `yarn lint` (zero warnings), `yarn typecheck` (including restored original `next-env.d.ts`), `yarn test` (**2,225 tests in 49 files**) and default `yarn build`. An explicit loopback-only local production build was also tested for execution. All routes remain statically generated; default production configuration continues to fail closed without a configured isolated host.

| Browser checks | Chromium | Firefox |
| --- | ---: | ---: |
| ED-024 integration: mappings/progress/navigation/responsive/keyboard | 231/231 | 231/231 |
| Existing five-challenge experience/persistence/assistance | 136/136 | 136/136 |
| Existing grading programs | 63/63 | 63/63 |
| Protocol v5/stale/foreign-result checks | 65/65 | 65/65 |
| 119 lessons, eight groups and learning modes | 24/24 | 24/24 |
| Desktop/mobile navigation, widths/themes | 171/171 | 171/171 |

Both integration runs completed without failed checks or collected application errors. All five reference solutions still pass seven behavioral tests. Reset/undo, explicit Clear Progress, hints, reference reveal and independent drafts remain covered by the unchanged 136-check experience suite.

Automated axe scans report **zero violations** in both engines at 375/1440px in light/dark themes. The final code-scroller semantic refinement (`role="region"` for its accessible name) was rechecked on the final default build: four focused keyboard/axe scenarios per engine passed, with zero violations. Incomplete contrast and inherited desktop navigation ARIA checks remain for manual review. No issue is filtered out of the reports. Existing grading/protocol/curriculum runs preceded the final read-only directory/code-scroller refinements; the final experience/integration/navigation runs and focused accessibility recheck cover those refinements, which do not change runtime/grading code.

The new integration suite checks all eight relationships, mapped/unmapped articles, Learn-only cards, four persisted progress states, corrupt/future/denied storage, revision changes, cross-tab updates, read-only visits, actual Counter grading and return-to-lesson updates, direct/refresh/new-tab navigation and rejected origin contexts. It tests five viewport widths in both themes, actual keyboard traversal, code scroller keyboard access, reduced motion and automated axe scans.

Existing ED-023 runners are copied to `/tmp` with only their output prefix changed. Existing all-five grading, protocol/stale-result, persistence/hints/solutions/reset/undo/clear, curriculum/learning-mode and navigation assertions remain enabled. Their raw evidence remains local; no historical test is weakened to obtain a particular count.

Responsive coverage uses 320, 375, 768, 1024 and 1440px in both themes and reduced motion. New practice links are descriptive, keyboard-accessible, visibly focused and at least 44px high. The browser suite verifies the real grading → return → verified state, edit → historical state, cross-tab article/directory updates and read-only storage/lease behavior. Invalid/duplicate/unrelated lesson or mode context never supplies a return destination.

Reproduce with `NEXT_PUBLIC_LAB_PREVIEW_MODE=local yarn build`, `yarn start -p 3118`, then `ENGINE=chromium` or `ENGINE=firefox node docs/ed-024/tools/verify-integration.cjs`. Installed browser paths can be overridden with `PLAYWRIGHT_CORE`/`CHROME_PATH`. No additional dependency is installed. The final bundle comparison uses ordinary default builds, not the execution-enabled local test profile.

Final scope is listed in [files.txt](files.txt). HEAD remains `68dc40d`, the index is empty, and no commit/push/merge/tag/deployment is performed. Original `next-env.d.ts`, lesson/challenge content, ED-015 styles, sandbox/runtime/grading implementation, storage coordinator, lockfile and 169 pre-existing QA artifacts are preserved byte for byte. Only the intended shared article composition, mode handling, read-only progress and code-scroller accessibility files change.

## Coverage limits and release blockers

Automated results do not establish manual WCAG conformance. Real screen readers, forced colors/zoom, physical iOS/Android and Safari remain untested. WebKit remains blocked by the previously documented system libraries; no WebKit or privileged dependency installation is performed.

ED-023 release prerequisites remain: owner-selected isolated HTTPS preview hosting, deployed headers/CSP, compatibility and rollback verification, browser/device/assistive-technology coverage, and review of shared-thread/resource limits. This milestone integrates local learning flows and does not approve production release.

Suggested ED-025 scope: finish the outstanding release validation and manual accessibility/device coverage before expanding the challenge catalog. No ED-025 work is performed here.
