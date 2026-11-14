# ED-024 architecture

Baseline: `main` at `68dc40d`; 119 published React lessons, five existing challenges, protocol v5. No new lessons, challenges, dependencies, backend, storage schema or keys.

## Relationships and rendering

`lib/learning/lesson-practice.ts` derives canonical relationships from existing `challenge.lessonId` fields and adds three reviewed ID pairs. It resolves both sides against published registry metadata, omits invalid references and deduplicates edges. Titles and URLs are resolved rather than matched or copied. See [lesson-mapping.md](lesson-mapping.md).

`ArticleLayout` stays a Server Component. It composes `LessonPractice` after the Learn content; unmapped articles render nothing. Cards use existing surface/typography/theme tokens and challenge title, description, concept and difficulty. Existing content/table-of-contents anchors are unchanged. Quick Review and Interview retain their existing server-rendered slots and hide Learn practice cards.

Only `LessonChallengeProgress` hydrates in a card. Its props contain the existing progress definition with `starterCode` replaced by an empty string. Full challenge metadata, starter source, solutions, editor, compiler and grader stay outside the lesson client graph. Practice links disable speculative prefetch. Directory lesson links are canonical-first, at most two per challenge.

## One read model, four summaries

The existing ED-021 schema, validator, decoder and reconciliation functions move verbatim to `progress-read.ts`, with no runtime imports. `progress.ts` re-exports the original API and retains grading mutations. Both article and directory indicators use `lesson-progress-summary.ts`; no second storage codec, write coordinator, lock, key or stored status is introduced.

| Indicator | Existing persisted evidence |
| --- | --- |
| Not started | No record, cleared tombstone, or unstarted valid record |
| In progress | Started record without completion or current passing evidence |
| Previously completed | Completion history exists, including an earlier revision; saved draft is not currently fully verified |
| Currently verified | Saved draft has all seven passing observations for the current grading revision |
| Local progress unavailable | Corrupt/future schema, denied storage getter or failed read |

Currently verified describes the **last persisted draft**, not unsaved edits in another tab or a fresh execution on article entry. Existing decoder/reconciliation invalidates outdated verification. Editing and Reset clear current evidence; historical completion remains. Clear Progress removes the intended evidence through the existing tombstone service.

`useSyncExternalStore` provides stable server loading text, then reads local storage. Read-only listeners refresh on relevant storage events, clear events, pageshow, focus and visible-page transitions. Article/directory visits never acquire an editing lease or write progress. Progress labels are not live regions, avoiding announcement bursts and hydration focus changes.

## Controlled navigation

Article links use `?lesson=<stable-id>&mode=learn`. Challenge pages stay static; a small Suspense-wrapped client return link resolves the ID against only that challenge's related published lessons supplied by the server. Unknown, duplicate, unrelated or URL-shaped context and invalid/duplicate modes produce no origin return link; the existing canonical lesson link remains. Arbitrary redirect URL parameters are ignored. Refresh and new tabs retain URL context without relying on history.

`ArticleModes` still initially renders Learn. Only its small URL synchronizer is Suspense-wrapped; it restores validated `learn|review|interview` after hydration and follows retained query navigation. Mode buttons update the mode query without replacing unrelated parameters/hash or remounting the article. Practice cards appear only in Learn, so links generated there originate in Learn; the validated return mechanism also supports Review/Interview contexts.
