// ED-026 selective restore. localStorage has no multi-key transactions: this engine validates first,
// excludes cooperating writers with Web Locks, verifies snapshots, writes synchronously, reads back,
// and rolls back on failure. It never claims atomicity and never runs learner code.
import {
  getLessonChallengeStatus,
  type LessonChallengeStatus,
} from "@/lib/lab/lesson-progress-summary"
import {
  decodeProgress,
  isStoredProgress,
  progressKey,
  type ChallengeProgress,
  type ProgressDefinition,
} from "@/lib/lab/progress-read"
import {
  isQuotaError,
  withExclusiveLocks,
  type LocalProgressEnvironment,
} from "@/lib/storage/local-environment"
import {
  copyLessonActivityEntry,
  isStoredLessonActivity,
  LESSON_ACTIVITY_KEY,
  MAX_LESSON_ACTIVITY_ENTRIES,
  MAX_LESSON_ACTIVITY_LENGTH,
  recoverLessonActivityRevision,
  snapshotFromRaw,
  sortLessonActivity,
  type LessonActivityEntry,
  type LessonActivityState,
} from "@/lib/storage/lesson-activity"
import { copyChallengeProgress, type ValidatedBackup } from "./backup"
import type { ProgressCatalog } from "./catalog"

export interface RestoreSelection {
  challengeIds: readonly string[]
  lessonActivity: boolean
}
export type CurrentRecordState = "empty" | "saved" | "cleared" | "invalid"
export interface RestorePreviewChallenge {
  challengeId: string
  title: string
  current: { state: CurrentRecordState; status: LessonChallengeStatus; lastEditedAt: string | null }
  incoming: {
    status: LessonChallengeStatus
    lastEditedAt: string | null
    revisionChanged: boolean
    verificationRemoved: boolean
  }
}
export interface RestorePreviewLessons {
  current: { state: Exclude<LessonActivityState, "unsupported" | "unavailable">; count: number }
  incoming: number
  added: number
  replaced: number
  kept: number
}
export interface RestorePreview {
  readonly challenges: readonly RestorePreviewChallenge[]
  readonly lessonActivity: RestorePreviewLessons | null
  /** Records that are currently corrupt and would be replaced: shown so it is never silent. */
  readonly replacesInvalid: readonly string[]
}
export type PreviewError =
  | "invalid-selection"
  | "empty-selection"
  | "duplicate-selection"
  | "not-in-backup"
  | "unavailable"
  | "unsupported-current"
  | "recovery-required"
export type PreviewResult =
  { ok: true; preview: RestorePreview } | { ok: false; error: PreviewError; id?: string }

export type RestoreResult =
  | { status: "restored"; challenges: readonly string[]; lessonActivity: boolean }
  | { status: "canceled" }
  | {
      status: "refused"
      reason: "invalid-preview" | "locks-unavailable" | "locked" | "changed" | "unavailable"
      id?: string
    }
  | {
      status: "failed"
      reason: "quota" | "unavailable" | "readback-mismatch"
      id: string
      rollback: "complete" | "failed"
      recoveryRequired: boolean
      keysNeedingRecovery: readonly string[]
    }

interface PlannedChallenge {
  kind: "challenge"
  id: string
  key: string
  definition: ProgressDefinition
  progress: ChallengeProgress
  snapshot: string | null
}
interface PlannedLessons {
  kind: "lessons"
  id: "lesson-activity"
  key: string
  incoming: readonly LessonActivityEntry[]
  snapshot: string | null
}
type PlannedWrite = PlannedChallenge | PlannedLessons
// Plans are private: a caller cannot forge or edit what will be written, and each preview runs at most once.
const plans = new WeakMap<RestorePreview, PlannedWrite[]>()

function isRestoreSelection(value: unknown): value is RestoreSelection {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    return false
  const keys = Object.keys(value)
  if (
    keys.length !== 2 ||
    !Object.hasOwn(value, "challengeIds") ||
    !Object.hasOwn(value, "lessonActivity")
  )
    return false
  const selection = value as Record<string, unknown>
  return (
    typeof selection.lessonActivity === "boolean" &&
    Array.isArray(selection.challengeIds) &&
    Array.from(selection.challengeIds).every((id) => typeof id === "string")
  )
}

function lastEditedAt(raw: string | null, definition: ProgressDefinition): string | null {
  const decoded = decodeProgress(raw, definition)
  return decoded.kind === "valid" && !("cleared" in decoded.data) ? decoded.data.lastEditedAt : null
}

