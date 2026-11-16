import { describe, expect, it } from "vitest"
import { buildProgressCatalog } from "./catalog"
import { summarizeDashboard } from "./dashboard-summary"
import { initialProgress } from "@/lib/lab/progress-read"
import { snapshotFromRaw, type LessonActivityEntry } from "@/lib/storage/lesson-activity"
import type { ChallengeRawRecord } from "./resume"

const catalog = buildProgressCatalog()
const now = new Date("2026-11-16T09:00:00.000Z")
const at = "2026-11-15T09:00:00.000Z"
const emptyRecords = (): ChallengeRawRecord[] =>
  catalog.challenges.map((c) => ({ challengeId: c.id, raw: null, unavailable: false }))
const lesson = (
  lessonId: string,
  status: "started" | "completed",
  updatedAt = at,
): LessonActivityEntry => ({
  lessonId,
  status,
  startedAt: at,
  completedAt: status === "completed" ? updatedAt : null,
  updatedAt,
  mode: null,
})
const activity = (lessons: LessonActivityEntry[]) =>
  snapshotFromRaw(JSON.stringify({ version: 1, writeRevision: 1, lessons }))

describe("dashboard canonical summaries", () => {
  it("shows all published lessons completed without offering them as unfinished", () => {
    const result = summarizeDashboard(
      catalog,
      activity(catalog.lessons.map(({ id }) => lesson(id, "completed"))),
      emptyRecords(),
      now,
    )
    expect(result.started).toBe(0)
    expect(result.completed).toBe(119)
    expect(result.recent).toHaveLength(6)
    expect(result.resume?.primary).toBeNull()
  })
  it("ignores unknown progress identifiers without constructing a resume URL", () => {
    const records = [
      ...emptyRecords(),
      { challengeId: "react-retired", raw: "{unreadable", unavailable: false },
    ]
    const result = summarizeDashboard(
      catalog,
      activity([lesson("retired-lesson", "completed")]),
      records,
      now,
    )
    expect(result.started).toBe(0)
    expect(result.completed).toBe(0)
    expect(result.recent).toEqual([])
    expect(result.unavailableChallenges).toBe(0)
    expect(result.resume?.candidates).toEqual([])
  })
  it("distinguishes hydration from an empty readable store", () => {
    expect(summarizeDashboard(catalog, null, null, now)).toMatchObject({
      started: null,
      completed: null,
      resume: null,
    })
    expect(summarizeDashboard(catalog, snapshotFromRaw(null), emptyRecords(), now)).toMatchObject({
      started: 0,
      completed: 0,
      lessonsReadable: true,
      unavailableChallenges: 0,
      challengeCounts: { "not-started": 5 },
      resume: { primary: null },
    })
  })
  it.each(["invalid", "unsupported", "unavailable"] as const)(
    "does not claim zero lessons for %s activity",
    (state) => {
      expect(
        summarizeDashboard(catalog, { state, writeRevision: 0, lessons: [] }, emptyRecords(), now),
      ).toMatchObject({ started: null, completed: null, lessonsReadable: false, recent: [] })
    },
  )
  it("counts explicit statuses, excludes unpublished entries and orders recent activity", () => {
    const result = summarizeDashboard(
      catalog,
      activity([
        lesson("use-state", "completed"),
        lesson("use-effect", "started", "2026-11-16T08:00:00.000Z"),
        lesson("retired-lesson", "completed"),
      ]),
      emptyRecords(),
      now,
    )
    expect(result.started).toBe(1)
    expect(result.completed).toBe(1)
    expect(result.recent.map((x) => x.lessonId)).toEqual(["use-effect", "use-state"])
    expect(result.resume?.primary).toMatchObject({ id: "use-effect", kind: "lesson" })
  })
  it("uses the four ED-024 challenge states and keeps invalid records outside their counts", () => {
    const records = emptyRecords()
    for (let i = 0; i < 4; i++) {
      const c = catalog.challenges[i],
        base = initialProgress(c.definition)
      records[i].raw = JSON.stringify({
        ...base,
        started: i !== 0,
        savedAt: at,
        writeRevision: 1,
        lastEditedAt: i ? at : null,
        bestPassedCount: i >= 2 ? 7 : 0,
        completion: i >= 2 ? { revision: c.definition.gradingRevision, at } : null,
        verification: i === 3 ? { passedCount: 7, at } : null,
      })
    }
    records[4].raw = "{corrupt"
    const result = summarizeDashboard(catalog, snapshotFromRaw(null), records, now)
    expect(result.challengeCounts).toEqual({
      "not-started": 1,
      "in-progress": 1,
      "previously-completed": 1,
      "currently-verified": 1,
    })
    expect(result.unavailableChallenges).toBe(1)
    expect(result.challenges[4]).toMatchObject({ status: "unavailable", issue: "invalid" })
  })
  it("reports unsupported and unreadable challenge records separately", () => {
    const records = emptyRecords()
    records[0].raw = JSON.stringify({ version: 2 })
    records[1].unavailable = true
    const result = summarizeDashboard(catalog, snapshotFromRaw(null), records, now)
    expect(result.challenges.slice(0, 2).map((x) => x.issue)).toEqual([
      "unsupported",
      "unavailable",
    ])
    expect(result.unavailableChallenges).toBe(2)
    expect(result.challengeCounts["not-started"]).toBe(3)
  })
  it("retains tombstone and grading-revision rules without executing source", () => {
    const c = catalog.challenges[0],
      records = emptyRecords()
    records[0].raw = JSON.stringify({
      ...initialProgress(c.definition),
      started: true,
      draftCode: "globalThis.__dashboardExecuted=true",
      gradingRevision: "old-revision",
      savedAt: at,
      lastEditedAt: at,
      writeRevision: 4,
      bestPassedCount: 7,
      completion: { revision: "old-revision", at },
      verification: { passedCount: 7, at },
    })
    const result = summarizeDashboard(
      catalog,
      snapshotFromRaw(JSON.stringify({ version: 1, cleared: true, writeRevision: 3 })),
      records,
      now,
    )
    expect(result.challenges[0].status).toBe("previously-completed")
    expect(result.completed).toBe(0)
    expect((globalThis as Record<string, unknown>).__dashboardExecuted).toBeUndefined()
  })
})
