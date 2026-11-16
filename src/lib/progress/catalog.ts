// Server-side only: converts the curriculum and challenge registries into plain, serializable data for
// client progress modules. It imports grading metadata (via challengeProgressDefinition), so client
// components must receive its result as props and never import this module.
import { getLabChallengeContext, labChallenges } from "@/lib/lab/challenges"
import { challengeProgressDefinition } from "@/lib/lab/progress-definition"
import type { ProgressDefinition } from "@/lib/lab/progress-read"
import { reactTopics } from "@/lib/learning/react-topics"

export interface CatalogLesson {
  id: string
  title: string
  href: string
}
export interface CatalogChallenge {
  id: string
  title: string
  href: string
  lessonId: string
  definition: ProgressDefinition
}
export interface ProgressCatalog {
  lessons: readonly CatalogLesson[]
  challenges: readonly CatalogChallenge[]
  /** The existing "Start with the fundamentals" entry point. */
  startLesson: CatalogLesson
}

const START_LESSON_ID = "react-introduction"

export function buildProgressCatalog(): ProgressCatalog {
  const lessons = reactTopics.flatMap((topic) =>
    topic.status === "available" ? [{ id: topic.id, title: topic.title, href: topic.href }] : [],
  )
  // getLabChallengeContext returns undefined when a challenge's canonical lesson is unpublished.
  const challenges = labChallenges.flatMap((challenge) => {
    const context = getLabChallengeContext(challenge.id)
    // Starter source never crosses into client bundles.
    return context
      ? [
          {
            id: challenge.id,
            title: challenge.title,
            href: context.href,
            lessonId: challenge.lessonId,
            definition: { ...challengeProgressDefinition(challenge), starterCode: "" },
          },
        ]
      : []
  })
  const startLesson = lessons.find((lesson) => lesson.id === START_LESSON_ID) ?? lessons[0]
  if (!startLesson) throw new Error("No published lessons are available.")
  return { lessons, challenges, startLesson }
}

export function publishedLessonIdSet(
  catalog: Pick<ProgressCatalog, "lessons">,
): ReadonlySet<string> {
  return new Set(catalog.lessons.map((lesson) => lesson.id))
}