/** Read-only. Captures current values so execution can refuse if anything changes in between. */
export function previewRestore(
  backup: ValidatedBackup,
  selection: RestoreSelection,
  environment: Pick<LocalProgressEnvironment, "storage">,
  catalog: ProgressCatalog,
): PreviewResult {
  if (!isRestoreSelection(selection)) return { ok: false, error: "invalid-selection" }
  const ids = [...selection.challengeIds]
  if (!ids.length && !selection.lessonActivity) return { ok: false, error: "empty-selection" }
  if (new Set(ids).size !== ids.length) return { ok: false, error: "duplicate-selection" }
  const writes: PlannedWrite[] = []
  const challenges: RestorePreviewChallenge[] = []
  const replacesInvalid: string[] = []
  let storage
  try {
    storage = environment.storage()
  } catch {
    return { ok: false, error: "unavailable" }
  }

  for (const id of [...ids].sort()) {
    const incoming = backup.challenges.find((entry) => entry.challengeId === id)
    const challenge = catalog.challenges.find((entry) => entry.id === id)
    if (!incoming || !challenge) return { ok: false, error: "not-in-backup", id }
    const key = progressKey(id)
    let raw: string | null
    try {
      raw = storage.getItem(key)
    } catch {
      return { ok: false, error: "unavailable" }
    }
    const decoded = decodeProgress(raw, challenge.definition)
    if (decoded.kind === "unsupported") return { ok: false, error: "unsupported-current", id }
    const state: CurrentRecordState =
      decoded.kind === "valid"
        ? "cleared" in decoded.data
          ? "cleared"
          : "saved"
        : decoded.kind === "empty"
          ? "empty"
          : "invalid"
    if (state === "invalid") replacesInvalid.push(id)
    // Capture the reviewed data, not mutable references owned by the importer or catalog caller.
    writes.push({
      kind: "challenge",
      id,
      key,
      definition: { ...challenge.definition },
      progress: copyChallengeProgress(incoming.progress),
      snapshot: raw,
    })
    challenges.push(
      Object.freeze({
        challengeId: id,
        title: challenge.title,
        current: Object.freeze({
          state,
          status: getLessonChallengeStatus(raw, challenge.definition),
          lastEditedAt: lastEditedAt(raw, challenge.definition),
        }),
        incoming: Object.freeze({
          status: getLessonChallengeStatus(JSON.stringify(incoming.progress), challenge.definition),
          lastEditedAt: incoming.progress.lastEditedAt,
          revisionChanged: incoming.revisionChanged,
          verificationRemoved: incoming.verificationRemoved,
        }),
      }),
    )
  }

  let lessonActivity: RestorePreviewLessons | null = null
  if (selection.lessonActivity) {
    if (!backup.lessonActivity) return { ok: false, error: "not-in-backup", id: "lesson-activity" }
    let raw: string | null
    try {
      raw = storage.getItem(LESSON_ACTIVITY_KEY)
    } catch {
      return { ok: false, error: "unavailable" }
    }
    const current = snapshotFromRaw(raw)
    if (current.state === "unsupported")
      return { ok: false, error: "unsupported-current", id: "lesson-activity" }
    if (current.state === "unavailable") return { ok: false, error: "unavailable" }
    if (current.state === "invalid") {
      // Repair may replace malformed activity, but must never recycle an old revision.
      if (recoverLessonActivityRevision(raw) === null)
        return { ok: false, error: "recovery-required", id: "lesson-activity" }
      replacesInvalid.push("lesson-activity")
    }
    const incomingIds = new Set(backup.lessonActivity.map((entry) => entry.lessonId))
    const replaced = current.lessons.filter((entry) => incomingIds.has(entry.lessonId)).length
    lessonActivity = Object.freeze({
      current: Object.freeze({ state: current.state, count: current.lessons.length }),
      incoming: incomingIds.size,
      added: incomingIds.size - replaced,
      replaced,
      kept: current.lessons.length - replaced,
    })
    writes.push({
      kind: "lessons",
      id: "lesson-activity",
      key: LESSON_ACTIVITY_KEY,
      incoming: backup.lessonActivity.map(copyLessonActivityEntry),
      snapshot: raw,
    })
  }

  const preview: RestorePreview = Object.freeze({
    challenges: Object.freeze(challenges),
    lessonActivity,
    replacesInvalid: Object.freeze(replacesInvalid),
  })
  plans.set(preview, writes)
  return { ok: true, preview }
}

