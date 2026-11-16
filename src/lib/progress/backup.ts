// ED-026 versioned backup codec. Coordinates the two canonical stores; it is never a source of truth.
// Export reads only known keys through the canonical decoders. Import treats input as hostile: size is
// checked before parsing, parser messages are never surfaced, and accepted records are rebuilt field by field.
// Nothing here writes storage or evaluates learner code. No grading runtime imports.
import {
  decodeProgress,
  isStoredProgress,
  progressKey,
  reconcileProgress,
  type ChallengeProgress,
} from "@/lib/lab/progress-read"
import type { LocalProgressEnvironment } from "@/lib/storage/local-environment"
import {
  copyLessonActivityEntry,
  decodeLessonActivity,
  isIsoDate,
  isLessonActivityList,
  LESSON_ACTIVITY_KEY,
  sortLessonActivity,
  type LessonActivityEntry,
} from "@/lib/storage/lesson-activity"
import type { CatalogChallenge, ProgressCatalog } from "./catalog"

export const BACKUP_FORMAT = "explain-dev-backup"
export const BACKUP_FORMAT_VERSION = 1
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024
/** Generous bound for future challenge counts; entries for unknown IDs are skipped and reported. */
export const MAX_BACKUP_CHALLENGES = 50
const ENVELOPE_KEYS = ["format", "formatVersion", "exportedAt", "challenges", "lessonActivity"]
const CHALLENGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface BackupLessonActivity {
  version: 1
  lessons: LessonActivityEntry[]
}
export interface ExplainDevBackup {
  format: typeof BACKUP_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  exportedAt: string
  challenges: ChallengeProgress[]
  lessonActivity: BackupLessonActivity | null
}

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
}
function exact(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}
const utf8Length = (text: string) => new TextEncoder().encode(text).length

/** A fresh canonical copy with only the known fields. */
export function copyChallengeProgress(value: ChallengeProgress): ChallengeProgress {
  return {
    version: 1,
    challengeId: value.challengeId,
    gradingRevision: value.gradingRevision,
    starterRevision: value.starterRevision,
    draftCode: value.draftCode,
    started: value.started,
    completion: value.completion
      ? { revision: value.completion.revision, at: value.completion.at }
      : null,
    verification: value.verification
      ? { passedCount: value.verification.passedCount, at: value.verification.at }
      : null,
    bestPassedCount: value.bestPassedCount,
    totalTests: value.totalTests,
    revealedHintCount: value.revealedHintCount,
    solutionRevealed: value.solutionRevealed,
    lastEditedAt: value.lastEditedAt,
    savedAt: value.savedAt,
    writeRevision: value.writeRevision,
  }
}

// ---------- Export ----------

export type ChallengeSkipReason =
  "not-saved" | "cleared" | "invalid" | "unsupported" | "unavailable"
export type LessonExportStatus =
  "included" | "none" | "cleared" | "invalid" | "unsupported" | "unavailable"
export interface ExportReport {
  challenges: {
    included: string[]
    skipped: { challengeId: string; reason: ChallengeSkipReason }[]
  }
  lessonActivity: { status: LessonExportStatus; included: number; excludedUnpublished: number }
  /** False when any local record could not be exported (corrupt, future version, unreadable, unpublished). */
  complete: boolean
  hasData: boolean
}
export type ExportResult =
  | { ok: true; backup: ExplainDevBackup; json: string; bytes: number; report: ExportReport }
  | { ok: false; error: "no-data" | "too-large"; report: ExportReport }

const PARTIAL_CHALLENGE = new Set<ChallengeSkipReason>(["invalid", "unsupported", "unavailable"])
const PARTIAL_LESSON = new Set<LessonExportStatus>(["invalid", "unsupported", "unavailable"])

