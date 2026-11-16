import { describe, expect, it } from "vitest"
import { getLessonChallengeStatus } from "@/lib/lab/lesson-progress-summary"
import { challengeProgressDefinition } from "@/lib/lab/progress-definition"
import {
  decodeProgress,
  initialProgress,
  isStoredProgress,
  progressKey,
  type ChallengeProgress,
} from "@/lib/lab/progress-read"
import { labChallenges } from "@/lib/lab/challenges"
import { ChallengeProgressSession } from "@/lib/storage/challenge-progress"
import { PREFERENCES_STORAGE_KEY } from "@/lib/storage/preferences"
import {
  LESSON_ACTIVITY_KEY,
  updateLessonActivity,
  type LessonActivityEntry,
} from "@/lib/storage/lesson-activity"
import { BACKUP_FORMAT, parseBackupText, type ValidatedBackup } from "./backup"
import { buildProgressCatalog } from "./catalog"
import {
  executeRestore,
  previewRestore,
  type RestorePreview,
  type RestoreSelection,
} from "./restore"
import { FakeLocks, memoryEnvironment, MemoryStorage, quotaError } from "./test-support"

const catalog = buildProgressCatalog()
const at = "2026-11-14T08:00:00.000Z"
const NOW = "2026-11-15T09:00:00.000Z"
const SECRET = "SECRET_RESTORE_DRAFT_ed026"
const counter = catalog.challenges.find((challenge) => challenge.id === "react-use-state-counter")!
const input = catalog.challenges.find((challenge) => challenge.id === "react-controlled-input")!
const counterKey = progressKey(counter.id),
  inputKey = progressKey(input.id)

function record(
  challenge = counter,
  overrides: Partial<ChallengeProgress> = {},
): ChallengeProgress {
  const total = challenge.definition.totalTests
  return {
    ...initialProgress(challenge.definition),
    draftCode: `globalThis.__ed026Restored = true; // ${SECRET}`,
    started: true,
    completion: { revision: challenge.definition.gradingRevision, at },
    verification: { passedCount: total, at },
    bestPassedCount: total,
    revealedHintCount: 2,
    solutionRevealed: true,
    lastEditedAt: at,
    savedAt: at,
    writeRevision: 7,
    ...overrides,
  }
}
const lesson = (
  lessonId: string,
  status: "started" | "completed" = "completed",
): LessonActivityEntry => ({
  lessonId,
  status,
  startedAt: at,
  completedAt: status === "completed" ? at : null,
  updatedAt: at,
  mode: null,
})
function backup(): ValidatedBackup {
  const parsed = parseBackupText(
    JSON.stringify({
      format: BACKUP_FORMAT,
      formatVersion: 1,
      exportedAt: at,
      challenges: [record(counter), record(input)],
      lessonActivity: { version: 1, lessons: [lesson("use-state"), lesson("use-effect")] },
    }),
    catalog,
  )
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.backup
}
function setup(options: { locks?: FakeLocks | null } = {}) {
  const env = memoryEnvironment({ now: NOW, locks: options.locks })
  env.storage.values.set("theme", "light")
  env.storage.values.set(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: 1, bookmarkedTopicIds: [], readTopicIds: [] }),
  )
  return env
}
function preview(
  env: ReturnType<typeof setup>,
  selection: { challengeIds: string[]; lessonActivity: boolean },
): RestorePreview {
  const result = previewRestore(backup(), selection, env.environment, catalog)
  if (!result.ok) throw new Error(result.error)
  return result.preview
}
const stored = (storage: MemoryStorage, key: string) => JSON.parse(storage.values.get(key)!)

