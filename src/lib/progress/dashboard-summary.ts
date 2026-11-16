import {
  getLessonChallengeStatus,
  type LessonChallengeStatus,
} from "@/lib/lab/lesson-progress-summary"
import { decodeProgress } from "@/lib/lab/progress-read"
import type { LessonActivitySnapshot } from "@/lib/storage/lesson-activity"
import type { ProgressCatalog } from "./catalog"
import { deriveResumeCandidates, type ChallengeRawRecord } from "./resume"

export const challengeStates = [
  "not-started",
  "in-progress",
  "previously-completed",
  "currently-verified",
] as const

// Presentation derivation only: validation and grading semantics stay with their canonical owners.
export function summarizeDashboard(
  catalog: ProgressCatalog,
  activity: LessonActivitySnapshot | null,
  records: readonly ChallengeRawRecord[] | null,
  now: Date,
) {
  const published = new Set(catalog.lessons.map((lesson) => lesson.id))
  const lessonsReadable =
    activity !== null && ["empty", "cleared", "active"].includes(activity.state)
  const lessons = lessonsReadable
    ? activity.lessons.filter((entry) => published.has(entry.lessonId))
    : []
  const recent = [...lessons]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.lessonId.localeCompare(b.lessonId))
    .slice(0, 6)
  const challenges = catalog.challenges.map((challenge) => {
    const stored = records?.find((entry) => entry.challengeId === challenge.id)
    const decoded =
      stored && !stored.unavailable ? decodeProgress(stored.raw, challenge.definition) : null
    const status: LessonChallengeStatus | "loading" =
      records === null
        ? "loading"
        : !stored || stored.unavailable
          ? "unavailable"
          : getLessonChallengeStatus(stored.raw, challenge.definition)
    const issue =
      records === null
        ? null
        : !stored || stored.unavailable
          ? "unavailable"
          : decoded?.kind === "invalid" || decoded?.kind === "unsupported"
            ? decoded.kind
            : null
    return {
      challenge,
      status,
      issue,
      lastEditedAt:
        decoded?.kind === "valid" && !("cleared" in decoded.data)
          ? decoded.data.lastEditedAt
          : null,
    }
  })
  return {
    lessonsReadable,
    started: lessonsReadable ? lessons.filter((entry) => entry.status === "started").length : null,
    completed: lessonsReadable
      ? lessons.filter((entry) => entry.status === "completed").length
      : null,
    recent,
    challenges,
    unavailableChallenges: challenges.filter((entry) => entry.status === "unavailable").length,
    challengeCounts: Object.fromEntries(
      challengeStates.map((state) => [
        state,
        challenges.filter((entry) => entry.status === state).length,
      ]),
    ) as Record<(typeof challengeStates)[number], number>,
    resume:
      activity && records
        ? deriveResumeCandidates({
            catalog,
            lessonActivity: activity,
            challengeRecords: records,
            now,
          })
        : null,
  }
}
