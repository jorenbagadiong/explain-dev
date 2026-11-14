# Accessibility and responsive audit

Target: WCAG 2.2 AA. This audit combines source review, Playwright keyboard/state checks, axe-core and screenshots. It does not establish full conformance. Guidance: [WCAG 2.2](https://www.w3.org/TR/WCAG22/), especially keyboard access, focus visibility, status messages, contrast, reflow, target size and reduced motion. The local Accessibility Audit skill was used at `/home/joren/.codex/plugins/cache/openai-curated-remote/uiuxdesigner/1.1.0/skills/accessibility-audit/SKILL.md`.

## Verified fixes

1. axe flagged the CodeMirror scrolling region as lacking a keyboard-accessible descendant in both themes and widths. Set explicit `tabindex=0` on its contenteditable. Retests report zero axe violations in Chromium and Firefox, at 375 and 1440px in light and dark mode. The full keyboard regression verifies Run → Reset → Run Tests → editor, indentation, Escape+Tab exit and Ctrl/Cmd+Enter, so this does not introduce an editor keyboard trap.
2. Paced typing previously generated eight live save updates for four characters. Keep accurate visual saving/saved state immediate, but use a separate polite atomic region for successful saves after two quiet seconds. Revision checking suppresses stale success announcements; pending/failed saves are never announced as saved. Detailed failures appear immediately in that live region and remain visible with Retry and explicit conflict choices. Both engines now record one successful-save announcement for that typing sequence. Actual screen-reader speech remains untested.
3. Unconfigured execution uses a visible alert explaining what remains usable. Disabled execution controls do not disable editor/progress/support actions. Incompatible runtime messaging explains update/retry recovery.

## Existing behavior reviewed and regressed

- Editor name, description and keyboard exit instructions; native controls and visible focus.
- Polite execution/grading status, text diagnostics, result list and non-color-only pass/fail descriptions.
- Preview focus return and disposable grading frames prevented from taking lasting editor focus.
- Reversible Reset Code with editor undo, and native confirmation for destructive Clear Progress; reference solution reveal confirmation and clipboard failure message; keyboard hint controls.
- Mobile Code/Preview tabs, navigation drawer, reflow and 44px toolbar/support targets; light/dark themes and reduced-motion preference.
- Five challenges at 320, 375, 768, 1024 and 1440px in both themes; results, hints, solutions, reset/undo and persistence are included in the shared experience suite. The matrix suite covers editor scrolling and mobile switching. Local screenshots are under `chromium/`, `firefox/` and `regression/matrix/`; generated screenshots/reports are excluded from the commit.

The inherited Chromium navigation test inferred keyboard modality from `locator.press` after pointer focus. Firefox did not set `:focus-visible` for that sequence. The ED-023 copy now uses actual Tab/Shift+Tab traversal before checking the focused element and its outline; no navigation styles were changed.

## Limits and release follow-up

axe reports incomplete color-contrast checks for the active line gutter and some sidebar text with blended backgrounds; these still require manual contrast review. The parent scan cannot certify opaque cross-origin preview content. CodeMirror colors, dynamic diagnostics, iframe focus transitions and every learner-created UI are not certified by a zero-violation parent scan. Test NVDA/Firefox, JAWS/Chromium and VoiceOver/Safari on real assistive technology; confirm save/error/grading announcement timing and caret editing. Verify browser zoom/reflow and high contrast/forced colors with those tools. Real iOS/Android keyboards, touch scrolling and Safari remain outstanding. No device or screen-reader results are claimed.
