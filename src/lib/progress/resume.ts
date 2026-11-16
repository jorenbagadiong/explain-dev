// Pure resume derivation from validated local data. Reads nothing by itself except through
// readChallengeRecords; never writes, repairs or executes anything. No grading runtime imports.
import {
  getLessonChallengeStatus,
  type LessonChallengeStatus,
} from "@/lib/lab/lesson-progress-summary"
import { decodeProgress, progressKey, reconcileProgress } from "@/lib/lab/progress-read"
import type { LocalProgressEnvironment } from "@/lib/storage/local-environment"
import { isIsoDate, type LessonActivitySnapshot } from "@/lib/storage/lesson-activity"
import type { CatalogLesson, ProgressCatalog } from "./catalog"

/** Timestamps more than this far ahead of the browser clock are treated as "now" for ordering. */
export const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000

export type ResumeChallengeStatus = Exclude<LessonChallengeStatus, "not-started" | "unavailable">
export type ResumeCandidate =
  | {
      kind: "lesson"
      id: string
      title: string
      href: string
      status: "started" | "completed"
      activityAt: string
      clockSkewed: boolean
    }
  | {
      kind: "challenge"
      id: string
      title: string
      href: string
      status: ResumeChallengeStatus
      activityAt: string
      clockSkewed: boolean
    }
export interface ResumeResult {
  /** Most recent unfinished activity, or null. A completed lesson is never offered as "continue". */
  primary: ResumeCandidate | null
  /** Every eligible activity, most recent first. Status is reported as stored, never upgraded. */
  candidates: readonly ResumeCandidate[]
  /** Static starting point for an empty state; not derived from tracking. */
  fallback: CatalogLesson
}
export interface ChallengeRawRecord {
  challengeId: string
  raw: string | null
  unavailable: boolean
}

/** Read-only: the known challenge keys only, never storage enumeration. */
export function readChallengeRecords(
  environment: Pick<LocalProgressEnvironment, "storage">,
  catalog: Pick<ProgressCatalog, "challenges">,
): ChallengeRawRecord[] {
  return catalog.challenges.map((challenge) => {
    try {
      return {
        challengeId: challenge.id,
        raw: environment.storage().getItem(progressKey(challenge.id)),
        unavailable: false,
      }
    } catch {
      return { challengeId: challenge.id, raw: null, unavailable: true }
    }
  })
}

function latest(...values: (string | null | undefined)[]): string | null {
  let best: string | null = null
  for (const value of values) if (value && (!best || value > best)) best = value
  return best
}

export function deriveResumeCandidates(input: {
  catalog: ProgressCatalog
  lessonActivity: LessonActivitySnapshot
  challengeRecords: readonly ChallengeRawRecord[]
  now: Date
}): ResumeResult {
  const { catalog, lessonActivity, challengeRecords } = input
  const nowMs = input.now.getTime()
  const lessonsById = new Map(catalog.lessons.map((lesson) => [lesson.id, lesson]))
  const rows: { candidate: ResumeCandidate; order: number }[] = []
  const add = (candidate: Omit<ResumeCandidate, "clockSkewed">) => {
    if (!isIsoDate(candidate.activityAt)) return
    const time = Date.parse(candidate.activityAt)
    if (!Number.isFinite(time)) return
    const clockSkewed = time > nowMs + CLOCK_SKEW_TOLERANCE_MS
    rows.push({
      candidate: { ...candidate, clockSkewed } as ResumeCandidate,
      order: clockSkewed ? nowMs : time,
    })
  }

  if (lessonActivity.state === "active") {
    for (const entry of lessonActivity.lessons) {
      const lesson = lessonsById.get(entry.lessonId)
      if (lesson)
        add({
          kind: "lesson",
          id: lesson.id,
          title: lesson.title,
          href: lesson.href,
          status: entry.status,
          activityAt: entry.updatedAt,
        })
    }
  }
  for (const challenge of catalog.challenges) {
    if (!lessonsById.has(challenge.lessonId)) continue
    const stored = challengeRecords.find((entry) => entry.challengeId === challenge.id)
    if (!stored || stored.unavailable) continue
    const status = getLessonChallengeStatus(stored.raw, challenge.definition)
    if (status === "not-started" || status === "unavailable") continue
    const decoded = decodeProgress(stored.raw, challenge.definition)
    if (decoded.kind !== "valid" || "cleared" in decoded.data) continue
    // Current revision rules: an outdated revision's verification never counts as activity evidence.
    const progress = reconcileProgress(decoded.data, challenge.definition)
    const activityAt =
      latest(progress.lastEditedAt, progress.completion?.at, progress.verification?.at) ??
      progress.savedAt
    if (activityAt)
      add({
        kind: "challenge",
        id: challenge.id,
        title: challenge.title,
        href: challenge.href,
        status,
        activityAt,
      })
  }

  // Most recent first; ties: challenges before lessons (a saved draft is directly resumable), then ID.
  rows.sort(
    (a, b) =>
      b.order - a.order ||
      (a.candidate.kind === b.candidate.kind ? 0 : a.candidate.kind === "challenge" ? -1 : 1) ||
      (a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0),
  )
  const candidates = rows.map((row) => row.candidate)
  const primary =
    candidates.find(
      (candidate) => !(candidate.kind === "lesson" && candidate.status === "completed"),
    ) ?? null
  return { primary, candidates, fallback: catalog.startLesson }
}
