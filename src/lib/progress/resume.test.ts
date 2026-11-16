import { describe, expect, it } from "vitest"
import { initialProgress, progressKey, type ChallengeProgress } from "@/lib/lab/progress-read"
import { snapshotFromRaw, type LessonActivityEntry } from "@/lib/storage/lesson-activity"
import { buildProgressCatalog } from "./catalog"
import { deriveResumeCandidates, readChallengeRecords, type ChallengeRawRecord } from "./resume"
import { memoryEnvironment } from "./test-support"

const catalog = buildProgressCatalog()
const counter = catalog.challenges.find((challenge) => challenge.id === "react-use-state-counter")!
const cleanup = catalog.challenges.find((challenge) => challenge.id === "react-effect-cleanup")!
const now = new Date("2026-11-15T12:00:00.000Z")
const T = (hour: number) => `2026-11-15T${String(hour).padStart(2, "0")}:00:00.000Z`

function draft(
  definition = counter.definition,
  overrides: Partial<ChallengeProgress> = {},
): string {
  return JSON.stringify({
    ...initialProgress(definition),
    draftCode: "export default function App(){return null}",
    started: true,
    lastEditedAt: T(9),
    savedAt: T(9),
    writeRevision: 2,
    ...overrides,
  })
}
const lessonEntry = (
  lessonId: string,
  updatedAt: string,
  status: "started" | "completed" = "started",
): LessonActivityEntry => ({
  lessonId,
  status,
  startedAt: T(8),
  completedAt: status === "completed" ? updatedAt : null,
  updatedAt,
  mode: null,
})
const activity = (lessons: LessonActivityEntry[]) =>
  snapshotFromRaw(JSON.stringify({ version: 1, writeRevision: 1, lessons }))
const records = (entries: Record<string, string | null>): ChallengeRawRecord[] =>
  catalog.challenges.map((challenge) => ({
    challengeId: challenge.id,
    raw: entries[challenge.id] ?? null,
    unavailable: false,
  }))
const empty = snapshotFromRaw(null)

