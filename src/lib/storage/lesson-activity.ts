// ED-026 explicit lesson activity: the canonical, narrowly scoped owner of
// `explain-dev:v1:lesson-activity`. Only explicit learner actions write it; visiting,
// scrolling, time on page or visibility never do. Dates are browser-clock hints.
import { isArticleMode, type ArticleMode } from "@/lib/learning/article-mode"
import {
  isQuotaError,
  withExclusiveLocks,
  type LocalProgressEnvironment,
} from "./local-environment"

export const LESSON_ACTIVITY_KEY = "explain-dev:v1:lesson-activity"
export const MAX_LESSON_ACTIVITY_ENTRIES = 1_000
export const MAX_LESSON_ACTIVITY_LENGTH = 200_000

export type LessonActivityStatus = "started" | "completed"
export type LessonStatus = "not-started" | LessonActivityStatus
export interface LessonActivityEntry {
  lessonId: string
  status: LessonActivityStatus
  startedAt: string
  completedAt: string | null
  updatedAt: string
  mode: ArticleMode | null
}
export interface LessonActivityRecord {
  version: 1
  writeRevision: number
  lessons: LessonActivityEntry[]
}
export interface ClearedLessonActivity {
  version: 1
  cleared: true
  writeRevision: number
}
export type StoredLessonActivity = LessonActivityRecord | ClearedLessonActivity
export type DecodedLessonActivity =
  | { kind: "empty" }
  | { kind: "valid"; data: StoredLessonActivity }
  | { kind: "invalid" | "unsupported" }

const ENTRY_KEYS = ["lessonId", "status", "startedAt", "completedAt", "updatedAt", "mode"]
const LESSON_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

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
function revision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1
}
export function isIsoDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  )
}
export function isLessonId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && LESSON_ID.test(value)
}

export function isLessonActivityEntry(value: unknown): value is LessonActivityEntry {
  if (
    !record(value) ||
    !exact(value, ENTRY_KEYS) ||
    !isLessonId(value.lessonId) ||
    !isIsoDate(value.startedAt) ||
    !isIsoDate(value.updatedAt)
  )
    return false
  if (!(value.mode === null || isArticleMode(value.mode))) return false
  if (value.status === "started") return value.completedAt === null
  return value.status === "completed" && isIsoDate(value.completedAt)
}

/** Structural validation. Lesson IDs are checked for shape here; publication is checked where activity is used. */
export function isLessonActivityList(value: unknown): value is LessonActivityEntry[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_LESSON_ACTIVITY_ENTRIES ||
    !Array.from(value).every(isLessonActivityEntry)
  )
    return false
  return new Set(value.map((entry: LessonActivityEntry) => entry.lessonId)).size === value.length
}

export function isStoredLessonActivity(value: unknown): value is StoredLessonActivity {
  if (!record(value) || value.version !== 1 || !revision(value.writeRevision)) return false
  if (value.cleared === true) return exact(value, ["version", "cleared", "writeRevision"])
  return (
    exact(value, ["version", "writeRevision", "lessons"]) && isLessonActivityList(value.lessons)
  )
}

export function decodeLessonActivity(raw: string | null): DecodedLessonActivity {
  if (raw === null) return { kind: "empty" }
  if (raw.length > MAX_LESSON_ACTIVITY_LENGTH) return { kind: "invalid" }
  try {
    const value: unknown = JSON.parse(raw)
    if (record(value) && typeof value.version === "number" && value.version > 1)
      return { kind: "unsupported" }
    return isStoredLessonActivity(value) ? { kind: "valid", data: value } : { kind: "invalid" }
  } catch {
    return { kind: "invalid" }
  }
}

/**
 * Preserve a damaged v1 record's revision only for an explicitly confirmed
 * repair. Unknown history must never be reset to revision 1: a stale tab could
 * otherwise mistake the repaired head for the record it previously read.
 */
export function recoverLessonActivityRevision(raw: string | null): number | null {
  if (raw === null || raw.length > MAX_LESSON_ACTIVITY_LENGTH) return null
  try {
    const value: unknown = JSON.parse(raw)
    return record(value) &&
      Object.hasOwn(value, "version") &&
      value.version === 1 &&
      Object.hasOwn(value, "writeRevision") &&
      revision(value.writeRevision)
      ? value.writeRevision
      : null
  } catch {
    return null
  }
}

/** Fresh canonical copy: only known fields, never the caller's objects. */
export function copyLessonActivityEntry(entry: LessonActivityEntry): LessonActivityEntry {
  return {
    lessonId: entry.lessonId,
    status: entry.status,
    startedAt: entry.startedAt,
    completedAt: entry.completedAt,
    updatedAt: entry.updatedAt,
    mode: entry.mode,
  }
}
export function sortLessonActivity(lessons: readonly LessonActivityEntry[]): LessonActivityEntry[] {
  return lessons
    .map(copyLessonActivityEntry)
    .sort((a, b) => (a.lessonId < b.lessonId ? -1 : a.lessonId > b.lessonId ? 1 : 0))
}

