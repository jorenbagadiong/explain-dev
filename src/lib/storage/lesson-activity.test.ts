import { describe, expect, it } from "vitest"
import {
  FakeLocks,
  memoryEnvironment,
  MemoryStorage,
  quotaError,
} from "@/lib/progress/test-support"
import { reactTopics } from "@/lib/learning/react-topics"
import { withExclusiveLocks } from "./local-environment"
import {
  applyLessonAction,
  clearLessonActivity,
  decodeLessonActivity,
  deriveLessonStatus,
  isStoredLessonActivity,
  LESSON_ACTIVITY_KEY,
  lastLessonActivity,
  MAX_LESSON_ACTIVITY_LENGTH,
  readLessonActivity,
  recoverLessonActivityRevision,
  snapshotFromRaw,
  updateLessonActivity,
  type LessonActivityEntry,
} from "./lesson-activity"

const published = new Set(
  reactTopics.filter((topic) => topic.status === "available").map((topic) => topic.id),
)
const at = "2026-11-15T09:00:00.000Z"
const entry = (overrides: Partial<LessonActivityEntry> = {}): LessonActivityEntry => ({
  lessonId: "use-state",
  status: "started",
  startedAt: at,
  completedAt: null,
  updatedAt: at,
  mode: "learn",
  ...overrides,
})
const stored = (lessons: LessonActivityEntry[], writeRevision = 1) =>
  JSON.stringify({ version: 1, writeRevision, lessons })

