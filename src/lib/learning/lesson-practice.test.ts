import { describe, expect, it } from "vitest"
import { getLabChallengeContext, labChallenges } from "@/lib/lab/challenges"
import { reactTopics, type ReactTopic } from "./react-topics"
import {
  additionalLessonPractice,
  getLessonPracticeChallenges,
  getPracticeLessons,
  isLessonPracticeRelationship,
  resolveLessonPracticeRelationships,
} from "./lesson-practice"

describe("published lesson and challenge relationships", () => {
  it("has eight unique relationships, validated against both existing registries", () => {
    const relationships = resolveLessonPracticeRelationships(labChallenges)
    expect(relationships).toHaveLength(8)
    expect(new Set(relationships.map((pair) => `${pair.lessonId}:${pair.challengeId}`)).size).toBe(
      8,
    )
    expect(new Set(relationships.map((pair) => pair.lessonId)).size).toBe(6)
    for (const pair of relationships) {
      expect(reactTopics.find((topic) => topic.id === pair.lessonId)?.status).toBe("available")
      expect(getLabChallengeContext(pair.challengeId)).toBeDefined()
    }
  })

  it("derives every canonical relationship from challenge metadata without duplicating it", () => {
    for (const challenge of labChallenges) {
      expect(getPracticeLessons(challenge.id, labChallenges)[0].id).toBe(challenge.lessonId)
      expect(
        additionalLessonPractice.some(
          (pair) => pair.lessonId === challenge.lessonId && pair.challengeId === challenge.id,
        ),
      ).toBe(false)
    }
    const supplemental = additionalLessonPractice.map(
      (pair) => `${pair.lessonId}:${pair.challengeId}`,
    )
    expect(new Set(supplemental).size).toBe(supplemental.length)
  })

  it("allows several challenges per lesson and several lessons per challenge", () => {
    expect(
      getLessonPracticeChallenges("use-state", labChallenges).map((challenge) => challenge.id),
    ).toEqual(["react-use-state-counter", "react-controlled-input", "react-list-filtering"])
    expect(
      getPracticeLessons("react-conditional-rendering", labChallenges).map((topic) => topic.id),
    ).toEqual(["conditional-rendering", "react-introduction"])
    expect(
      getPracticeLessons("react-controlled-input", labChallenges).map((topic) => topic.id),
    ).toEqual(["controlled-inputs", "use-state"])
    expect(
      getPracticeLessons("react-list-filtering", labChallenges).map((topic) => topic.id),
    ).toEqual(["rendering-lists", "use-state"])
    expect(
      getLessonPracticeChallenges("use-effect", labChallenges).map((challenge) => challenge.id),
    ).toEqual(["react-effect-cleanup"])
  })

  it("returns no relationships for absent, unmapped or URL-shaped identifiers", () => {
    expect(getLessonPracticeChallenges("missing", labChallenges)).toEqual([])
    expect(getLessonPracticeChallenges("use-memo", labChallenges)).toEqual([])
    expect(getLessonPracticeChallenges("/frontend/react/use-state", labChallenges)).toEqual([])
    expect(getPracticeLessons("missing", labChallenges)).toEqual([])
    expect(getPracticeLessons("/practice/react/use-state-counter", labChallenges)).toEqual([])
    expect(isLessonPracticeRelationship("use-state", "react-controlled-input", labChallenges)).toBe(
      true,
    )
    expect(
      isLessonPracticeRelationship("use-effect", "react-use-state-counter", labChallenges),
    ).toBe(false)
    expect(isLessonPracticeRelationship("missing", "react-use-state-counter", labChallenges)).toBe(
      false,
    )
    expect(resolveLessonPracticeRelationships([])).toEqual([])
  })

  it("omits invalid references and deduplicates repeated edges defensively", () => {
    const relationships = resolveLessonPracticeRelationships(labChallenges, reactTopics, [
      { lessonId: "missing", challengeId: "react-use-state-counter" },
      { lessonId: "use-state", challengeId: "missing" },
      { lessonId: "use-state", challengeId: "react-use-state-counter" },
      { lessonId: "use-state", challengeId: "react-controlled-input" },
      { lessonId: "use-state", challengeId: "react-controlled-input" },
    ])
    expect(relationships).toHaveLength(6)
    expect(
      relationships.filter(
        (pair) => pair.lessonId === "use-state" && pair.challengeId === "react-controlled-input",
      ),
    ).toHaveLength(1)
    expect(
      resolveLessonPracticeRelationships(
        labChallenges.map((challenge) => ({ ...challenge, lessonId: "missing" })),
      ),
    ).toEqual([])
  })

  it("never links an unpublished canonical or supplemental lesson", () => {
    const topics: readonly ReactTopic[] = reactTopics.map((topic) => {
      if (topic.id !== "react-introduction" && topic.id !== "use-state") return topic
      // Explicit unavailable metadata: href is absent, as required by the registry type.
      const { href, ...metadata } = topic
      void href
      return { ...metadata, status: "coming-soon" }
    })
    const relationships = resolveLessonPracticeRelationships(labChallenges, topics)
    expect(
      relationships.some(
        (pair) => pair.lessonId === "react-introduction" || pair.lessonId === "use-state",
      ),
    ).toBe(false)
    expect(relationships.some((pair) => pair.challengeId === "react-use-state-counter")).toBe(false)
    expect(relationships).toHaveLength(4)
  })
})
