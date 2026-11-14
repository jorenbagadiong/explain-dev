# Validated lesson/challenge mappings

All six lessons below are already published. Existing challenge IDs, canonical lesson IDs and routes remain unchanged. Relationships come from five canonical fields and three supplemental ID pairs in `lib/learning/lesson-practice.ts`; the directory and return-link allowlist use that same resolver.

| Stable lesson ID | Existing challenge ID | Basis |
| --- | --- | --- |
| `use-state` | `react-use-state-counter` | Canonical; the article's counter example and previous-state updater explanation |
| `controlled-inputs` | `react-controlled-input` | Canonical; controlled value/onChange and derived greeting |
| `rendering-lists` | `react-list-filtering` | Canonical; derived filtered lists and stable item rendering |
| `conditional-rendering` | `react-conditional-rendering` | Canonical; conditional JSX and DOM presence |
| `use-effect` | `react-effect-cleanup` | Canonical; effect cleanup and interval lifecycle |
| `react-introduction` | `react-conditional-rendering` | Supplemental; introduction JSX example uses `&&` to mount/omit a badge and a ternary to select text |
| `use-state` | `react-controlled-input` | Supplemental; `controlled-input-component` explicitly stores text with value/onChange and derives a greeting |
| `use-state` | `react-list-filtering` | Supplemental; combine controlled text state with the article's guidance to derive output during rendering rather than duplicate state; array-update explanation names `filter` |

Content reviewed: `content/react/introduction-to-react.ts` JSX example/description; `content/react/use-state.ts` counter, controlled-input example, `usage.alternatives`, object-state explanation; `content/react/use-effect.ts` cleanup section and ticking counter; canonical controlled-input, rendering-list and conditional-rendering lesson content referenced by the existing registry. The supplemental filtering exercise reinforces state/derivation; its canonical Rendering Lists lesson remains available for list-specific guidance.

Mapping tests cover valid IDs and publication, eight unique edges, several challenges per lesson, several lessons per challenge, preserved canonical priority, invalid/unmapped/URL-shaped identifiers, invalid canonical references, duplicate pairs and unpublished lessons. An unavailable canonical lesson prevents supplemental links from bypassing the challenge route's existing publication requirements.

Adding a future relationship requires reviewing the published content, using stable IDs in the same resolver, and extending integrity/navigation tests. Do not add title matching, URL-based matching or a separate navigation relationship table.