describe("ED-026 resume candidates", () => {
  it("returns only the static fallback when nothing is saved", () => {
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: empty,
      challengeRecords: records({}),
      now,
    })
    expect(result).toEqual({
      primary: null,
      candidates: [],
      fallback: {
        id: "react-introduction",
        title: "Introduction to React",
        href: "/frontend/react/introduction-to-react",
      },
    })
  })

  it("ranks a newer lesson activity above an older draft, and vice versa", () => {
    const lessonNewer = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([lessonEntry("use-effect", T(11))]),
      challengeRecords: records({ [counter.id]: draft() }),
      now,
    })
    expect(lessonNewer.candidates.map((candidate) => `${candidate.kind}:${candidate.id}`)).toEqual([
      "lesson:use-effect",
      `challenge:${counter.id}`,
    ])
    const draftNewer = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([lessonEntry("use-effect", T(8))]),
      challengeRecords: records({ [counter.id]: draft() }),
      now,
    })
    expect(draftNewer.primary).toMatchObject({
      kind: "challenge",
      id: counter.id,
      status: "in-progress",
      activityAt: T(9),
      href: counter.href,
    })
  })

  it("breaks equal timestamps deterministically: challenges first, then ID", () => {
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: activity(
        [lessonEntry("use-state", T(9)), lessonEntry("jsx-basics", T(9))].filter((entry) =>
          catalog.lessons.some((lesson) => lesson.id === entry.lessonId),
        ),
      ),
      challengeRecords: records({ [counter.id]: draft(), [cleanup.id]: draft(cleanup.definition) }),
      now,
    })
    const ids = result.candidates.map((candidate) => `${candidate.kind}:${candidate.id}`)
    expect(ids.slice(0, 2)).toEqual([`challenge:${cleanup.id}`, `challenge:${counter.id}`])
    expect(ids).toContain("lesson:use-state")
    expect(ids.indexOf("lesson:use-state")).toBeGreaterThan(1)
  })

  it("never offers a completed lesson as the continue target, and never upgrades status", () => {
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([
        lessonEntry("use-state", T(11), "completed"),
        lessonEntry("use-effect", T(10)),
      ]),
      challengeRecords: records({}),
      now,
    })
    expect(result.candidates[0]).toMatchObject({ id: "use-state", status: "completed" })
    expect(result.primary).toMatchObject({ id: "use-effect", status: "started" })
    const onlyCompleted = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([lessonEntry("use-state", T(11), "completed")]),
      challengeRecords: records({}),
      now,
    })
    expect(onlyCompleted.primary).toBeNull()
  })

  it("clamps future-skewed timestamps for ordering and flags them", () => {
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([lessonEntry("use-effect", "2027-01-01T00:00:00.000Z")]),
      challengeRecords: records({
        [counter.id]: draft(counter.definition, { lastEditedAt: T(11), savedAt: T(11) }),
      }),
      now,
    })
    expect(result.candidates.map((candidate) => [candidate.id, candidate.clockSkewed])).toEqual([
      ["use-effect", true],
      [counter.id, false],
    ])
  })

  it("ignores unknown lessons, unknown, cleared, corrupt, future-version, unstarted and unreadable challenges", () => {
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: activity([lessonEntry("retired-lesson", T(11))]),
      challengeRecords: [
        ...records({
          [counter.id]: JSON.stringify({
            version: 1,
            challengeId: counter.id,
            cleared: true,
            writeRevision: 3,
          }),
          [cleanup.id]: "{corrupt",
          "react-controlled-input": JSON.stringify({ version: 2 }),
          "react-list-filtering": JSON.stringify({
            ...initialProgress(
              catalog.challenges.find((challenge) => challenge.id === "react-list-filtering")!
                .definition,
            ),
            savedAt: T(9),
            writeRevision: 1,
          }),
        }).map((entry) =>
          entry.challengeId === "react-conditional-rendering"
            ? { ...entry, raw: draft(), unavailable: true }
            : entry,
        ),
        { challengeId: "react-unknown", raw: draft(), unavailable: false },
      ],
      now,
    })
    expect(result.candidates).toEqual([])
    expect(result.primary).toBeNull()
  })

  it("applies current grading-revision rules: outdated verification is not activity evidence", () => {
    const outdated = draft(cleanup.definition, {
      gradingRevision: "effect-cleanup-behavior-v1",
      lastEditedAt: T(8),
      savedAt: T(10),
      completion: { revision: "effect-cleanup-behavior-v1", at: T(9) },
      verification: { passedCount: 7, at: T(11) },
      bestPassedCount: 7,
    })
    const result = deriveResumeCandidates({
      catalog,
      lessonActivity: empty,
      challengeRecords: records({ [cleanup.id]: outdated }),
      now,
    })
    expect(result.primary).toMatchObject({
      id: cleanup.id,
      status: "previously-completed",
      activityAt: T(9),
    })
  })

  it("excludes a challenge whose canonical lesson is not published in the supplied catalog", () => {
    const narrowed = {
      ...catalog,
      lessons: catalog.lessons.filter((lesson) => lesson.id !== counter.lessonId),
    }
    const result = deriveResumeCandidates({
      catalog: narrowed,
      lessonActivity: empty,
      challengeRecords: records({ [counter.id]: draft() }),
      now,
    })
    expect(result.candidates).toEqual([])
  })

  it("reads only the known challenge keys and never writes", () => {
    const { environment, storage } = memoryEnvironment()
    storage.values.set("unrelated", "x")
    storage.values.set(progressKey(counter.id), draft())
    const read = readChallengeRecords(environment, catalog)
    expect(read.map((entry) => entry.challengeId)).toEqual(
      catalog.challenges.map((challenge) => challenge.id),
    )
    expect(read.find((entry) => entry.challengeId === counter.id)?.raw).toBe(draft())
    expect(storage.writes).toEqual([])
    storage.blocked = true
    expect(
      readChallengeRecords(environment, catalog).every(
        (entry) => entry.unavailable && entry.raw === null,
      ),
    ).toBe(true)
  })

  it("exposes catalog definitions without starter source", () => {
    expect(catalog.lessons).toHaveLength(119)
    expect(catalog.challenges).toHaveLength(5)
    expect(catalog.challenges.every((challenge) => challenge.definition.starterCode === "")).toBe(
      true,
    )
  })

  it.each(["2026-11-15", "2026-02-30T09:00:00.000Z", "2026-11-15T09:00:00Z", "not-a-date"])(
    "ignores noncanonical or impossible lesson activity timestamps: %s",
    (updatedAt) => {
      // Typed callers may still supply an externally reconstructed snapshot; do
      // not rely on Date.parse's acceptance/normalization of invalid ISO input.
      const result = deriveResumeCandidates({
        catalog,
        lessonActivity: {
          state: "active",
          writeRevision: 1,
          lessons: [lessonEntry("use-state", updatedAt)],
        },
        challengeRecords: [],
        now,
      })
      expect(result.candidates).toEqual([])
      expect(result.primary).toBeNull()
    },
  )
})