// ---------- Pure operations ----------

export type LessonAction =
  | { type: "start"; lessonId: string; mode?: ArticleMode | null }
  | { type: "complete"; lessonId: string; mode?: ArticleMode | null }
  | { type: "uncomplete"; lessonId: string; mode?: ArticleMode | null }

/**
 * Applies one explicit learner action. Returns the same array when nothing changes.
 * start: not started → started; started → refreshes its activity time; completed → unchanged (never regresses).
 * complete: not started/started → completed; completed → unchanged.
 * uncomplete: completed → started; otherwise unchanged.
 */
export function applyLessonAction(
  lessons: readonly LessonActivityEntry[],
  action: LessonAction,
  now: string,
): readonly LessonActivityEntry[] {
  const mode = action.mode && isArticleMode(action.mode) ? action.mode : null
  const current = lessons.find((entry) => entry.lessonId === action.lessonId)
  let next: LessonActivityEntry | null = null
  if (action.type === "start" && current?.status !== "completed") {
    next = {
      lessonId: action.lessonId,
      status: "started",
      startedAt: current?.startedAt ?? now,
      completedAt: null,
      updatedAt: now,
      mode,
    }
  } else if (action.type === "complete" && current?.status !== "completed") {
    next = {
      lessonId: action.lessonId,
      status: "completed",
      startedAt: current?.startedAt ?? now,
      completedAt: now,
      updatedAt: now,
      mode,
    }
  } else if (action.type === "uncomplete" && current?.status === "completed") {
    next = {
      lessonId: action.lessonId,
      status: "started",
      startedAt: current.startedAt,
      completedAt: null,
      updatedAt: now,
      mode,
    }
  }
  if (!next) return lessons
  return sortLessonActivity([
    ...lessons.filter((entry) => entry.lessonId !== action.lessonId),
    next,
  ])
}

/** Unknown or unpublished lessons always read as not started. */
export function deriveLessonStatus(
  lessons: readonly LessonActivityEntry[],
  lessonId: string,
  publishedLessonIds: ReadonlySet<string>,
): LessonStatus {
  if (!publishedLessonIds.has(lessonId)) return "not-started"
  return lessons.find((entry) => entry.lessonId === lessonId)?.status ?? "not-started"
}

/** Most recent explicit activity on a published lesson; ties break by lesson ID. Not a completion claim. */
export function lastLessonActivity(
  lessons: readonly LessonActivityEntry[],
  publishedLessonIds: ReadonlySet<string>,
): LessonActivityEntry | null {
  let best: LessonActivityEntry | null = null
  for (const entry of lessons) {
    if (!publishedLessonIds.has(entry.lessonId)) continue
    if (
      !best ||
      entry.updatedAt > best.updatedAt ||
      (entry.updatedAt === best.updatedAt && entry.lessonId < best.lessonId)
    )
      best = entry
  }
  return best
}

// ---------- Storage service ----------

export type LessonActivityState =
  "empty" | "active" | "cleared" | "invalid" | "unsupported" | "unavailable"
export interface LessonActivitySnapshot {
  state: LessonActivityState
  writeRevision: number
  lessons: readonly LessonActivityEntry[]
}
export type LessonActivityError =
  | "locks-unavailable"
  | "locked"
  | "unavailable"
  | "quota"
  | "too-large"
  | "invalid"
  | "unsupported"
  | "conflict"
  | "unpublished"
  | "readback-mismatch"
  | "recovery-required"
export type LessonActivityResult =
  | { ok: true; changed: boolean; snapshot: LessonActivitySnapshot }
  | { ok: false; error: LessonActivityError }

export function snapshotFromRaw(raw: string | null): LessonActivitySnapshot {
  const decoded = decodeLessonActivity(raw)
  if (decoded.kind === "empty") return { state: "empty", writeRevision: 0, lessons: [] }
  if (decoded.kind !== "valid") return { state: decoded.kind, writeRevision: 0, lessons: [] }
  if ("cleared" in decoded.data)
    return { state: "cleared", writeRevision: decoded.data.writeRevision, lessons: [] }
  return {
    state: "active",
    writeRevision: decoded.data.writeRevision,
    lessons: sortLessonActivity(decoded.data.lessons),
  }
}

/** Read-only; never writes, repairs or deletes. */
export function readLessonActivity(
  environment: Pick<LocalProgressEnvironment, "storage">,
): LessonActivitySnapshot {
  try {
    return snapshotFromRaw(environment.storage().getItem(LESSON_ACTIVITY_KEY))
  } catch {
    return { state: "unavailable", writeRevision: 0, lessons: [] }
  }
}

async function locked(
  environment: LocalProgressEnvironment,
  task: () => LessonActivityResult,
): Promise<LessonActivityResult> {
  if (!environment.locks) return { ok: false, error: "locks-unavailable" }
  try {
    const outcome = await withExclusiveLocks(environment.locks, [LESSON_ACTIVITY_KEY], task)
    return outcome.held ? outcome.value : { ok: false, error: "locked" }
  } catch {
    return { ok: false, error: "unavailable" }
  }
}

