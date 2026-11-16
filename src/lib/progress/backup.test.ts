import { describe, expect, it } from "vitest"
import { getLessonChallengeStatus } from "@/lib/lab/lesson-progress-summary"
import { getGradingTests } from "@/lib/lab/grading"
import { recordGrading } from "@/lib/lab/progress"
import {
  initialProgress,
  isStoredProgress,
  MAX_DRAFT_LENGTH,
  progressKey,
  type ChallengeProgress,
} from "@/lib/lab/progress-read"
import { PREFERENCES_STORAGE_KEY } from "@/lib/storage/preferences"
import { LESSON_ACTIVITY_KEY, type LessonActivityEntry } from "@/lib/storage/lesson-activity"
import {
  BACKUP_FORMAT,
  createBackup,
  MAX_BACKUP_BYTES,
  parseBackupText,
  readBackupFile,
} from "./backup"
import { buildProgressCatalog } from "./catalog"
import { memoryEnvironment } from "./test-support"

const catalog = buildProgressCatalog()
const at = "2026-11-15T08:00:00.000Z"
const SECRET = "SECRET_DRAFT_MARKER_ed026"
const counter = catalog.challenges.find((challenge) => challenge.id === "react-use-state-counter")!
const cleanup = catalog.challenges.find((challenge) => challenge.id === "react-effect-cleanup")!

function progress(
  challenge = counter,
  overrides: Partial<ChallengeProgress> = {},
): ChallengeProgress {
  return {
    ...initialProgress(challenge.definition),
    draftCode: `const marker = "${SECRET}";`,
    started: true,
    lastEditedAt: at,
    savedAt: at,
    writeRevision: 3,
    ...overrides,
  }
}
function verified(challenge = counter): ChallengeProgress {
  const total = challenge.definition.totalTests
  return progress(challenge, {
    completion: { revision: challenge.definition.gradingRevision, at },
    verification: { passedCount: total, at },
    bestPassedCount: total,
    revealedHintCount: 1,
    solutionRevealed: true,
  })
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
  mode: "learn",
})
const envelope = (overrides: Record<string, unknown> = {}) => ({
  format: BACKUP_FORMAT,
  formatVersion: 1,
  exportedAt: at,
  challenges: [verified()],
  lessonActivity: { version: 1, lessons: [lesson("use-state")] },
  ...overrides,
})
const text = (value: unknown) => JSON.stringify(value)

