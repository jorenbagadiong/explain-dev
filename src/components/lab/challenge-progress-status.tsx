"use client"

import { useCallback, useSyncExternalStore } from "react"
import type { ProgressDefinition } from "@/lib/lab/progress-read"
import {
  lessonChallengeStatusLabels,
  readLessonChallengeStatus,
  subscribeLessonChallengeProgress,
} from "@/lib/lab/lesson-progress-summary"
const names = {
  ...lessonChallengeStatusLabels,
  "not-started": "Not Started",
  "in-progress": "In Progress",
}
// A read-only summary: never takes an editor lease or writes a draft on the Practice index.
export function ChallengeProgressStatus({ definition }: { definition: ProgressDefinition }) {
  const subscribe = useCallback(
    (changed: () => void) => subscribeLessonChallengeProgress(definition.challengeId, changed),
    [definition.challengeId],
  )
  const status = useSyncExternalStore(
    subscribe,
    () => readLessonChallengeStatus(definition),
    () => "loading" as const,
  )
  return (
    <p
      className="mt-3 text-xs text-muted-foreground"
      data-index-progress={definition.challengeId}
      data-progress-state={status}
    >
      Progress: {status === "loading" ? "Loading local progress…" : names[status]}
    </p>
  )
}
