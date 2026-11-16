"use client"

import { useCallback, useSyncExternalStore } from "react"
import type { ProgressDefinition } from "@/lib/lab/progress-read"
import {
  lessonChallengeStatusLabels,
  readLessonChallengeStatus,
  subscribeLessonChallengeProgress,
} from "@/lib/lab/lesson-progress-summary"

const serverSnapshot = () => "loading" as const

export function LessonChallengeProgress({ definition }: { definition: ProgressDefinition }) {
  const subscribe = useCallback(
    (changed: () => void) => subscribeLessonChallengeProgress(definition.challengeId, changed),
    [definition.challengeId],
  )
  const status = useSyncExternalStore(
    subscribe,
    () => readLessonChallengeStatus(definition),
    serverSnapshot,
  )
  return (
    <p
      className="mt-3 text-xs leading-6 text-muted-foreground"
      data-lesson-progress={definition.challengeId}
      data-progress-state={status}
    >
      Progress:{" "}
      {status === "loading" ? "Loading local progress…" : lessonChallengeStatusLabels[status]}
      {status === "currently-verified" ? (
        <span className="sr-only">
          {" "}
          — the saved draft passed all tests for the current challenge revision.
        </span>
      ) : null}
      {status === "previously-completed" ? (
        <span className="sr-only">
          {" "}
          — completion history does not verify the current saved draft.
        </span>
      ) : null}
    </p>
  )
}