describe("ED-026 backup export", () => {
  it("exports all five valid records faithfully and reports a complete backup", () => {
    const { environment, storage } = memoryEnvironment()
    for (const challenge of catalog.challenges)
      storage.values.set(
        progressKey(challenge.id),
        JSON.stringify(challenge.id === counter.id ? verified() : progress(challenge)),
      )
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({
        version: 1,
        writeRevision: 2,
        lessons: [lesson("use-state"), lesson("use-effect", "started")],
      }),
    )
    storage.values.set("theme", "dark")
    storage.values.set(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ version: 1, bookmarkedTopicIds: ["use-state"], readTopicIds: [] }),
    )
    const result = createBackup(environment, catalog)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.report).toMatchObject({
      complete: true,
      hasData: true,
      lessonActivity: { status: "included", included: 2, excludedUnpublished: 0 },
    })
    expect(result.report.challenges.included).toHaveLength(5)
    expect(Object.keys(result.backup)).toEqual([
      "format",
      "formatVersion",
      "exportedAt",
      "challenges",
      "lessonActivity",
    ])
    expect(result.backup.exportedAt).toBe("2026-11-15T09:00:00.000Z")
    // Historical completion, hints and solution-viewed flags are preserved as stored.
    expect(result.backup.challenges.find((entry) => entry.challengeId === counter.id)).toEqual(
      verified(),
    )
    expect(result.json).not.toMatch(/theme|dark|bookmarkedTopicIds|preferences|buildId/)
    expect(result.bytes).toBeLessThan(MAX_BACKUP_BYTES)
    expect(storage.writes).toEqual([])
  })

  it("reports a partial backup for corrupt, future-version and unreadable records, and unpublished lessons", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(progressKey(counter.id), JSON.stringify(progress()))
    storage.values.set(progressKey(cleanup.id), "{corrupt")
    storage.values.set(progressKey("react-controlled-input"), JSON.stringify({ version: 2 }))
    storage.values.set(
      progressKey("react-list-filtering"),
      JSON.stringify({
        version: 1,
        challengeId: "react-list-filtering",
        cleared: true,
        writeRevision: 4,
      }),
    )
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({
        version: 1,
        writeRevision: 1,
        lessons: [lesson("use-state"), lesson("retired-lesson")],
      }),
    )
    const result = createBackup(environment, catalog)
    expect(result.ok && result.report.complete).toBe(false)
    if (!result.ok) return
    expect(result.report.challenges.skipped).toEqual(
      [
        { challengeId: "react-controlled-input", reason: "unsupported" },
        { challengeId: "react-list-filtering", reason: "cleared" },
        { challengeId: "react-conditional-rendering", reason: "not-saved" },
        { challengeId: cleanup.id, reason: "invalid" },
      ].sort(
        (a, b) =>
          catalog.challenges.findIndex((c) => c.id === a.challengeId) -
          catalog.challenges.findIndex((c) => c.id === b.challengeId),
      ),
    )
    expect(result.report.lessonActivity).toEqual({
      status: "included",
      included: 1,
      excludedUnpublished: 1,
    })
    expect(result.json).not.toContain("retired-lesson")
    expect(result.json).not.toContain("corrupt")
  })

  it("treats cleared and missing data as complete but empty, and refuses to produce an empty file", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, cleared: true, writeRevision: 2 }),
    )
    const result = createBackup(environment, catalog)
    expect(result).toMatchObject({
      ok: false,
      error: "no-data",
      report: { complete: true, hasData: false, lessonActivity: { status: "cleared" } },
    })
  })

  it("reports blocked storage as a partial, unavailable backup", () => {
    const { environment, storage } = memoryEnvironment()
    storage.blocked = true
    const result = createBackup(environment, catalog)
    expect(result).toMatchObject({
      ok: false,
      error: "no-data",
      report: { complete: false, lessonActivity: { status: "unavailable" } },
    })
    expect(result.report.challenges.skipped.every((skip) => skip.reason === "unavailable")).toBe(
      true,
    )
  })

  it("keeps readable records when just one known key throws, identifying the skipped record", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(progressKey(counter.id), text(progress()))
    const result = createBackup(
      {
        ...environment,
        storage: () => ({
          getItem(key: string) {
            if (key === progressKey(cleanup.id)) throw new Error(SECRET)
            return storage.getItem(key)
          },
          setItem: storage.setItem.bind(storage),
          removeItem: storage.removeItem.bind(storage),
        }),
      },
      catalog,
    )
    expect(result.ok).toBe(true)
    expect(result.report.complete).toBe(false)
    expect(result.report.challenges.included).toEqual([counter.id])
    expect(result.report.challenges.skipped).toContainEqual({
      challengeId: cleanup.id,
      reason: "unavailable",
    })
    expect(JSON.stringify(result.report)).not.toContain(SECRET)
    expect(storage.writes).toEqual([])
  })

  it.each([
    ["{broken", "invalid"],
    [JSON.stringify({ version: 2 }), "unsupported"],
  ])("reports unreadable lesson activity while exporting readable drafts: %s", (raw, status) => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(progressKey(counter.id), text(progress()))
    storage.values.set(LESSON_ACTIVITY_KEY, raw)
    const result = createBackup(environment, catalog)
    expect(result.ok).toBe(true)
    expect(result.report).toMatchObject({
      complete: false,
      lessonActivity: { status, included: 0 },
    })
    expect(storage.writes).toEqual([])
  })

  it("exports challenge records without lesson activity", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(progressKey(counter.id), JSON.stringify(progress()))
    const result = createBackup(environment, catalog)
    expect(result.ok && result.backup.lessonActivity).toBeNull()
    expect(result.ok && result.report.lessonActivity.status).toBe("none")
  })

  it("round-trips through import", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set(progressKey(counter.id), JSON.stringify(verified()))
    storage.values.set(
      LESSON_ACTIVITY_KEY,
      JSON.stringify({ version: 1, writeRevision: 1, lessons: [lesson("use-state")] }),
    )
    const exported = createBackup(environment, catalog)
    if (!exported.ok) throw new Error("export failed")
    const imported = parseBackupText(exported.json, catalog)
    expect(imported.ok).toBe(true)
    if (!imported.ok) return
    expect(imported.backup.challenges[0].progress).toEqual({ ...verified(), verification: null })
    expect(imported.backup.lessonActivity).toEqual([lesson("use-state")])
  })

  it("round-trips maximum-size escaped drafts for all five challenges", () => {
    const { environment, storage } = memoryEnvironment()
    const source = "\u0000".repeat(MAX_DRAFT_LENGTH)
    for (const challenge of catalog.challenges)
      storage.values.set(
        progressKey(challenge.id),
        text(progress(challenge, { draftCode: source })),
      )
    const exported = createBackup(environment, catalog)
    if (!exported.ok) throw new Error(exported.error)
    expect(exported.report.complete).toBe(true)
    expect(exported.bytes).toBeLessThanOrEqual(MAX_BACKUP_BYTES)
    const imported = parseBackupText(exported.json, catalog)
    if (!imported.ok) throw new Error(imported.error)
    expect(imported.backup.challenges.map((entry) => entry.progress.draftCode)).toEqual(
      Array(5).fill(source),
    )
    expect(storage.writes).toEqual([])
  })

  it("reads only explicit owned keys without enumeration and reports no draft contents", () => {
    const keys = [...catalog.challenges.map((entry) => progressKey(entry.id)), LESSON_ACTIVITY_KEY]
    const reads: string[] = []
    const storage = new Proxy(
      {
        getItem(key: string) {
          reads.push(key)
          if (!keys.includes(key)) throw new Error("Unrelated read")
          return key === keys[0] ? text(progress()) : null
        },
        setItem() {
          throw new Error("Unexpected write")
        },
        removeItem() {
          throw new Error("Unexpected removal")
        },
      },
      {
        ownKeys() {
          throw new Error("Unexpected storage enumeration")
        },
      },
    )
    const result = createBackup({ storage: () => storage, now: () => new Date(at) }, catalog)
    expect(result.ok).toBe(true)
    expect(reads).toEqual(keys)
    expect(JSON.stringify(result.report)).not.toContain(SECRET)
  })

  it("refuses an oversized export rather than returning an unimportable file", () => {
    const { environment, storage } = memoryEnvironment()
    const expanded = {
      ...catalog,
      challenges: Array.from({ length: 8 }, (_, index) => {
        const id = `react-size-boundary-${index}`
        return { ...counter, id, definition: { ...counter.definition, challengeId: id } }
      }),
    }
    for (const challenge of expanded.challenges)
      storage.values.set(
        progressKey(challenge.id),
        text(progress(challenge, { draftCode: "\u0000".repeat(MAX_DRAFT_LENGTH) })),
      )
    const result = createBackup(environment, expanded)
    expect(result).toMatchObject({
      ok: false,
      error: "too-large",
      report: { complete: true, hasData: true },
    })
    expect(result).not.toHaveProperty("json")
    expect(storage.writes).toEqual([])
  })
})