describe("ED-026 restore preview", () => {
  it.each([
    null,
    undefined,
    [],
    {},
    { challengeIds: [], lessonActivity: "false" },
    { challengeIds: [], lessonActivity: 1 },
    { challengeIds: counter.id, lessonActivity: false },
    { challengeIds: [null], lessonActivity: false },
    { challengeIds: Array(1), lessonActivity: false },
    { challengeIds: [], lessonActivity: true, extra: "ignored?" },
    Object.assign(Object.create({ inherited: true }), { challengeIds: [], lessonActivity: true }),
  ])("rejects malformed runtime selection %j before reading storage", (selection) => {
    const env = setup()
    const storage = {
      storage: () => {
        throw new Error("Invalid selection must not access storage")
      },
    }
    expect(
      previewRestore(backup(), selection as unknown as RestoreSelection, storage, catalog),
    ).toEqual({ ok: false, error: "invalid-selection" })
    expect(env.storage.writes).toEqual([])
  })

  it.each([
    [{ challengeIds: [], lessonActivity: false }, "empty-selection"],
    [{ challengeIds: [counter.id, counter.id], lessonActivity: false }, "duplicate-selection"],
    [{ challengeIds: ["react-list-filtering"], lessonActivity: false }, "not-in-backup"],
    [{ challengeIds: ["react-unknown"], lessonActivity: false }, "not-in-backup"],
  ])("rejects selection %j", (selection, error) => {
    const env = setup()
    expect(previewRestore(backup(), selection, env.environment, catalog)).toMatchObject({
      ok: false,
      error,
    })
    expect(env.storage.writes).toEqual([])
  })

  it("compares current and incoming state without writing", () => {
    const env = setup()
    env.storage.values.set(
      counterKey,
      JSON.stringify(
        record(counter, {
          draftCode: "local",
          lastEditedAt: "2026-11-15T07:00:00.000Z",
          savedAt: "2026-11-15T07:00:00.000Z",
          writeRevision: 12,
        }),
      ),
    )
    env.storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({
        version: 1,
        writeRevision: 4,
        lessons: [lesson("use-state", "started"), lesson("jsx-syntax", "started")].filter((entry) =>
          catalog.lessons.some((l) => l.id === entry.lessonId),
        ),
      }),
    )
    const p = preview(env, { challengeIds: [input.id, counter.id], lessonActivity: true })
    expect(p.challenges.map((entry) => entry.challengeId)).toEqual([counter.id, input.id].sort())
    const counterRow = p.challenges.find((entry) => entry.challengeId === counter.id)!
    expect(counterRow.current).toEqual({
      state: "saved",
      status: "currently-verified",
      lastEditedAt: "2026-11-15T07:00:00.000Z",
    })
    expect(counterRow.incoming).toEqual({
      status: "previously-completed",
      lastEditedAt: at,
      revisionChanged: false,
      verificationRemoved: true,
    })
    expect(p.challenges.find((entry) => entry.challengeId === input.id)!.current).toEqual({
      state: "empty",
      status: "not-started",
      lastEditedAt: null,
    })
    expect(p.lessonActivity).toMatchObject({ incoming: 2, replaced: 1, added: 1 })
    expect(env.storage.writes).toEqual([])
    expect(JSON.stringify(p)).not.toContain(SECRET)
  })

  it("refuses to replace future-version data and flags corrupt data explicitly", () => {
    const env = setup()
    env.storage.values.set(counterKey, JSON.stringify({ version: 2 }))
    expect(
      previewRestore(
        backup(),
        { challengeIds: [counter.id], lessonActivity: false },
        env.environment,
        catalog,
      ),
    ).toEqual({ ok: false, error: "unsupported-current", id: counter.id })
    env.storage.values.set(LESSON_ACTIVITY_KEY, JSON.stringify({ version: 9 }))
    expect(
      previewRestore(
        backup(),
        { challengeIds: [], lessonActivity: true },
        env.environment,
        catalog,
      ),
    ).toEqual({ ok: false, error: "unsupported-current", id: "lesson-activity" })
    env.storage.values.set(counterKey, "{corrupt")
    env.storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, writeRevision: 4, lessons: "corrupt" }),
    )
    expect(
      preview(env, { challengeIds: [counter.id], lessonActivity: true }).replacesInvalid,
    ).toEqual([counter.id, "lesson-activity"])
  })

  it.each([
    "{corrupt",
    JSON.stringify({ version: 1, lessons: [] }),
    JSON.stringify({ version: 1, writeRevision: 0, lessons: [] }),
    JSON.stringify({ version: "1", writeRevision: 1, lessons: [] }),
  ])("refuses corrupt lesson restore when the prior revision cannot be recovered: %s", (raw) => {
    const env = setup()
    env.storage.values.set(LESSON_ACTIVITY_KEY, raw)
    expect(
      previewRestore(
        backup(),
        { challengeIds: [counter.id], lessonActivity: true },
        env.environment,
        catalog,
      ),
    ).toEqual({ ok: false, error: "recovery-required", id: "lesson-activity" })
    expect(env.storage.values.get(LESSON_ACTIVITY_KEY)).toBe(raw)
    expect(env.storage.writes).toEqual([])
  })

  it("reports unavailable storage", () => {
    const env = setup()
    env.storage.blocked = true
    expect(
      previewRestore(
        backup(),
        { challengeIds: [counter.id], lessonActivity: false },
        env.environment,
        catalog,
      ),
    ).toEqual({ ok: false, error: "unavailable" })
  })

  it("keeps displayed confirmation metadata deeply frozen", () => {
    const env = setup()
    const p = preview(env, { challengeIds: [counter.id], lessonActivity: true })
    expect(Object.isFrozen(p)).toBe(true)
    expect(Object.isFrozen(p.challenges[0])).toBe(true)
    expect(Object.isFrozen(p.challenges[0].current)).toBe(true)
    expect(Object.isFrozen(p.challenges[0].incoming)).toBe(true)
    expect(Object.isFrozen(p.lessonActivity)).toBe(true)
    expect(Object.isFrozen(p.lessonActivity!.current)).toBe(true)
    expect(() => {
      p.challenges[0].incoming.status = "currently-verified"
    }).toThrow(TypeError)
    expect(() => {
      p.lessonActivity!.incoming = 99
    }).toThrow(TypeError)
  })
})