export function createBackup(
  environment: Pick<LocalProgressEnvironment, "storage" | "now">,
  catalog: ProgressCatalog,
): ExportResult {
  const published = new Set(catalog.lessons.map((lesson) => lesson.id))
  const report: ExportReport = {
    challenges: { included: [], skipped: [] },
    lessonActivity: { status: "none", included: 0, excludedUnpublished: 0 },
    complete: true,
    hasData: false,
  }
  const challenges: ChallengeProgress[] = []
  for (const challenge of catalog.challenges) {
    let raw: string | null
    try {
      raw = environment.storage().getItem(progressKey(challenge.id))
    } catch {
      report.challenges.skipped.push({ challengeId: challenge.id, reason: "unavailable" })
      continue
    }
    const decoded = decodeProgress(raw, challenge.definition)
    if (decoded.kind === "empty")
      report.challenges.skipped.push({ challengeId: challenge.id, reason: "not-saved" })
    else if (decoded.kind !== "valid")
      report.challenges.skipped.push({ challengeId: challenge.id, reason: decoded.kind })
    else if ("cleared" in decoded.data)
      report.challenges.skipped.push({ challengeId: challenge.id, reason: "cleared" })
    else {
      challenges.push(copyChallengeProgress(decoded.data))
      report.challenges.included.push(challenge.id)
    }
  }

  let lessonActivity: BackupLessonActivity | null = null
  try {
    const decoded = decodeLessonActivity(environment.storage().getItem(LESSON_ACTIVITY_KEY))
    if (decoded.kind === "invalid" || decoded.kind === "unsupported")
      report.lessonActivity.status = decoded.kind
    else if (decoded.kind === "valid" && "cleared" in decoded.data)
      report.lessonActivity.status = "cleared"
    else if (decoded.kind === "valid" && "lessons" in decoded.data) {
      // Unpublished lesson IDs are never exported; their exclusion makes the backup partial.
      const stored = decoded.data.lessons
      const lessons = sortLessonActivity(stored.filter((entry) => published.has(entry.lessonId)))
      report.lessonActivity.excludedUnpublished = stored.length - lessons.length
      report.lessonActivity.included = lessons.length
      if (lessons.length) {
        lessonActivity = { version: 1, lessons }
        report.lessonActivity.status = "included"
      }
    }
  } catch {
    report.lessonActivity.status = "unavailable"
  }

  report.complete =
    !report.challenges.skipped.some((skip) => PARTIAL_CHALLENGE.has(skip.reason)) &&
    !PARTIAL_LESSON.has(report.lessonActivity.status) &&
    report.lessonActivity.excludedUnpublished === 0
  report.hasData = challenges.length > 0 || lessonActivity !== null
  if (!report.hasData) return { ok: false, error: "no-data", report }
  const backup: ExplainDevBackup = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: environment.now().toISOString(),
    challenges,
    lessonActivity,
  }
  const json = JSON.stringify(backup, null, 2)
  const bytes = utf8Length(json)
  // Never produce a file that import would refuse.
  if (bytes > MAX_BACKUP_BYTES) return { ok: false, error: "too-large", report }
  return { ok: true, backup, json, bytes, report }
}

// ---------- Import ----------

export type BackupImportError =
  | "too-large"
  | "malformed"
  | "not-a-backup"
  | "unsupported-version"
  | "invalid"
  | "duplicate-challenge"
  | "no-restorable-data"
export interface ValidatedChallenge {
  challengeId: string
  /** Canonical record under current revision rules, with verification always removed. */
  progress: ChallengeProgress
  revisionChanged: boolean
  verificationRemoved: boolean
}
export interface ValidatedBackup {
  exportedAt: string
  challenges: readonly ValidatedChallenge[]
  /** Published lessons only; null when the backup has no restorable lesson activity. */
  lessonActivity: readonly LessonActivityEntry[] | null
}
export interface ImportReport {
  unknownChallenges: string[]
  unknownLessons: number
}
export type ImportResult =
  | { ok: true; backup: ValidatedBackup; report: ImportReport }
  | { ok: false; error: BackupImportError }

function validateChallenge(
  entry: Record<string, unknown>,
  challenge: CatalogChallenge,
): ValidatedChallenge | null {
  const definition = challenge.definition
  if (entry.version !== 1 || "cleared" in entry || !isStoredProgress(entry, definition)) return null
  const copied = copyChallengeProgress(entry as unknown as ChallengeProgress)
  const reconciled = reconcileProgress(copied, definition)
  const progress: ChallengeProgress = {
    ...reconciled,
    completion: reconciled.completion ? { ...reconciled.completion } : null,
    verification: null,
  }
  if (!isStoredProgress(progress, definition)) return null
  return {
    challengeId: challenge.id,
    progress,
    revisionChanged: copied.gradingRevision !== definition.gradingRevision,
    verificationRemoved: copied.verification !== null,
  }
}