describe("ED-026 lesson activity schema", () => {
  it("accepts strict version-1 records and tombstones", () => {
    expect(decodeLessonActivity(null)).toEqual({ kind: "empty" })
    expect(
      decodeLessonActivity(
        stored([
          entry(),
          entry({ lessonId: "use-effect", status: "completed", completedAt: at, mode: null }),
        ]),
      ).kind,
    ).toBe("valid")
    expect(
      decodeLessonActivity(JSON.stringify({ version: 1, cleared: true, writeRevision: 4 })),
    ).toEqual({ kind: "valid", data: { version: 1, cleared: true, writeRevision: 4 } })
  })

  it.each([
    ["malformed JSON", "{"],
    ["array root", "[]"],
    ["missing lessons", JSON.stringify({ version: 1, writeRevision: 1 })],
    ["extra root key", JSON.stringify({ version: 1, writeRevision: 1, lessons: [], extra: true })],
    ["zero revision", JSON.stringify({ version: 1, writeRevision: 0, lessons: [] })],
    ["unsafe revision", JSON.stringify({ version: 1, writeRevision: 2 ** 60, lessons: [] })],
    ["extra entry key", stored([{ ...entry(), note: "x" } as LessonActivityEntry])],
    [
      "__proto__ entry key",
      `{"version":1,"writeRevision":1,"lessons":[{"lessonId":"use-state","status":"started","startedAt":"${at}","completedAt":null,"updatedAt":"${at}","mode":null,"__proto__":{"polluted":true}}]}`,
    ],
    [
      "__proto__ root key",
      `{"version":1,"writeRevision":1,"lessons":[],"__proto__":{"polluted":true}}`,
    ],
    ["completed without date", stored([entry({ status: "completed", completedAt: null })])],
    ["started with completion date", stored([entry({ completedAt: at })])],
    ["unknown status", stored([entry({ status: "opened" as never })])],
    ["loose date", stored([entry({ updatedAt: "2026-11-15" })])],
    ["impossible date", stored([entry({ updatedAt: "2026-02-30T09:00:00.000Z" })])],
    ["invalid mode", stored([entry({ mode: "skim" as never })])],
    ["URL-shaped lesson ID", stored([entry({ lessonId: "/frontend/react/use-state" })])],
    ["duplicate lessons", stored([entry(), entry()])],
    [
      "tombstone with lessons",
      JSON.stringify({ version: 1, cleared: true, writeRevision: 2, lessons: [] }),
    ],
    ["oversized", "x".repeat(MAX_LESSON_ACTIVITY_LENGTH + 1)],
  ])("rejects %s as invalid", (_name, raw) => {
    expect(decodeLessonActivity(raw)).toEqual({ kind: "invalid" })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it("reports future versions as unsupported", () => {
    expect(decodeLessonActivity(JSON.stringify({ version: 2, anything: true }))).toEqual({
      kind: "unsupported",
    })
  })
})

describe("ED-026 explicit lesson actions", () => {
  const later = "2026-11-15T10:00:00.000Z"
  it("records start, completion and reversible completion explicitly", () => {
    const started = applyLessonAction(
      [],
      { type: "start", lessonId: "use-state", mode: "review" },
      at,
    )
    expect(started).toEqual([entry({ mode: "review" })])
    const completed = applyLessonAction(started, { type: "complete", lessonId: "use-state" }, later)
    expect(completed).toEqual([
      entry({ status: "completed", completedAt: later, updatedAt: later, mode: null }),
    ])
    const undone = applyLessonAction(
      completed,
      { type: "uncomplete", lessonId: "use-state", mode: "learn" },
      "2026-11-15T11:00:00.000Z",
    )
    expect(undone).toEqual([entry({ updatedAt: "2026-11-15T11:00:00.000Z" })])
  })

  it("never regresses a completion through start and treats no-ops as unchanged", () => {
    const completed = [entry({ status: "completed", completedAt: at })]
    expect(applyLessonAction(completed, { type: "start", lessonId: "use-state" }, later)).toBe(
      completed,
    )
    expect(applyLessonAction(completed, { type: "complete", lessonId: "use-state" }, later)).toBe(
      completed,
    )
    const none: LessonActivityEntry[] = []
    expect(applyLessonAction(none, { type: "uncomplete", lessonId: "use-state" }, later)).toBe(none)
    expect(applyLessonAction([], { type: "complete", lessonId: "use-effect" }, at)).toEqual([
      entry({ lessonId: "use-effect", status: "completed", completedAt: at, mode: null }),
    ])
  })

  it("derives status only for published lessons and never infers completion", () => {
    const lessons = [
      entry({ lessonId: "use-state", status: "completed", completedAt: at }),
      entry({ lessonId: "retired-lesson", status: "completed", completedAt: at }),
    ]
    expect(deriveLessonStatus(lessons, "use-state", published)).toBe("completed")
    expect(deriveLessonStatus(lessons, "retired-lesson", published)).toBe("not-started")
    expect(deriveLessonStatus(lessons, "use-effect", published)).toBe("not-started")
  })

  it("finds the last meaningful published activity with a deterministic tie-breaker", () => {
    const lessons = [
      entry({ lessonId: "use-state", updatedAt: at }),
      entry({ lessonId: "use-effect", updatedAt: at }),
      entry({ lessonId: "retired-lesson", updatedAt: later }),
    ]
    expect(lastLessonActivity(lessons, published)?.lessonId).toBe("use-effect")
    expect(lastLessonActivity([], published)).toBeNull()
  })
})

describe("ED-026 lesson activity storage service", () => {
  const options = (expectedRevision = 0) => ({ publishedLessonIds: published, expectedRevision })

  it("writes only through explicit actions, with increasing revisions and exact readback", async () => {
    const { environment, storage, locks } = memoryEnvironment()
    expect(readLessonActivity(environment)).toEqual({
      state: "empty",
      writeRevision: 0,
      lessons: [],
    })
    expect(storage.writes).toEqual([])
    const first = await updateLessonActivity(
      environment,
      { type: "start", lessonId: "use-state", mode: "learn" },
      options(0),
    )
    expect(first).toMatchObject({
      ok: true,
      changed: true,
      snapshot: { state: "active", writeRevision: 1 },
    })
    const second = await updateLessonActivity(
      environment,
      { type: "complete", lessonId: "use-state" },
      options(1),
    )
    expect(second).toMatchObject({
      ok: true,
      snapshot: { writeRevision: 2, lessons: [{ status: "completed" }] },
    })
    expect(locks!.requested).toEqual([LESSON_ACTIVITY_KEY, LESSON_ACTIVITY_KEY])
    expect(locks!.held.size).toBe(0)
    expect(isStoredLessonActivity(JSON.parse(storage.values.get(LESSON_ACTIVITY_KEY)!))).toBe(true)
  })

  it("does not write for no-op actions", async () => {
    const { environment, storage } = memoryEnvironment()
    const result = await updateLessonActivity(
      environment,
      { type: "uncomplete", lessonId: "use-state" },
      options(0),
    )
    expect(result).toMatchObject({ ok: true, changed: false })
    expect(storage.writes).toEqual([])
  })

  it("refuses unpublished lessons before touching storage or locks", async () => {
    const { environment, storage, locks } = memoryEnvironment()
    expect(
      await updateLessonActivity(
        environment,
        { type: "complete", lessonId: "retired-lesson" },
        options(),
      ),
    ).toEqual({ ok: false, error: "unpublished" })
    expect(storage.writes).toEqual([])
    expect(locks!.requested).toEqual([])
  })

  it("reports a stale view as a conflict instead of last-writer-wins", async () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(LESSON_ACTIVITY_KEY, stored([entry()], 5))
    expect(
      await updateLessonActivity(
        environment,
        { type: "complete", lessonId: "use-state" },
        options(4),
      ),
    ).toEqual({ ok: false, error: "conflict" })
    expect(storage.values.get(LESSON_ACTIVITY_KEY)).toBe(stored([entry()], 5))
  })

  it("refuses when another tab holds the lock, or when Web Locks are missing", async () => {
    const locks = new FakeLocks()
    const { environment, storage } = memoryEnvironment({ locks })
    const blocker = withExclusiveLocks(locks, [LESSON_ACTIVITY_KEY], async () => {
      expect(
        await updateLessonActivity(
          environment,
          { type: "start", lessonId: "use-state" },
          options(),
        ),
      ).toEqual({ ok: false, error: "locked" })
    })
    await blocker
    expect(storage.writes).toEqual([])
    const unlocked = memoryEnvironment({ locks: null })
    expect(
      await updateLessonActivity(
        unlocked.environment,
        { type: "start", lessonId: "use-state" },
        options(),
      ),
    ).toEqual({ ok: false, error: "locks-unavailable" })
    expect(unlocked.storage.writes).toEqual([])
  })

  it.each([
    ["corrupt", "{oops", "invalid"],
    ["future-version", JSON.stringify({ version: 3 }), "unsupported"],
  ])("never overwrites a %s record", async (_name, raw, error) => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(LESSON_ACTIVITY_KEY, raw)
    expect(
      await updateLessonActivity(environment, { type: "start", lessonId: "use-state" }, options()),
    ).toEqual({ ok: false, error })
    expect(await clearLessonActivity(environment, { expectedRevision: 0 })).toEqual({
      ok: false,
      error,
    })
    expect(storage.values.get(LESSON_ACTIVITY_KEY)).toBe(raw)
  })

  it("replaces a corrupt record only when the caller explicitly discards it", async () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, writeRevision: 7, lessons: "damaged" }),
    )
    expect(
      await clearLessonActivity(environment, { expectedRevision: 0, discardInvalid: true }),
    ).toMatchObject({ ok: true, snapshot: { state: "cleared", writeRevision: 8 } })
    storage.values.set(LESSON_ACTIVITY_KEY, JSON.stringify({ version: 2 }))
    expect(
      await clearLessonActivity(environment, { expectedRevision: 0, discardInvalid: true }),
    ).toEqual({ ok: false, error: "unsupported" })
  })

  it("never reuses a stale revision when explicitly clearing damaged v1 activity", async () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(LESSON_ACTIVITY_KEY, stored([entry()], 1))
    // An external corrupting write damages the payload but leaves its v1 head.
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, writeRevision: 1, lessons: "damaged" }),
    )
    expect(
      await clearLessonActivity(environment, { expectedRevision: 0, discardInvalid: true }),
    ).toMatchObject({ ok: true, snapshot: { writeRevision: 2, state: "cleared" } })
    expect(
      await updateLessonActivity(
        environment,
        { type: "complete", lessonId: "use-state" },
        options(1),
      ),
    ).toEqual({ ok: false, error: "conflict" })
    expect(readLessonActivity(environment).state).toBe("cleared")
  })

  it("refuses automatic repair when corruption erased trustworthy revision history", async () => {
    const { environment, storage } = memoryEnvironment()
    for (const raw of [
      "{oops",
      JSON.stringify({ version: 1, lessons: [] }),
      JSON.stringify({ version: 1, writeRevision: 0, lessons: [] }),
      JSON.stringify({ version: 0, writeRevision: 7, lessons: [] }),
    ]) {
      storage.values.set(LESSON_ACTIVITY_KEY, raw)
      expect(
        await clearLessonActivity(environment, { expectedRevision: 0, discardInvalid: true }),
      ).toEqual({ ok: false, error: "recovery-required" })
      expect(storage.values.get(LESSON_ACTIVITY_KEY)).toBe(raw)
    }
    expect(storage.writes).toEqual([])
  })

  it("recovers only bounded, own, safe v1 revision fields without accepting the damaged payload", () => {
    expect(
      recoverLessonActivityRevision(
        JSON.stringify({ version: 1, writeRevision: 9, lessons: "damaged", extra: true }),
      ),
    ).toBe(9)
    for (const raw of [
      null,
      "[]",
      "null",
      "{}",
      JSON.stringify({ version: 2, writeRevision: 9 }),
      JSON.stringify({ version: 1, writeRevision: Number.MAX_SAFE_INTEGER + 1 }),
      JSON.stringify({ version: 1, writeRevision: "9" }),
      '{"__proto__":{"version":1,"writeRevision":9}}',
      " ".repeat(MAX_LESSON_ACTIVITY_LENGTH + 1),
    ]) {
      expect(recoverLessonActivityRevision(raw)).toBeNull()
    }
  })

  it("clears with a tombstone so a stale tab cannot resurrect cleared activity", async () => {
    const { environment, storage } = memoryEnvironment()
    await updateLessonActivity(environment, { type: "complete", lessonId: "use-state" }, options(0))
    // A second tab last saw revision 1 and still shows use-state as completed.
    const cleared = await clearLessonActivity(environment, { expectedRevision: 1 })
    expect(cleared).toMatchObject({
      ok: true,
      snapshot: { state: "cleared", writeRevision: 2, lessons: [] },
    })
    expect(JSON.parse(storage.values.get(LESSON_ACTIVITY_KEY)!)).toEqual({
      version: 1,
      cleared: true,
      writeRevision: 2,
    })
    expect(
      await updateLessonActivity(
        environment,
        { type: "uncomplete", lessonId: "use-state" },
        options(1),
      ),
    ).toEqual({ ok: false, error: "conflict" })
    expect(
      await updateLessonActivity(environment, { type: "start", lessonId: "use-state" }, options(2)),
    ).toMatchObject({ ok: true, snapshot: { writeRevision: 3 } })
    expect(await clearLessonActivity(environment, { expectedRevision: 3 })).toMatchObject({
      ok: true,
      snapshot: { writeRevision: 4 },
    })
    expect(await clearLessonActivity(environment, { expectedRevision: 4 })).toMatchObject({
      ok: true,
      changed: false,
    })
  })

  it("handles blocked storage, quota and readback failures without claiming success", async () => {
    const blocked = memoryEnvironment()
    blocked.storage.blocked = true
    expect(readLessonActivity(blocked.environment).state).toBe("unavailable")
    expect(
      await updateLessonActivity(
        blocked.environment,
        { type: "start", lessonId: "use-state" },
        options(),
      ),
    ).toEqual({ ok: false, error: "unavailable" })

    const quota = memoryEnvironment()
    quota.storage.failSet.set(LESSON_ACTIVITY_KEY, { error: quotaError() })
    expect(
      await updateLessonActivity(
        quota.environment,
        { type: "start", lessonId: "use-state" },
        options(),
      ),
    ).toEqual({ ok: false, error: "quota" })
    expect(quota.storage.values.has(LESSON_ACTIVITY_KEY)).toBe(false)

    const mismatch = memoryEnvironment()
    mismatch.storage.values.set(LESSON_ACTIVITY_KEY, stored([entry()], 1))
    const original = mismatch.storage.values.get(LESSON_ACTIVITY_KEY)
    const write = mismatch.storage.setItem.bind(mismatch.storage)
    let first = true
    mismatch.storage.setItem = (key, value) => {
      write(key, first ? `${value} ` : value)
      first = false
    }
    expect(
      await updateLessonActivity(
        mismatch.environment,
        { type: "complete", lessonId: "use-state" },
        options(1),
      ),
    ).toEqual({ ok: false, error: "readback-mismatch" })
    expect(mismatch.storage.values.get(LESSON_ACTIVITY_KEY)).toBe(original)
  })

  it("exposes a read-only snapshot for tombstones and sorted lessons", () => {
    expect(
      snapshotFromRaw(JSON.stringify({ version: 1, cleared: true, writeRevision: 9 })),
    ).toEqual({ state: "cleared", writeRevision: 9, lessons: [] })
    expect(
      snapshotFromRaw(
        stored([entry({ lessonId: "use-state" }), entry({ lessonId: "jsx" })]),
      ).lessons.map((lesson) => lesson.lessonId),
    ).toEqual(["jsx", "use-state"])
    const storage = new MemoryStorage()
    readLessonActivity({ storage: () => storage })
    expect(storage.writes).toEqual([])
  })

  it("reports recovery-required when rollback itself fails after a mismatched write", async () => {
    const { environment, storage } = memoryEnvironment()
    const before = stored([entry()], 1)
    storage.values.set(LESSON_ACTIVITY_KEY, before)
    const set = storage.setItem.bind(storage)
    let writes = 0
    storage.setItem = (key, value) => {
      if (++writes === 2) throw new DOMException("Rollback denied", "SecurityError")
      set(key, `${value} `)
    }
    expect(
      await updateLessonActivity(
        environment,
        { type: "complete", lessonId: "use-state" },
        options(1),
      ),
    ).toEqual({ ok: false, error: "recovery-required" })
    expect(storage.values.get(LESSON_ACTIVITY_KEY)).not.toBe(before)
  })

  it("verifies rollback after a transient readback exception, and refuses to claim recovery if reads remain denied", async () => {
    for (const persistent of [false, true]) {
      const { environment, storage } = memoryEnvironment()
      const before = stored([entry()], 1)
      storage.values.set(LESSON_ACTIVITY_KEY, before)
      const get = storage.getItem.bind(storage)
      let reads = 0
      storage.getItem = (key) => {
        reads++
        if (reads === 2 || (persistent && reads > 2))
          throw new DOMException("Read denied", "SecurityError")
        return get(key)
      }
      expect(
        await updateLessonActivity(
          environment,
          { type: "complete", lessonId: "use-state" },
          options(1),
        ),
      ).toEqual({ ok: false, error: persistent ? "recovery-required" : "readback-mismatch" })
      expect(storage.values.get(LESSON_ACTIVITY_KEY)).toBe(before)
    }
  })

  it("requires an explicit fresh retry for concurrent different-lesson actions instead of losing either update", async () => {
    const { environment } = memoryEnvironment()
    const ids = ["use-state", "use-effect"]
    const results = await Promise.all(
      ids.map((lessonId) =>
        updateLessonActivity(environment, { type: "start", lessonId }, options(0)),
      ),
    )
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    const failed = results.findIndex((result) => !result.ok)
    expect(results[failed]).toMatchObject({ ok: false, error: "locked" })
    expect(
      await updateLessonActivity(environment, { type: "start", lessonId: ids[failed] }, options(0)),
    ).toEqual({ ok: false, error: "conflict" })
    const head = readLessonActivity(environment)
    expect(
      await updateLessonActivity(
        environment,
        { type: "start", lessonId: ids[failed] },
        options(head.writeRevision),
      ),
    ).toMatchObject({ ok: true })
    expect(readLessonActivity(environment).lessons.map((row) => row.lessonId)).toEqual([
      "use-effect",
      "use-state",
    ])
  })

  it("serializes concurrent completion and reversal without using wall-clock last-writer-wins", async () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(LESSON_ACTIVITY_KEY, stored([entry()], 1))
    const result = await Promise.all([
      updateLessonActivity(environment, { type: "complete", lessonId: "use-state" }, options(1)),
      updateLessonActivity(environment, { type: "uncomplete", lessonId: "use-state" }, options(1)),
    ])
    expect(result[0]).toMatchObject({ ok: true, snapshot: { writeRevision: 2 } })
    expect(result[1]).toEqual({ ok: false, error: "locked" })
    expect(
      await updateLessonActivity(
        environment,
        { type: "uncomplete", lessonId: "use-state" },
        options(1),
      ),
    ).toEqual({ ok: false, error: "conflict" })
    expect(
      await updateLessonActivity(
        environment,
        { type: "uncomplete", lessonId: "use-state" },
        options(2),
      ),
    ).toMatchObject({
      ok: true,
      snapshot: { writeRevision: 3, lessons: [{ status: "started", completedAt: null }] },
    })
  })

  it("refuses writes at the maximum safe revision instead of overflowing or wrapping", async () => {
    const { environment, storage } = memoryEnvironment()
    const before = stored([entry()], Number.MAX_SAFE_INTEGER)
    storage.values.set(LESSON_ACTIVITY_KEY, before)
    expect(
      await updateLessonActivity(
        environment,
        { type: "complete", lessonId: "use-state" },
        options(Number.MAX_SAFE_INTEGER),
      ),
    ).toEqual({ ok: false, error: "invalid" })
    expect(
      await clearLessonActivity(environment, { expectedRevision: Number.MAX_SAFE_INTEGER }),
    ).toEqual({ ok: false, error: "invalid" })
    expect(storage.values.get(LESSON_ACTIVITY_KEY)).toBe(before)
    expect(storage.writes).toEqual([])
  })
})