describe("ED-026 selective restore execution", () => {
  it("writes the reviewed snapshot even if import, catalog or selection objects change afterwards", async () => {
    const env = setup()
    const incoming = backup()
    const localCatalog = {
      ...catalog,
      challenges: catalog.challenges.map((entry) => ({
        ...entry,
        definition: { ...entry.definition },
      })),
    }
    const selected = { challengeIds: [counter.id], lessonActivity: true }
    const result = previewRestore(incoming, selected, env.environment, localCatalog)
    if (!result.ok) throw new Error(result.error)
    const originalCode = incoming.challenges.find((entry) => entry.challengeId === counter.id)!
      .progress.draftCode
    const imported = incoming.challenges.find((entry) => entry.challengeId === counter.id)!.progress
    imported.draftCode = "CHANGED_AFTER_CONFIRMATION_PREVIEW"
    imported.completion!.at = "2026-11-15T01:00:00.000Z"
    incoming.lessonActivity![0].lessonId = "use-ref"
    ;(incoming.lessonActivity as LessonActivityEntry[]).push(lesson("use-reducer"))
    localCatalog.challenges.find((entry) => entry.id === counter.id)!.definition.totalTests = 1
    selected.challengeIds.push(input.id)
    selected.lessonActivity = false
    expect(await executeRestore(result.preview, { confirmed: true }, env.environment)).toEqual({
      status: "restored",
      challenges: [counter.id],
      lessonActivity: true,
    })
    const restored = stored(env.storage, counterKey)
    expect(restored.draftCode).toBe(originalCode)
    expect(restored.completion.at).toBe(at)
    expect(restored.totalTests).toBe(7)
    expect(restored.verification).toBeNull()
    expect(
      stored(env.storage, LESSON_ACTIVITY_KEY).lessons.map(
        (entry: LessonActivityEntry) => entry.lessonId,
      ),
    ).toEqual(["use-effect", "use-state"])
    expect(env.storage.values.has(inputKey)).toBe(false)
  })

  it("accepts the last safe local revision and then refuses overflow before any write", async () => {
    const env = setup()
    env.storage.values.set(
      counterKey,
      JSON.stringify(record(counter, { writeRevision: Number.MAX_SAFE_INTEGER - 1 })),
    )
    expect(
      await executeRestore(
        preview(env, { challengeIds: [counter.id], lessonActivity: false }),
        { confirmed: true },
        env.environment,
      ),
    ).toMatchObject({ status: "restored" })
    expect(stored(env.storage, counterKey).writeRevision).toBe(Number.MAX_SAFE_INTEGER)
    const raw = env.storage.values.get(counterKey),
      writes = env.storage.writes.length
    expect(
      await executeRestore(
        preview(env, { challengeIds: [counter.id], lessonActivity: false }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "refused", reason: "invalid-preview", id: counter.id })
    expect(env.storage.values.get(counterKey)).toBe(raw)
    expect(env.storage.writes).toHaveLength(writes)
  })

  it("refuses exhausted challenge tombstone and lesson revisions without resurrecting or partially writing", async () => {
    const env = setup()
    const tombstone = JSON.stringify({
      version: 1,
      challengeId: counter.id,
      cleared: true,
      writeRevision: Number.MAX_SAFE_INTEGER,
    })
    env.storage.values.set(counterKey, tombstone)
    expect(
      await executeRestore(
        preview(env, { challengeIds: [input.id, counter.id], lessonActivity: false }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "refused", reason: "invalid-preview", id: counter.id })
    expect(env.storage.values.get(counterKey)).toBe(tombstone)
    expect(env.storage.writes).toEqual([])
    const activity = JSON.stringify({
      version: 1,
      cleared: true,
      writeRevision: Number.MAX_SAFE_INTEGER,
    })
    env.storage.values.set(LESSON_ACTIVITY_KEY, activity)
    expect(
      await executeRestore(
        preview(env, { challengeIds: [input.id], lessonActivity: true }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "refused", reason: "invalid-preview", id: "lesson-activity" })
    expect(env.storage.values.get(LESSON_ACTIVITY_KEY)).toBe(activity)
    expect(env.storage.writes).toEqual([])
  })

  it("does not trust an imported revision counter as the next local write revision", async () => {
    const env = setup()
    const parsed = parseBackupText(
      JSON.stringify({
        format: BACKUP_FORMAT,
        formatVersion: 1,
        exportedAt: at,
        challenges: [record(counter, { writeRevision: Number.MAX_SAFE_INTEGER })],
        lessonActivity: null,
      }),
      catalog,
    )
    if (!parsed.ok) throw new Error(parsed.error)
    const p = previewRestore(
      parsed.backup,
      { challengeIds: [counter.id], lessonActivity: false },
      env.environment,
      catalog,
    )
    if (!p.ok) throw new Error(p.error)
    expect(await executeRestore(p.preview, { confirmed: true }, env.environment)).toMatchObject({
      status: "restored",
    })
    expect(stored(env.storage, counterKey)).toMatchObject({ writeRevision: 1, verification: null })
  })

  it("restores one challenge with invalidated verification and a safe new revision, preserving everything else", async () => {
    const env = setup()
    env.storage.values.set(
      counterKey,
      JSON.stringify({ version: 1, challengeId: counter.id, cleared: true, writeRevision: 20 }),
    )
    env.storage.values.set(
      inputKey,
      JSON.stringify(record(input, { draftCode: "keep me", writeRevision: 2 })),
    )
    const before = new Map(env.storage.values)
    const result = await executeRestore(
      preview(env, { challengeIds: [counter.id], lessonActivity: false }),
      { confirmed: true },
      env.environment,
    )
    expect(result).toEqual({ status: "restored", challenges: [counter.id], lessonActivity: false })
    const restored = stored(env.storage, counterKey)
    expect(restored).toMatchObject({
      verification: null,
      writeRevision: 21,
      savedAt: NOW,
      completion: { revision: counter.definition.gradingRevision, at },
      revealedHintCount: 2,
      solutionRevealed: true,
      lastEditedAt: at,
    })
    expect(restored.draftCode).toContain(SECRET)
    expect(isStoredProgress(restored, counter.definition)).toBe(true)
    expect(getLessonChallengeStatus(env.storage.values.get(counterKey)!, counter.definition)).toBe(
      "previously-completed",
    )
    for (const key of [inputKey, "theme", PREFERENCES_STORAGE_KEY])
      expect(env.storage.values.get(key)).toBe(before.get(key))
    expect(env.storage.values.has(LESSON_ACTIVITY_KEY)).toBe(false)
    expect(env.storage.writes).toEqual([counterKey])
    expect(env.locks!.held.size).toBe(0)
    expect((globalThis as Record<string, unknown>).__ed026Restored).toBeUndefined()
  })

  it("restores several challenges and lesson activity with deterministic lock order", async () => {
    const env = setup()
    env.storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({
        version: 1,
        writeRevision: 6,
        lessons: [lesson("use-state", "started"), lesson("use-reducer", "started")],
      }),
    )
    const result = await executeRestore(
      preview(env, { challengeIds: [input.id, counter.id], lessonActivity: true }),
      { confirmed: true },
      env.environment,
    )
    expect(result).toEqual({
      status: "restored",
      challenges: [counter.id, input.id].sort(),
      lessonActivity: true,
    })
    expect(env.locks!.requested).toEqual([LESSON_ACTIVITY_KEY, counterKey, inputKey].sort())
    const lessons = stored(env.storage, LESSON_ACTIVITY_KEY)
    expect(lessons.writeRevision).toBe(7)
    // Per-lesson upsert: backup entries replace the same lesson; other local lessons are kept.
    expect(
      lessons.lessons.map((entry: LessonActivityEntry) => [entry.lessonId, entry.status]),
    ).toEqual([
      ["use-effect", "completed"],
      ["use-reducer", "started"],
      ["use-state", "completed"],
    ])
  })

  it("restores lesson activity only", async () => {
    const env = setup()
    env.storage.values.set(
      counterKey,
      JSON.stringify(record(counter, { draftCode: "untouched", writeRevision: 2 })),
    )
    const original = env.storage.values.get(counterKey)
    expect(
      await executeRestore(
        preview(env, { challengeIds: [], lessonActivity: true }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "restored", challenges: [], lessonActivity: true })
    expect(env.storage.values.get(counterKey)).toBe(original)
    expect(stored(env.storage, LESSON_ACTIVITY_KEY).writeRevision).toBe(1)
  })

  it("repairs malformed v1 lesson activity with a monotonically newer revision and rejects a stale tab", async () => {
    const env = setup()
    // Another tab previously observed valid revision 1. Corruption of the body must
    // not make restoring a backup recycle revision 1 and authorize its stale action.
    env.storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, writeRevision: 1, lessons: "corrupt" }),
    )
    const p = preview(env, { challengeIds: [], lessonActivity: true })
    expect(p.replacesInvalid).toEqual(["lesson-activity"])
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toEqual({
      status: "restored",
      challenges: [],
      lessonActivity: true,
    })
    expect(stored(env.storage, LESSON_ACTIVITY_KEY).writeRevision).toBe(2)
    const before = env.storage.values.get(LESSON_ACTIVITY_KEY)
    expect(
      await updateLessonActivity(
        env.environment,
        { type: "uncomplete", lessonId: "use-state" },
        {
          expectedRevision: 1,
          publishedLessonIds: new Set(catalog.lessons.map((entry) => entry.id)),
        },
      ),
    ).toEqual({ ok: false, error: "conflict" })
    expect(env.storage.values.get(LESSON_ACTIVITY_KEY)).toBe(before)
  })

  it("refuses malformed activity at the maximum recovered revision before restoring any selected challenge", async () => {
    const env = setup()
    const raw = JSON.stringify({
      version: 1,
      writeRevision: Number.MAX_SAFE_INTEGER,
      lessons: "corrupt",
    })
    env.storage.values.set(LESSON_ACTIVITY_KEY, raw)
    expect(
      await executeRestore(
        preview(env, { challengeIds: [counter.id], lessonActivity: true }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "refused", reason: "invalid-preview", id: "lesson-activity" })
    expect(env.storage.values.get(LESSON_ACTIVITY_KEY)).toBe(raw)
    expect(env.storage.writes).toEqual([])
  })

  it("does nothing without explicit confirmation, and the preview stays usable", async () => {
    const env = setup()
    const p = preview(env, { challengeIds: [counter.id], lessonActivity: false })
    expect(await executeRestore(p, { confirmed: false }, env.environment)).toEqual({
      status: "canceled",
    })
    expect(env.storage.writes).toEqual([])
    expect(env.locks!.requested).toEqual([])
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toMatchObject({
      status: "restored",
    })
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toEqual({
      status: "refused",
      reason: "invalid-preview",
    })
  })

  it.each([undefined, null, {}, { confirmed: undefined }, { confirmed: "true" }, { confirmed: 1 }])(
    "requires literal confirmation even for malformed runtime options %j",
    async (options) => {
      const env = setup()
      const p = preview(env, { challengeIds: [counter.id], lessonActivity: false })
      expect(
        await executeRestore(p, options as unknown as { confirmed: boolean }, env.environment),
      ).toEqual({ status: "canceled" })
      expect(env.storage.writes).toEqual([])
      expect(env.locks!.requested).toEqual([])
      expect(await executeRestore(p, { confirmed: true }, env.environment)).toMatchObject({
        status: "restored",
      })
    },
  )

  it("refuses forged previews", async () => {
    const env = setup()
    const forged = { challenges: [], lessonActivity: null, replacesInvalid: [] } as RestorePreview
    expect(await executeRestore(forged, { confirmed: true }, env.environment)).toEqual({
      status: "refused",
      reason: "invalid-preview",
    })
  })

  it("refuses without writing when a Coding Lab tab holds a challenge lock", async () => {
    const env = setup()
    const p = preview(env, { challengeIds: [counter.id, input.id], lessonActivity: true })
    env.locks!.held.add(inputKey)
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toEqual({
      status: "refused",
      reason: "locked",
      id: input.id,
    })
    expect(env.storage.writes).toEqual([])
    expect([...env.locks!.held]).toEqual([inputKey])
  })

  it("refuses when Web Locks are unavailable", async () => {
    const env = setup({ locks: null })
    expect(
      await executeRestore(
        preview(env, { challengeIds: [counter.id], lessonActivity: false }),
        { confirmed: true },
        env.environment,
      ),
    ).toEqual({ status: "refused", reason: "locks-unavailable" })
    expect(env.storage.writes).toEqual([])
  })

  it("refuses when any target changed after the preview (compare-before-write)", async () => {
    const env = setup()
    const p = preview(env, { challengeIds: [counter.id, input.id], lessonActivity: false })
    env.storage.values.set(
      inputKey,
      JSON.stringify(record(input, { draftCode: "edited in another tab", writeRevision: 1 })),
    )
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toEqual({
      status: "refused",
      reason: "changed",
      id: input.id,
    })
    expect(env.storage.values.has(counterKey)).toBe(false)
  })

  it("rolls back completed writes when a later write hits the storage quota", async () => {
    const env = setup()
    env.storage.values.set(
      inputKey,
      JSON.stringify(record(input, { draftCode: "original input", writeRevision: 3 })),
    )
    const original = env.storage.values.get(inputKey)
    const p = preview(env, { challengeIds: [counter.id, input.id], lessonActivity: false })
    // Writes run in sorted ID order: controlled-input succeeds, then use-state-counter hits the quota.
    env.storage.failSet.set(counterKey, { error: quotaError() })
    const result = await executeRestore(p, { confirmed: true }, env.environment)
    expect(result).toEqual({
      status: "failed",
      reason: "quota",
      id: counter.id,
      rollback: "complete",
      recoveryRequired: false,
      keysNeedingRecovery: [],
    })
    expect(env.storage.writes).toEqual([inputKey, inputKey])
    expect(env.storage.values.has(counterKey)).toBe(false)
    expect(env.storage.values.get(inputKey)).toBe(original)
    expect(env.locks!.held.size).toBe(0)
    expect(JSON.stringify(result)).not.toContain(SECRET)
  })

  it("stops and rolls back on a generic write failure and on a readback mismatch", async () => {
    const failing = setup()
    failing.storage.failSet.set(counterKey, { error: new DOMException("denied", "SecurityError") })
    expect(
      await executeRestore(
        preview(failing, { challengeIds: [counter.id, input.id], lessonActivity: false }),
        { confirmed: true },
        failing.environment,
      ),
    ).toMatchObject({
      status: "failed",
      reason: "unavailable",
      id: counter.id,
      rollback: "complete",
    })
    expect(failing.storage.writes).toEqual([inputKey, `remove:${inputKey}`])
    expect(failing.storage.values.has(inputKey)).toBe(false)

    const mismatch = setup()
    const p = preview(mismatch, { challengeIds: [counter.id, input.id], lessonActivity: false })
    mismatch.storage.corruptAfterWrite.add(inputKey)
    const result = await executeRestore(p, { confirmed: true }, mismatch.environment)
    // The corrupted read also defeats rollback verification for that key: recovery is required.
    expect(result).toEqual({
      status: "failed",
      reason: "readback-mismatch",
      id: input.id,
      rollback: "failed",
      recoveryRequired: true,
      keysNeedingRecovery: [inputKey],
    })
    expect(mismatch.storage.values.has(counterKey)).toBe(false)
  })

  it("reports recovery-required when the rollback itself fails", async () => {
    const env = setup()
    const p = preview(env, { challengeIds: [counter.id, input.id], lessonActivity: false })
    env.storage.failSet.set(counterKey, { error: quotaError() })
    env.storage.failRemove = true
    const result = await executeRestore(p, { confirmed: true }, env.environment)
    // controlled-input was written and cannot be removed again; use-state-counter never changed.
    expect(result).toEqual({
      status: "failed",
      reason: "quota",
      id: counter.id,
      rollback: "failed",
      recoveryRequired: true,
      keysNeedingRecovery: [inputKey],
    })
  })

  it("integrates with real Coding Lab sessions: an open session blocks restore; a restored draft loads but is not verified", async () => {
    const env = setup()
    const definition = challengeProgressDefinition(
      labChallenges.find((challenge) => challenge.id === counter.id)!,
    )
    const lease = (session: ChallengeProgressSession) => ({
      storage: () => env.storage,
      acquire: (callback: (owned: boolean) => Promise<void>) =>
        env.locks!.request(session.key, { ifAvailable: true }, (lock) => callback(Boolean(lock))),
    })
    const open = new ChallengeProgressSession(definition)
    await open.connect(lease(open))
    expect(open.getSnapshot().owner).toBe(true)
    const p = preview(env, { challengeIds: [counter.id], lessonActivity: false })
    expect(await executeRestore(p, { confirmed: true }, env.environment)).toMatchObject({
      status: "refused",
      reason: "locked",
      id: counter.id,
    })
    open.dispose()
    for (let i = 0; i < 20 && env.locks!.held.size; i += 1)
      await new Promise((resolve) => setTimeout(resolve, 0))
    expect(env.locks!.held.size).toBe(0)
    expect(
      await executeRestore(
        preview(env, { challengeIds: [counter.id], lessonActivity: false }),
        { confirmed: true },
        env.environment,
      ),
    ).toMatchObject({ status: "restored" })
    const reopened = new ChallengeProgressSession(definition)
    await reopened.connect(lease(reopened))
    const snapshot = reopened.getSnapshot()
    expect(snapshot).toMatchObject({
      ready: true,
      owner: true,
      notice: "restored",
      data: { verification: null, solutionRevealed: true },
    })
    expect(snapshot.data.draftCode).toContain(SECRET)
    expect(getLessonChallengeStatus(env.storage.values.get(counterKey)!, definition)).toBe(
      "previously-completed",
    )
    expect(decodeProgress(env.storage.values.get(counterKey)!, definition).kind).toBe("valid")
    expect((globalThis as Record<string, unknown>).__ed026Restored).toBeUndefined()
    reopened.dispose()
  })
})