describe("ED-026 backup import validation", () => {
  it("accepts a valid backup and always invalidates imported current verification", () => {
    const result = parseBackupText(text(envelope()), catalog)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [entry] = result.backup.challenges
    expect(entry).toMatchObject({
      challengeId: counter.id,
      verificationRemoved: true,
      revisionChanged: false,
    })
    expect(entry.progress.verification).toBeNull()
    // Historical completion stays; the restored draft is not "Currently verified" until re-graded.
    expect(entry.progress.completion).toEqual({ revision: counter.definition.gradingRevision, at })
    expect(getLessonChallengeStatus(JSON.stringify(entry.progress), counter.definition)).toBe(
      "previously-completed",
    )
    expect(isStoredProgress(entry.progress, counter.definition)).toBe(true)
    expect(result.report).toEqual({ unknownChallenges: [], unknownLessons: 0 })
  })

  it("applies current grading-revision rules without manufacturing completion", () => {
    const outdated = progress(cleanup, {
      gradingRevision: "effect-cleanup-behavior-v1",
      totalTests: 7,
      completion: { revision: "effect-cleanup-behavior-v1", at },
      verification: { passedCount: 7, at },
      bestPassedCount: 7,
    })
    const plain = progress(counter)
    const result = parseBackupText(text(envelope({ challenges: [outdated, plain] })), catalog)
    if (!result.ok) throw new Error(result.error)
    const cleanupEntry = result.backup.challenges.find((entry) => entry.challengeId === cleanup.id)!
    expect(cleanupEntry).toMatchObject({ revisionChanged: true, verificationRemoved: true })
    expect(cleanupEntry.progress).toMatchObject({
      gradingRevision: cleanup.definition.gradingRevision,
      bestPassedCount: 0,
      verification: null,
      completion: { revision: "effect-cleanup-behavior-v1", at },
    })
    expect(
      result.backup.challenges.find((entry) => entry.challengeId === counter.id)!.progress
        .completion,
    ).toBeNull()
  })

  it.each([
    ["invalid JSON", `{"format":"explain-dev-backup", "challenges": [${SECRET}`, "malformed"],
    ["non-object", "[]", "not-a-backup"],
    ["wrong format", text(envelope({ format: "other" })), "not-a-backup"],
    [
      "future version",
      text({ format: BACKUP_FORMAT, formatVersion: 2, whatever: true }),
      "unsupported-version",
    ],
    ["version zero", text(envelope({ formatVersion: 0 })), "invalid"],
    ["string version", text(envelope({ formatVersion: "1" })), "invalid"],
    [
      "missing field",
      text({ format: BACKUP_FORMAT, formatVersion: 1, exportedAt: at, challenges: [] }),
      "invalid",
    ],
    ["extra field", text(envelope({ theme: "dark" })), "invalid"],
    ["bad date", text(envelope({ exportedAt: "yesterday" })), "invalid"],
    ["challenges not an array", text(envelope({ challenges: {} })), "invalid"],
    [
      "duplicate challenge",
      text(envelope({ challenges: [verified(), progress()] })),
      "duplicate-challenge",
    ],
    [
      "invalid known challenge",
      text(envelope({ challenges: [{ ...progress(), bestPassedCount: 99 }] })),
      "invalid",
    ],
    [
      "tombstone record",
      text(
        envelope({
          challenges: [{ version: 1, challengeId: counter.id, cleared: true, writeRevision: 2 }],
        }),
      ),
      "invalid",
    ],
    [
      "future-version record",
      text(envelope({ challenges: [{ ...progress(), version: 2 }] })),
      "invalid",
    ],
    [
      "extra record key",
      text(envelope({ challenges: [{ ...progress(), storageKey: "theme" }] })),
      "invalid",
    ],
    [
      "too many hints",
      text(envelope({ challenges: [progress(counter, { revealedHintCount: 99 })] })),
      "invalid",
    ],
    [
      "URL-shaped challenge ID",
      text(envelope({ challenges: [{ challengeId: "../theme" }] })),
      "invalid",
    ],
    [
      "invalid lesson activity",
      text(
        envelope({
          lessonActivity: { version: 1, lessons: [{ ...lesson("use-state"), status: "opened" }] },
        }),
      ),
      "invalid",
    ],
    [
      "duplicate lessons",
      text(
        envelope({
          lessonActivity: { version: 1, lessons: [lesson("use-state"), lesson("use-state")] },
        }),
      ),
      "invalid",
    ],
    [
      "lesson activity with revision",
      text(envelope({ lessonActivity: { version: 1, writeRevision: 1, lessons: [] } })),
      "invalid",
    ],
    [
      "future lesson activity",
      text(envelope({ lessonActivity: { version: 3, lessons: [] } })),
      "unsupported-version",
    ],
    [
      "nothing restorable",
      text(
        envelope({ challenges: [{ challengeId: "react-future-challenge" }], lessonActivity: null }),
      ),
      "no-restorable-data",
    ],
    [
      "only unpublished lessons",
      text(
        envelope({
          challenges: [],
          lessonActivity: { version: 1, lessons: [lesson("retired-lesson")] },
        }),
      ),
      "no-restorable-data",
    ],
    [
      "empty backup",
      text(envelope({ challenges: [], lessonActivity: null })),
      "no-restorable-data",
    ],
  ])("rejects %s without echoing input", (_name, input, error) => {
    const result = parseBackupText(input, catalog)
    expect(result).toEqual({ ok: false, error })
    expect(JSON.stringify(result)).not.toContain(SECRET)
  })

  it("rejects prototype-pollution payloads and leaves Object.prototype untouched", () => {
    const payloads = [
      `{"format":"${BACKUP_FORMAT}","formatVersion":1,"exportedAt":"${at}","challenges":[],"lessonActivity":null,"__proto__":{"polluted":true}}`,
      text(envelope()).replace(
        `"challengeId":"${counter.id}"`,
        `"__proto__":{"polluted":true},"challengeId":"${counter.id}"`,
      ),
      text(envelope()).replace(
        `"lessonId":"use-state"`,
        `"constructor":{"prototype":{"polluted":true}},"lessonId":"use-state"`,
      ),
      text(envelope({ challenges: [{ challengeId: "__proto__" }] })),
    ]
    for (const payload of payloads)
      expect(parseBackupText(payload, catalog)).toMatchObject({ ok: false })
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it("skips and reports unknown challenge IDs and unpublished lessons when other data is restorable", () => {
    const result = parseBackupText(
      text(
        envelope({
          challenges: [verified(), { challengeId: "react-future-challenge", anything: true }],
          lessonActivity: { version: 1, lessons: [lesson("use-state"), lesson("retired-lesson")] },
        }),
      ),
      catalog,
    )
    expect(result).toMatchObject({
      ok: true,
      report: { unknownChallenges: ["react-future-challenge"], unknownLessons: 1 },
    })
  })

  it("copies accepted data into new canonical objects", () => {
    const input = envelope()
    const result = parseBackupText(text(input), catalog)
    if (!result.ok) throw new Error(result.error)
    expect(Object.getPrototypeOf(result.backup.challenges[0].progress)).toBe(Object.prototype)
    expect(Object.keys(result.backup.challenges[0].progress)).toEqual(
      Object.keys(initialProgress(counter.definition)),
    )
  })

  it("enforces the 2 MiB limit before parsing, by bytes", async () => {
    expect(parseBackupText("x".repeat(MAX_BACKUP_BYTES + 1), catalog)).toEqual({
      ok: false,
      error: "too-large",
    })
    // Under the character limit but over it in UTF-8 bytes.
    expect(parseBackupText("é".repeat(MAX_BACKUP_BYTES / 2 + 1), catalog)).toEqual({
      ok: false,
      error: "too-large",
    })
    let read = false
    const file = {
      size: MAX_BACKUP_BYTES + 1,
      text: async () => {
        read = true
        return "{}"
      },
    }
    expect(await readBackupFile(file, catalog)).toEqual({ ok: false, error: "too-large" })
    expect(read).toBe(false)
    expect(
      await readBackupFile(
        {
          size: 10,
          text: async () => {
            throw new Error(SECRET)
          },
        },
        catalog,
      ),
    ).toEqual({ ok: false, error: "malformed" })
    expect(await readBackupFile(new Blob([text(envelope())]), catalog)).toMatchObject({ ok: true })
  })

  it("never evaluates imported drafts", () => {
    const hostile = progress(counter, {
      draftCode: "globalThis.__ed026Executed = true; export default function App(){return null}",
    })
    const result = parseBackupText(text(envelope({ challenges: [hostile] })), catalog)
    expect(result.ok).toBe(true)
    expect((globalThis as Record<string, unknown>).__ed026Executed).toBeUndefined()
  })

  it("rejects invalid UTF-8 file bytes rather than silently changing a draft", async () => {
    const json = text(envelope())
    const bytes = new TextEncoder().encode(json)
    bytes[json.indexOf(SECRET)] = 0xff
    const file = new Blob([bytes])
    // Blob.text() silently substitutes U+FFFD, producing syntactically valid but altered source.
    expect(await file.text()).toContain("\ufffd")
    expect(await readBackupFile(file, catalog)).toEqual({ ok: false, error: "malformed" })
  })

  it("checks actual file bytes too and never reflects byte-reader errors", async () => {
    const oversized = {
      size: 1,
      arrayBuffer: async () => new Uint8Array(MAX_BACKUP_BYTES + 1).buffer,
      text: async () => {
        throw new Error("Must use bytes")
      },
    }
    expect(await readBackupFile(oversized, catalog)).toEqual({ ok: false, error: "too-large" })
    expect(
      await readBackupFile(
        {
          ...oversized,
          arrayBuffer: async () => {
            throw new Error(SECRET)
          },
        },
        catalog,
      ),
    ).toEqual({ ok: false, error: "malformed" })
    const malformedEscape = text(envelope()).replace(SECRET, "\\u12ZZ")
    expect(parseBackupText(malformedEscape, catalog)).toEqual({ ok: false, error: "malformed" })
  })

  it("handles deeply nested hostile known fields without traversing or leaking them", () => {
    const nested = "[".repeat(10_000) + `"${SECRET}"` + "]".repeat(10_000)
    const json = text(envelope()).replace(/"draftCode":"(?:[^"\\]|\\.)*"/, `"draftCode":${nested}`)
    expect(parseBackupText(json, catalog)).toEqual({ ok: false, error: "invalid" })
  })

  it.each([
    { draftCode: "x".repeat(MAX_DRAFT_LENGTH + 1) },
    { savedAt: "2026-02-30T00:00:00.000Z" },
    { lastEditedAt: "2026-11-15T08:00:00+00:00" },
    { gradingRevision: "../invalid" },
    { completion: { revision: counter.definition.gradingRevision, at }, bestPassedCount: 0 },
    { completion: null, verification: { passedCount: 7, at }, bestPassedCount: 7 },
  ])("rejects hostile source/metadata without reflecting draft contents: %j", (overrides) => {
    expect(
      parseBackupText(text(envelope({ challenges: [progress(counter, overrides)] })), catalog),
    ).toEqual({ ok: false, error: "invalid" })
  })

  it("accepts valid Unicode source faithfully and drops verification even when its source changed", async () => {
    const source = "const greeting = '👩‍💻 e\u0301'; // changed since the saved verification"
    const result = await readBackupFile(
      new Blob([text(envelope({ challenges: [{ ...verified(), draftCode: source }] }))]),
      catalog,
    )
    if (!result.ok) throw new Error(result.error)
    expect(result.backup.challenges[0].progress).toMatchObject({
      draftCode: source,
      verification: null,
      completion: { revision: counter.definition.gradingRevision, at },
    })
    expect(
      getLessonChallengeStatus(
        JSON.stringify(result.backup.challenges[0].progress),
        counter.definition,
      ),
    ).toBe("previously-completed")
  })

  it("preserves JSON-escaped UTF-16 draft code units without silently substituting text", async () => {
    const { environment, storage } = memoryEnvironment()
    // The canonical store accepts opaque/incomplete source text; JSON escapes lone code units losslessly.
    const source = "// unfinished Unicode text: " + String.fromCharCode(0xd800)
    storage.values.set(progressKey(counter.id), text(progress(counter, { draftCode: source })))
    const exported = createBackup(environment, catalog)
    if (!exported.ok) throw new Error(exported.error)
    expect(exported.json).toContain("\\ud800")
    const imported = await readBackupFile(new Blob([exported.json]), catalog)
    if (!imported.ok) throw new Error(imported.error)
    expect(imported.backup.challenges[0].progress.draftCode).toBe(source)
    expect(imported.backup.challenges[0].progress.draftCode).not.toContain("\ufffd")
  })

  it.each([
    progress(counter, { verification: { passedCount: 3, at }, bestPassedCount: 3 }),
    progress(counter, {
      gradingRevision: "old-behavior",
      verification: { passedCount: 3, at },
      bestPassedCount: 3,
    }),
    progress(counter, { writeRevision: Number.MAX_SAFE_INTEGER }),
  ])(
    "invalidates partial/old evidence without manufacturing completion or changing write revision",
    (saved) => {
      const result = parseBackupText(text(envelope({ challenges: [saved] })), catalog)
      if (!result.ok) throw new Error(result.error)
      expect(result.backup.challenges[0].progress).toMatchObject({
        completion: null,
        verification: null,
        writeRevision: saved.writeRevision,
      })
      expect(Number.isSafeInteger(result.backup.challenges[0].progress.writeRevision)).toBe(true)
    },
  )

  it("permits a new local grading run to establish verification after import", () => {
    const result = parseBackupText(text(envelope()), catalog)
    if (!result.ok) throw new Error(result.error)
    const imported = result.backup.challenges[0].progress
    expect(imported.verification).toBeNull()
    const graded = recordGrading(
      imported,
      {
        challengeId: "react-use-state-counter",
        runId: 1,
        results: getGradingTests("react-use-state-counter").map((test) => ({
          id: test.id,
          status: "passed",
          feedback: "Matched.",
          durationMs: 1,
        })),
        completed: true,
        durationMs: 7,
      },
      imported.draftCode,
      at,
    )
    expect(getLessonChallengeStatus(JSON.stringify(graded), counter.definition)).toBe(
      "currently-verified",
    )
  })
})
