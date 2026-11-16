import type { AvailableReactTopic } from "@/lib/lab/challenges"
import type { ChallengeId } from "@/lib/lab/grading"
import type { LabChallenge } from "@/lib/lab/types"
import { reactTopics, type ReactTopic, type ReactTopicId } from "./react-topics"

export interface LessonPracticeRelationship {
  lessonId: ReactTopicId
  challengeId: ChallengeId
}

// Each challenge's existing lessonId remains its canonical relationship. Only
// additional, content-reviewed relationships are defined here.
export const additionalLessonPractice = [
  { lessonId: "react-introduction", challengeId: "react-conditional-rendering" },
  { lessonId: "use-state", challengeId: "react-controlled-input" },
  { lessonId: "use-state", challengeId: "react-list-filtering" },
] as const satisfies readonly LessonPracticeRelationship[]

/** Resolve IDs against published metadata; invalid references never become links. */
export function resolveLessonPracticeRelationships(
  challenges: readonly LabChallenge[],
  topics: readonly ReactTopic[] = reactTopics,
  additions: readonly { lessonId: string; challengeId: string }[] = additionalLessonPractice,
): readonly LessonPracticeRelationship[] {
  const published = topics.filter(
    (topic): topic is AvailableReactTopic => topic.status === "available",
  )
  // A challenge whose canonical lesson cannot resolve cannot render its existing
  // route context either, so supplemental links must not bypass that validation.
  const availableChallenges = challenges.filter((challenge) =>
    published.some((topic) => topic.id === challenge.lessonId),
  )
  const relationships: LessonPracticeRelationship[] = []
  const seen = new Set<string>()
  for (const pair of [
    ...availableChallenges.map((challenge) => ({
      lessonId: challenge.lessonId,
      challengeId: challenge.id,
    })),
    ...additions,
  ]) {
    const lesson = published.find((topic) => topic.id === pair.lessonId)
    const challenge = availableChallenges.find((entry) => entry.id === pair.challengeId)
    if (!lesson || !challenge) continue
    const key = `${lesson.id}:${challenge.id}`
    if (seen.has(key)) continue
    seen.add(key)
    relationships.push({ lessonId: lesson.id, challengeId: challenge.id })
  }
  return relationships
}

export function getLessonPracticeChallenges(
  lessonId: string,
  challenges: readonly LabChallenge[],
): readonly LabChallenge[] {
  const ids = new Set(
    resolveLessonPracticeRelationships(challenges)
      .filter((pair) => pair.lessonId === lessonId)
      .map((pair) => pair.challengeId),
  )
  return challenges.filter((challenge) => ids.has(challenge.id))
}

/** Canonical lesson first, then any content-reviewed additional lessons. */
export function getPracticeLessons(
  challengeId: string,
  challenges: readonly LabChallenge[],
): readonly AvailableReactTopic[] {
  const relationships = resolveLessonPracticeRelationships(challenges).filter(
    (pair) => pair.challengeId === challengeId,
  )
  return relationships.flatMap(({ lessonId }) => {
    const topic = reactTopics.find((entry) => entry.id === lessonId)
    return topic?.status === "available" ? [topic] : []
  })
}

export function isLessonPracticeRelationship(
  lessonId: string,
  challengeId: string,
  challenges: readonly LabChallenge[],
): boolean {
  return resolveLessonPracticeRelationships(challenges).some(
    (pair) => pair.lessonId === lessonId && pair.challengeId === challengeId,
  )
}
