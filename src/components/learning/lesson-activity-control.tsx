"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { refreshLessonActivity, useLessonActivity } from "@/components/progress/use-lesson-activity"
import { articleModeFromSearch } from "@/lib/learning/article-mode"
import { browserProgressEnvironment } from "@/lib/storage/local-environment"
import {
  updateLessonActivity,
  type LessonActivityError,
  type LessonAction,
} from "@/lib/storage/lesson-activity"

const errors: Record<LessonActivityError, string> = {
  "locks-unavailable":
    "This browser cannot safely save lesson activity because Web Locks are unavailable. Your activity was not saved.",
  locked:
    "Another tab is saving lesson activity. Your change was not saved. Wait, then refresh progress before trying again.",
  conflict:
    "Lesson activity changed in another tab. Your change was not saved. Refresh progress and review the current state before trying again.",
  unavailable:
    "Browser storage is unavailable. Your change was not saved. Check browser storage permissions, then refresh progress.",
  quota:
    "Browser storage is full. Your change was not saved. Free some space, then refresh progress.",
  "too-large": "Lesson activity is too large to save. Your change was not saved.",
  invalid:
    "Saved lesson activity is invalid. It has been left unchanged. No automatic repair was attempted.",
  unsupported:
    "Saved lesson activity uses a newer format. It has been left unchanged. Use a compatible app version.",
  unpublished: "This lesson is not available for activity tracking. Nothing was saved.",
  "readback-mismatch":
    "The save could not be verified. Previous activity was restored. Refresh progress before trying again.",
  "recovery-required":
    "The save and recovery could not be verified. Do not assume your change was saved. Refresh progress to inspect the current state before taking another action.",
}

export function LessonActivityControl({ lessonId }: { lessonId: string }) {
  const snapshot = useLessonActivity()
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const readable = snapshot !== null && ["active", "empty", "cleared"].includes(snapshot.state)
  const status = readable
    ? (snapshot.lessons.find((entry) => entry.lessonId === lessonId)?.status ?? "not-started")
    : null
  const unavailable =
    snapshot && !readable
      ? errors[
          snapshot.state === "unsupported"
            ? "unsupported"
            : snapshot.state === "invalid"
              ? "invalid"
              : "unavailable"
        ]
      : null

  async function act(type: LessonAction["type"]) {
    if (
      !snapshot ||
      !readable ||
      busyRef.current ||
      error ||
      (type === "start" && status !== "not-started")
    )
      return
    busyRef.current = true
    setBusy(true)
    setAnnouncement("")
    try {
      const mode = articleModeFromSearch(new URLSearchParams(window.location.search))
      // ArticleLayout supplies only the ID of its published lesson. Other entries are preserved by the canonical writer.
      const result = await updateLessonActivity(
        browserProgressEnvironment(),
        { type, lessonId, mode },
        { expectedRevision: snapshot.writeRevision, publishedLessonIds: new Set([lessonId]) },
      )
      if (!result.ok) setError(errors[result.error])
      else {
        refreshLessonActivity()
        setAnnouncement(
          type === "complete"
            ? "Lesson marked completed in this browser."
            : type === "uncomplete"
              ? "Completion undone. Lesson marked started."
              : "Lesson marked started in this browser.",
        )
      }
    } catch {
      setError(errors.unavailable)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="lesson-activity-heading"
      className="mt-10 min-h-44 rounded-xl border bg-muted/30 p-5 sm:p-6"
      data-lesson-activity={lessonId}
      aria-busy={busy}
    >
      <h2 id="lesson-activity-heading" className="text-lg font-semibold">
        Your lesson activity
      </h2>
      <p
        className="mt-2 text-sm text-muted-foreground"
        data-activity-state={snapshot ? (status ?? snapshot.state) : "loading"}
      >
        {snapshot === null
          ? "Loading local activity…"
          : status === "completed"
            ? "Completed — you explicitly marked this lesson complete."
            : status === "started"
              ? "Started — you explicitly started this lesson."
              : status === "not-started"
                ? "Not started — no explicit activity recorded."
                : "Lesson activity unavailable."}
      </p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Saved only in this browser. Marking a lesson complete records your choice, not an assessment
        or proof of mastery.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          variant="outline"
          className="aria-disabled:opacity-50"
          aria-disabled={!readable || busy || Boolean(error) || status !== "not-started"}
          onClick={() => void act("start")}
        >
          Start Learning
        </Button>
        <Button
          className="aria-disabled:opacity-50"
          aria-disabled={!readable || busy || Boolean(error)}
          onClick={() => void act(status === "completed" ? "uncomplete" : "complete")}
        >
          {status === "completed" ? "Undo Completion" : "Mark Complete"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            refreshLessonActivity()
            setError(null)
            setAnnouncement(
              "Progress refreshed. Review the current state before taking another action.",
            )
          }}
        >
          Refresh progress
        </Button>
        <Link
          href="/progress"
          prefetch={false}
          className="inline-flex min-h-11 items-center rounded-md text-sm text-primary underline underline-offset-4"
        >
          Your Progress
        </Link>
      </div>
      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="mt-2 text-sm text-muted-foreground"
      >
        {busy ? "Saving lesson activity…" : announcement}
      </p>
      {error || unavailable ? (
        <div className="mt-3 text-sm leading-6">
          <p role="alert" className="font-medium">
            {error ?? unavailable}
          </p>
        </div>
      ) : null}
    </section>
  )
}