function serialize(write: PlannedWrite, now: string): string | null {
  if (write.kind === "challenge") {
    const decoded = decodeProgress(write.snapshot, write.definition)
    const previous = decoded.kind === "valid" ? decoded.data.writeRevision : 0
    // Imported verification was already removed; restore never manufactures it.
    const value: ChallengeProgress = {
      ...write.progress,
      verification: null,
      savedAt: now,
      writeRevision: previous + 1,
    }
    return isStoredProgress(value, write.definition) ? JSON.stringify(value) : null
  }
  // Per-lesson upsert: backup entries replace the same lesson's local entry; other local lessons are kept.
  const current = snapshotFromRaw(write.snapshot)
  const previousRevision =
    current.state === "invalid"
      ? recoverLessonActivityRevision(write.snapshot)
      : current.writeRevision
  if (previousRevision === null) return null
  const incomingIds = new Set(write.incoming.map((entry) => entry.lessonId))
  const lessons = sortLessonActivity([
    ...current.lessons.filter((entry) => !incomingIds.has(entry.lessonId)),
    ...write.incoming,
  ])
  if (lessons.length > MAX_LESSON_ACTIVITY_ENTRIES) return null
  const value = { version: 1 as const, writeRevision: previousRevision + 1, lessons }
  const raw = JSON.stringify(value)
  return isStoredLessonActivity(value) && raw.length <= MAX_LESSON_ACTIVITY_LENGTH ? raw : null
}

/**
 * Executes a preview once, only with explicit confirmation. Refuses without writing if locks are
 * unavailable or held, or if any target changed since the preview. Never reports partial success.
 */
export async function executeRestore(
  preview: RestorePreview,
  options: { confirmed: boolean },
  environment: LocalProgressEnvironment,
): Promise<RestoreResult> {
  const writes = plans.get(preview)
  if (!writes) return { status: "refused", reason: "invalid-preview" }
  if (options?.confirmed !== true) return { status: "canceled" }
  if (!environment.locks) return { status: "refused", reason: "locks-unavailable" }
  plans.delete(preview)
  let outcome
  try {
    outcome = await withExclusiveLocks(
      environment.locks,
      writes.map((write) => write.key),
      () => transaction(writes, environment),
    )
  } catch {
    return { status: "refused", reason: "unavailable" }
  }
  if (!outcome.held)
    return {
      status: "refused",
      reason: "locked",
      id: writes.find((write) => write.key === outcome.lockName)?.id,
    }
  return outcome.value
}

// Synchronous from snapshot check to final readback: no other script on this page runs in between.
function transaction(
  writes: readonly PlannedWrite[],
  environment: LocalProgressEnvironment,
): RestoreResult {
  let storage
  try {
    storage = environment.storage()
  } catch {
    return { status: "refused", reason: "unavailable" }
  }
  for (const write of writes) {
    let current: string | null
    try {
      current = storage.getItem(write.key)
    } catch {
      return { status: "refused", reason: "unavailable" }
    }
    if (current !== write.snapshot) return { status: "refused", reason: "changed", id: write.id }
  }
  const now = environment.now().toISOString()
  const serialized: { write: PlannedWrite; raw: string }[] = []
  for (const write of writes) {
    const raw = serialize(write, now)
    if (raw === null) return { status: "refused", reason: "invalid-preview", id: write.id }
    serialized.push({ write, raw })
  }

  const attempted: PlannedWrite[] = []
  for (const { write, raw } of serialized) {
    attempted.push(write)
    let failure: "quota" | "unavailable" | "readback-mismatch" | null = null
    try {
      storage.setItem(write.key, raw)
    } catch (error) {
      failure = isQuotaError(error) ? "quota" : "unavailable"
    }
    if (!failure) {
      try {
        if (storage.getItem(write.key) !== raw) failure = "readback-mismatch"
      } catch {
        failure = "readback-mismatch"
      }
    }
    if (failure) return rollback(storage, attempted, failure, write.id)
  }
  return {
    status: "restored",
    challenges: writes.filter((write) => write.kind === "challenge").map((write) => write.id),
    lessonActivity: writes.some((write) => write.kind === "lessons"),
  }
}

function rollback(
  storage: ReturnType<LocalProgressEnvironment["storage"]>,
  attempted: readonly PlannedWrite[],
  reason: "quota" | "unavailable" | "readback-mismatch",
  id: string,
): RestoreResult {
  const keysNeedingRecovery: string[] = []
  for (const write of [...attempted].reverse()) {
    try {
      // A failed setItem leaves the previous value in place: only restore keys that actually differ.
      if (storage.getItem(write.key) === write.snapshot) continue
      if (write.snapshot === null) storage.removeItem(write.key)
      else storage.setItem(write.key, write.snapshot)
      if (storage.getItem(write.key) !== write.snapshot) keysNeedingRecovery.push(write.key)
    } catch {
      keysNeedingRecovery.push(write.key)
    }
  }
  const complete = keysNeedingRecovery.length === 0
  return {
    status: "failed",
    reason,
    id,
    rollback: complete ? "complete" : "failed",
    recoveryRequired: !complete,
    keysNeedingRecovery,
  }
}