function write(
  environment: LocalProgressEnvironment,
  previousRaw: string | null,
  value: StoredLessonActivity,
): LessonActivityResult {
  if (!isStoredLessonActivity(value)) return { ok: false, error: "invalid" }
  const raw = JSON.stringify(value)
  if (raw.length > MAX_LESSON_ACTIVITY_LENGTH) return { ok: false, error: "too-large" }
  const storage = environment.storage()
  try {
    storage.setItem(LESSON_ACTIVITY_KEY, raw)
  } catch (error) {
    return { ok: false, error: isQuotaError(error) ? "quota" : "unavailable" }
  }
  let readBack: string | null
  try {
    readBack = storage.getItem(LESSON_ACTIVITY_KEY)
  } catch {
    readBack = null
  }
  if (readBack !== raw) {
    let recovered = false
    try {
      if (previousRaw === null) storage.removeItem(LESSON_ACTIVITY_KEY)
      else storage.setItem(LESSON_ACTIVITY_KEY, previousRaw)
      recovered = storage.getItem(LESSON_ACTIVITY_KEY) === previousRaw
    } catch {
      /* Storage may remain changed; never claim recovery without verified readback. */
    }
    return { ok: false, error: recovered ? "readback-mismatch" : "recovery-required" }
  }
  return { ok: true, changed: true, snapshot: snapshotFromRaw(raw) }
}

/**
 * Applies one explicit action under the activity lock. `expectedRevision` is the revision of the
 * snapshot the learner acted on; any other stored revision is a visible conflict, never last-writer-wins.
 */
export function updateLessonActivity(
  environment: LocalProgressEnvironment,
  action: LessonAction,
  options: { publishedLessonIds: ReadonlySet<string>; expectedRevision: number },
): Promise<LessonActivityResult> {
  if (!options.publishedLessonIds.has(action.lessonId))
    return Promise.resolve({ ok: false, error: "unpublished" })
  return locked(environment, () => {
    let raw: string | null
    try {
      raw = environment.storage().getItem(LESSON_ACTIVITY_KEY)
    } catch {
      return { ok: false, error: "unavailable" }
    }
    const current = snapshotFromRaw(raw)
    if (current.state === "invalid" || current.state === "unsupported")
      return { ok: false, error: current.state }
    if (current.writeRevision !== options.expectedRevision) return { ok: false, error: "conflict" }
    const lessons = applyLessonAction(current.lessons, action, environment.now().toISOString())
    if (lessons === current.lessons) return { ok: true, changed: false, snapshot: current }
    if (lessons.length > MAX_LESSON_ACTIVITY_ENTRIES) return { ok: false, error: "too-large" }
    return write(environment, raw, {
      version: 1,
      writeRevision: current.writeRevision + 1,
      lessons: sortLessonActivity(lessons),
    })
  })
}

/**
 * Clears all lesson activity with a data-free tombstone, so write revisions keep increasing and a
 * stale tab's expected revision can never match again. Future-version data is never overwritten;
 * a corrupt record is replaced only when the caller explicitly passes `discardInvalid`.
 */
export function clearLessonActivity(
  environment: LocalProgressEnvironment,
  options: { expectedRevision: number; discardInvalid?: boolean },
): Promise<LessonActivityResult> {
  return locked(environment, () => {
    let raw: string | null
    try {
      raw = environment.storage().getItem(LESSON_ACTIVITY_KEY)
    } catch {
      return { ok: false, error: "unavailable" }
    }
    const current = snapshotFromRaw(raw)
    if (current.state === "unsupported") return { ok: false, error: "unsupported" }
    if (current.state === "invalid" && !options.discardInvalid)
      return { ok: false, error: "invalid" }
    if (current.state !== "invalid" && current.writeRevision !== options.expectedRevision)
      return { ok: false, error: "conflict" }
    if (current.state === "empty" || current.state === "cleared")
      return { ok: true, changed: false, snapshot: current }
    const previousRevision =
      current.state === "invalid" ? recoverLessonActivityRevision(raw) : current.writeRevision
    if (previousRevision === null) return { ok: false, error: "recovery-required" }
    return write(environment, raw, {
      version: 1,
      cleared: true,
      writeRevision: previousRevision + 1,
    })
  })
}

/** Read-only listener for the activity key; mirrors the ED-024 summary listeners. */
export function subscribeLessonActivity(changed: () => void): () => void {
  const storage = (event: StorageEvent) => {
    if (event.key !== LESSON_ACTIVITY_KEY && event.key !== null) return
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return
    } catch {
      /* refresh the unavailable state */
    }
    changed()
  }
  window.addEventListener("storage", storage)
  window.addEventListener("pageshow", changed)
  return () => {
    window.removeEventListener("storage", storage)
    window.removeEventListener("pageshow", changed)
  }
}
