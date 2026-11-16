"use client"

import Link from "next/link"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { lessonChallengeStatusLabels } from "@/lib/lab/lesson-progress-summary"
import type { ProgressCatalog } from "@/lib/progress/catalog"
import { challengeStates, summarizeDashboard } from "@/lib/progress/dashboard-summary"
import { refreshLessonActivity, useLessonActivity } from "./use-lesson-activity"
import { useChallengeRecords } from "./use-challenge-records"
import { BackupRecovery } from "./backup-recovery"

const linkClass =
  "inline-flex min-h-11 items-center rounded-md text-sm text-primary underline underline-offset-4"
const panelClass = "rounded-xl border bg-background p-5 sm:p-6"
const lessonErrors = {
  invalid: "Saved lesson activity is invalid and has been left unchanged.",
  unsupported: "Saved lesson activity uses a newer format and has been left unchanged.",
  unavailable: "Browser storage is unavailable. Saved lesson activity cannot be read.",
}
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(value))

export function ProgressDashboard({ catalog }: { catalog: ProgressCatalog }) {
  const activity = useLessonActivity()
  const { records, refresh } = useChallengeRecords(catalog)
  const [announcement, setAnnouncement] = useState("")
  const data = summarizeDashboard(catalog, activity, records, new Date())
  const loading = activity === null || records === null
  const lessonError =
    activity &&
    (activity.state === "invalid" ||
      activity.state === "unsupported" ||
      activity.state === "unavailable")
      ? lessonErrors[activity.state]
      : null
  const primary = data.resume?.primary
  const lessonsById = new Map(catalog.lessons.map((lesson) => [lesson.id, lesson]))

  return (
    <div className="mt-8 space-y-8" data-progress-dashboard="" aria-busy={loading}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm leading-6 text-muted-foreground">
          Progress is stored only in this browser. Lesson completion records your explicit choice,
          not an assessment or proof of mastery.
        </p>
        <Button
          variant="outline"
          onClick={() => {
            refreshLessonActivity()
            refresh()
            setAnnouncement(
              "Local progress refreshed. Unreadable records, if any, remain unchanged.",
            )
          }}
        >
          Refresh progress
        </Button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {lessonError ? (
        <p
          role="alert"
          className="rounded-xl border p-5 text-sm leading-6"
          data-progress-warning="lessons"
        >
          {lessonError} You can still open any published lesson. No automatic repair was attempted.
        </p>
      ) : null}
      {data.unavailableChallenges > 0 ? (
        <p
          role="alert"
          className="rounded-xl border p-5 text-sm leading-6"
          data-progress-warning="challenges"
        >
          {data.unavailableChallenges} of {catalog.challenges.length} Coding Lab records cannot be
          read and are excluded from counts. They may be invalid, use a newer format, or be blocked
          by browser storage permissions. Saved data has been left unchanged; challenge and lesson
          links remain available.
        </p>
      ) : null}

      <section aria-labelledby="overview-heading">
        <h2 id="overview-heading" className="text-2xl font-semibold tracking-tight">
          Learning overview
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:gap-4">
          {[
            ["Lessons available", catalog.lessons.length],
            ["Started lessons", activity === null ? "Loading…" : (data.started ?? "Unavailable")],
            [
              "Completed lessons",
              activity === null ? "Loading…" : (data.completed ?? "Unavailable"),
            ],
            ["Coding Lab challenges", catalog.challenges.length],
          ].map(([label, value]) => (
            <div key={label} className={panelClass}>
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-2 break-words text-2xl font-semibold" data-overview={label}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">
          Started lessons excludes those currently marked completed.
        </p>
      </section>

      <section aria-labelledby="continue-heading" className={`${panelClass} min-h-52`}>
        <h2 id="continue-heading" className="text-2xl font-semibold tracking-tight">
          Continue Learning
        </h2>
        {loading ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading local progress…</p>
        ) : primary ? (
          <div className="mt-4" data-resume={primary.id}>
            <h3 className="text-lg font-semibold">{primary.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {primary.kind === "lesson"
                ? "Started lesson"
                : lessonChallengeStatusLabels[primary.status]}
            </p>
            {primary.clockSkewed ? (
              <p className="mt-2 text-sm text-muted-foreground">
                The activity date is ahead of this browser’s clock; its ordering has been adjusted.
              </p>
            ) : null}
            <Link className={linkClass} href={primary.href} prefetch={false}>
              Resume {primary.title}
            </Link>
          </div>
        ) : (
          <div className="mt-4" data-resume="none">
            <p className="text-sm leading-6 text-muted-foreground">
              {lessonError || data.unavailableChallenges
                ? "No readable unfinished activity is available to resume."
                : "No unfinished activity to resume yet."}{" "}
              These are starting points, not personalized history.
            </p>
            <div className="mt-3 flex flex-wrap gap-x-6">
              <Link className={linkClass} href={catalog.startLesson.href} prefetch={false}>
                Start with Introduction to React
              </Link>
              <Link className={linkClass} href="/practice" prefetch={false}>
                Explore Coding Lab
              </Link>
            </div>
          </div>
        )}
        {!loading && (lessonError || data.unavailableChallenges > 0) ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Resume is based only on readable saved activity.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="coding-progress-heading">
        <h2 id="coding-progress-heading" className="text-2xl font-semibold tracking-tight">
          Coding Lab progress
        </h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Previously completed is historical. Currently verified means the saved draft passed every
          test for the current challenge revision.
        </p>
        <dl
          className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"
          aria-label="Challenge counts from readable records"
        >
          {challengeStates.map((state) => (
            <div key={state} className="rounded-xl border bg-muted/30 p-4">
              <dt className="text-sm text-muted-foreground">
                {lessonChallengeStatusLabels[state]}
              </dt>
              <dd className="mt-2 text-xl font-semibold" data-challenge-count={state}>
                {records === null
                  ? "Loading…"
                  : data.unavailableChallenges === catalog.challenges.length
                    ? "Unavailable"
                    : data.challengeCounts[state]}
              </dd>
            </div>
          ))}
        </dl>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          {data.challenges.map(({ challenge, status, issue, lastEditedAt }) => {
            const lesson = lessonsById.get(challenge.lessonId)
            return (
              <li
                key={challenge.id}
                className={`${panelClass} min-w-0`}
                data-dashboard-challenge={challenge.id}
              >
                <h3 className="text-lg font-semibold">{challenge.title}</h3>
                <p className="mt-3 text-sm font-medium" data-dashboard-status={status}>
                  {status === "loading"
                    ? "Loading local progress…"
                    : lessonChallengeStatusLabels[status]}
                </p>
                {issue ? (
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {issue === "unsupported"
                      ? "Newer saved format. Record left unchanged."
                      : issue === "invalid"
                        ? "Invalid saved record. Record left unchanged."
                        : "Browser storage cannot be read."}
                  </p>
                ) : null}
                {lastEditedAt ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Last edited <time dateTime={lastEditedAt}>{dateLabel(lastEditedAt)}</time>
                  </p>
                ) : null}
                <div className="mt-3 flex flex-col items-start">
                  <Link className={linkClass} href={challenge.href} prefetch={false}>
                    {status === "not-started"
                      ? "Start"
                      : status === "currently-verified"
                        ? "Open"
                        : status === "unavailable" || status === "loading"
                          ? "Open"
                          : "Resume"}{" "}
                    {challenge.title}
                  </Link>
                  {lesson ? (
                    <Link className={linkClass} href={lesson.href} prefetch={false}>
                      Lesson: {lesson.title}
                    </Link>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-labelledby="recent-lessons-heading" className={panelClass}>
        <h2 id="recent-lessons-heading" className="text-2xl font-semibold tracking-tight">
          Recent lesson activity
        </h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Only Start Learning, Mark Complete and Undo Completion record activity. Visits, scrolling
          and mode changes do not.
        </p>
        {activity === null ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading lesson activity…</p>
        ) : !data.lessonsReadable ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Lesson activity is unavailable; no empty history is assumed.
          </p>
        ) : data.recent.length ? (
          <ul className="mt-4 divide-y">
            {data.recent.map((entry) => (
              <li key={entry.lessonId} className="py-3" data-recent-lesson={entry.lessonId}>
                <Link
                  className={linkClass}
                  href={lessonsById.get(entry.lessonId)!.href}
                  prefetch={false}
                >
                  {lessonsById.get(entry.lessonId)!.title}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {entry.status === "completed" ? "Completed" : "Started"} ·{" "}
                  <time dateTime={entry.updatedAt}>{dateLabel(entry.updatedAt)}</time>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">
            No explicit lesson activity yet. Use the controls on a lesson when you choose to start
            or complete it.
          </p>
        )}
        <Link className={`${linkClass} mt-3`} href="/frontend/react" prefetch={false}>
          Explore the React curriculum
        </Link>
      </section>
      <BackupRecovery
        catalog={catalog}
        onProgressChanged={() => {
          refreshLessonActivity()
          refresh()
        }}
      />
    </div>
  )
}