/** Validates backup text without touching storage. Error results are codes only: no input text is echoed. */
export function parseBackupText(text: string, catalog: ProgressCatalog): ImportResult {
  if (
    typeof text !== "string" ||
    text.length > MAX_BACKUP_BYTES ||
    utf8Length(text) > MAX_BACKUP_BYTES
  )
    return { ok: false, error: "too-large" }
  let value: unknown
  // Parser messages can quote the input (including drafts), so they are discarded.
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, error: "malformed" }
  }
  if (!record(value) || value.format !== BACKUP_FORMAT) return { ok: false, error: "not-a-backup" }
  if (
    typeof value.formatVersion === "number" &&
    Number.isSafeInteger(value.formatVersion) &&
    value.formatVersion > BACKUP_FORMAT_VERSION
  )
    return { ok: false, error: "unsupported-version" }
  if (
    value.formatVersion !== BACKUP_FORMAT_VERSION ||
    !exact(value, ENVELOPE_KEYS) ||
    !isIsoDate(value.exportedAt)
  )
    return { ok: false, error: "invalid" }
  if (!Array.isArray(value.challenges) || value.challenges.length > MAX_BACKUP_CHALLENGES)
    return { ok: false, error: "invalid" }

  const known = new Map(catalog.challenges.map((challenge) => [challenge.id, challenge]))
  const seen = new Set<string>()
  const challenges: ValidatedChallenge[] = []
  const unknownChallenges: string[] = []
  for (const entry of Array.from(value.challenges as unknown[])) {
    if (
      !record(entry) ||
      typeof entry.challengeId !== "string" ||
      entry.challengeId.length > 64 ||
      !CHALLENGE_ID.test(entry.challengeId)
    )
      return { ok: false, error: "invalid" }
    if (seen.has(entry.challengeId)) return { ok: false, error: "duplicate-challenge" }
    seen.add(entry.challengeId)
    const challenge = known.get(entry.challengeId)
    if (!challenge) {
      unknownChallenges.push(entry.challengeId)
      continue
    }
    const validated = validateChallenge(entry, challenge)
    if (!validated) return { ok: false, error: "invalid" }
    challenges.push(validated)
  }

  let lessonActivity: LessonActivityEntry[] | null = null
  let unknownLessons = 0
  if (value.lessonActivity !== null) {
    const activity = value.lessonActivity
    if (
      record(activity) &&
      typeof activity.version === "number" &&
      Number.isSafeInteger(activity.version) &&
      activity.version > 1
    )
      return { ok: false, error: "unsupported-version" }
    if (
      !record(activity) ||
      activity.version !== 1 ||
      !exact(activity, ["version", "lessons"]) ||
      !isLessonActivityList(activity.lessons)
    )
      return { ok: false, error: "invalid" }
    const published = new Set(catalog.lessons.map((lesson) => lesson.id))
    const lessons = (activity.lessons as LessonActivityEntry[]).filter((entry) =>
      published.has(entry.lessonId),
    )
    unknownLessons = (activity.lessons as LessonActivityEntry[]).length - lessons.length
    lessonActivity = lessons.length
      ? sortLessonActivity(lessons.map(copyLessonActivityEntry))
      : null
  }

  if (!challenges.length && !lessonActivity) return { ok: false, error: "no-restorable-data" }
  return {
    ok: true,
    backup: { exportedAt: value.exportedAt, challenges, lessonActivity },
    report: { unknownChallenges, unknownLessons },
  }
}

/** Checks the declared size before reading the file into memory. */
export async function readBackupFile(
  file: Pick<Blob, "size" | "text"> & Partial<Pick<Blob, "arrayBuffer">>,
  catalog: ProgressCatalog,
): Promise<ImportResult> {
  if (!Number.isFinite(file.size) || file.size > MAX_BACKUP_BYTES)
    return { ok: false, error: "too-large" }
  let text: string
  try {
    if (file.arrayBuffer) {
      const bytes = await file.arrayBuffer()
      if (bytes.byteLength > MAX_BACKUP_BYTES) return { ok: false, error: "too-large" }
      // Blob.text() substitutes U+FFFD for malformed bytes, silently changing draft source.
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    } else {
      // Text-only injected sources are already decoded strings; the text parser still applies its byte limit.
      text = await file.text()
    }
  } catch {
    return { ok: false, error: "malformed" }
  }
  return parseBackupText(text, catalog)
}
