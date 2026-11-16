"use client"

import * as Dialog from "@radix-ui/react-dialog"
import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { Button } from "@/components/ui/button"
import type { ProgressCatalog } from "@/lib/progress/catalog"
import {
  createBackup,
  parseBackupText,
  readBackupFile,
  MAX_BACKUP_BYTES,
  type BackupImportError,
  type ExportReport,
  type ExportResult,
  type ValidatedBackup,
} from "@/lib/progress/backup"
import {
  previewRestore,
  executeRestore,
  type PreviewError,
  type RestorePreview,
  type RestoreSelection,
  type RestoreResult,
} from "@/lib/progress/restore"
import { browserProgressEnvironment } from "@/lib/storage/local-environment"
import { lessonChallengeStatusLabels } from "@/lib/lab/lesson-progress-summary"

export interface BackupRecoveryToolsProps {
  catalog: ProgressCatalog
  onProgressChanged: () => void
  onClose: () => void
}

const importErrors: Record<BackupImportError, string> = {
  "too-large":
    "This file exceeds the 2 MiB UTF-8 backup limit. Choose a smaller Explain Dev backup.",
  malformed:
    "This file is not valid UTF-8 JSON or could not be read. Choose an unchanged Explain Dev backup.",
  "not-a-backup": "This file is not an Explain Dev progress backup.",
  "unsupported-version":
    "This backup uses a newer format. Use a compatible version of Explain Dev.",
  invalid: "This backup has invalid records or metadata. Nothing was imported.",
  "duplicate-challenge": "This backup repeats a challenge ID. Nothing was imported.",
  "no-restorable-data":
    "This backup has no progress for currently available lessons or challenges.",
}
const previewErrors: Record<PreviewError, string> = {
  "invalid-selection": "The restore selection is invalid. Choose the backup again.",
  "empty-selection": "Select at least one challenge or lesson activity before reviewing.",
  "duplicate-selection": "The restore selection contains duplicates. Choose the backup again.",
  "not-in-backup": "A selected record is not in this backup. Choose the backup again.",
  unavailable: "Local progress could not be read. Check storage permissions before trying again.",
  "unsupported-current": "Selected local data uses a newer format and cannot be replaced here.",
  "recovery-required":
    "Local lesson activity has lost its revision history. It cannot be safely replaced here. Preserve your backup and inspect local progress.",
}
const omissions: Record<string, string> = {
  "not-saved": "not saved",
  cleared: "cleared",
  invalid: "invalid",
  unsupported: "newer format",
  unavailable: "storage unavailable",
}
type Notice = { kind: "success" | "info" | "error" | "recovery"; text: string }

function Feedback({ notice }: { notice: Notice | null }) {
  if (!notice) return null
  return (
    <div
      role={notice.kind === "error" || notice.kind === "recovery" ? "alert" : "status"}
      aria-atomic="true"
      className={
        "mt-4 rounded-lg border p-4 text-sm leading-6 " +
        (notice.kind === "recovery" ? "border-destructive font-medium" : "")
      }
      data-backup-result={notice.kind}
    >
      {notice.text}
      {notice.kind === "recovery" ? (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Stop editing affected challenges.</li>
          <li>Keep the original backup file somewhere safe.</li>
          <li>Refresh and inspect current progress.</li>
          <li>Choose the backup again to revalidate it before another attempt.</li>
        </ul>
      ) : null}
    </div>
  )
}

function ExportOmissions({ report, catalog }: { report: ExportReport; catalog: ProgressCatalog }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6" data-export-omissions="">
      {report.challenges.skipped.map((item) => (
        <li key={item.challengeId}>
          {catalog.challenges.find((c) => c.id === item.challengeId)?.title ?? item.challengeId}
          {" (" + item.challengeId + "): " + omissions[item.reason]}.
        </li>
      ))}
      {report.lessonActivity.status !== "included" ? (
        <li>
          Lesson activity: {omissions[report.lessonActivity.status] ?? report.lessonActivity.status}
          .
        </li>
      ) : null}
      {report.lessonActivity.excludedUnpublished ? (
        <li>
          {report.lessonActivity.excludedUnpublished} unpublished or unknown lesson entries omitted.
        </li>
      ) : null}
    </ul>
  )
}

function ExportProgress({ catalog }: { catalog: ProgressCatalog }) {
  const pending = useRef<Extract<ExportResult, { ok: true }> | null>(null)
  const urls = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const [report, setReport] = useState<ExportReport | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => {
    const resources = urls.current
    return () => {
      pending.current = null
      for (const [url, timer] of resources) {
        clearTimeout(timer)
        URL.revokeObjectURL(url)
      }
      resources.clear()
    }
  }, [])

  function download(result: Extract<ExportResult, { ok: true }>) {
    try {
      if (!parseBackupText(result.json, catalog).ok) {
        setNotice({
          kind: "error",
          text: "Export validation failed. Check this device's date and saved progress, then export again. No file was downloaded or progress changed.",
        })
        return
      }
      const url = URL.createObjectURL(
        new Blob([result.json], { type: "application/json;charset=utf-8" }),
      )
      // Register cleanup before anchor creation/assignment can fail. Retain only the URL.
      urls.current.set(
        url,
        setTimeout(() => {
          URL.revokeObjectURL(url)
          urls.current.delete(url)
        }, 1000),
      )
      const link = document.createElement("a")
      link.href = url
      link.download = "explain-dev-progress-" + result.backup.exportedAt.slice(0, 10) + ".json"
      try {
        document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
      }
      setNotice({
        kind: "success",
        text:
          (result.report.complete ? "Backup" : "Partial backup") +
          " download requested. Check your device's downloads and keep the file safe. Progress was not changed.",
      })
    } catch {
      setNotice({
        kind: "error",
        text: "The backup download could not be started. No progress was changed. Export again when downloads are available.",
      })
    }
  }
  function exportProgress() {
    pending.current = null
    setReport(null)
    setAcknowledged(false)
    setNotice(null)
    try {
      const result = createBackup(browserProgressEnvironment(), catalog)
      if (!result.ok) {
        setReport(result.report)
        setNotice({
          kind: "error",
          text:
            result.error === "too-large"
              ? "The backup would exceed the 2 MiB import limit. No file was downloaded or progress changed."
              : "No readable saved progress is available to export. No file was downloaded. Unreadable records were left unchanged.",
        })
      } else if (!result.report.complete) {
        pending.current = result
        setReport(result.report)
      } else download(result)
    } catch {
      setNotice({
        kind: "error",
        text: "Progress could not be exported. Check browser storage access. No file was downloaded or progress changed.",
      })
    }
  }
  return (
    <section aria-labelledby="export-progress-heading">
      <h3 id="export-progress-heading" className="text-lg font-semibold">
        Export Progress
      </h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Save readable saved challenge drafts and lesson activity as a local JSON file. Unsaved
        editor changes are not included. Theme, preferences and unrelated browser data are excluded.
      </p>
      <Button variant="outline" className="mt-3" onClick={exportProgress}>
        Export Progress
      </Button>
      {report ? (
        <div className="mt-4 rounded-lg border p-4" data-export-report="">
          <p className="font-medium">
            {report.hasData && !report.complete && !notice
              ? "Partial backup — some progress will be omitted."
              : "Export record report"}
          </p>
          <ExportOmissions report={report} catalog={catalog} />
          {report.hasData && !report.complete && !notice ? (
            <>
              <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                  className="size-4 shrink-0 accent-primary"
                />
                I understand this backup is partial and omits the records listed above.
              </label>
              <div className="mt-2 flex flex-wrap gap-3">
                <Button
                  disabled={!acknowledged}
                  onClick={() => {
                    if (!acknowledged || !pending.current) return
                    const result = pending.current
                    pending.current = null
                    setReport(null)
                    setAcknowledged(false)
                    download(result)
                  }}
                >
                  Download Partial Backup
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    pending.current = null
                    setReport(null)
                    setAcknowledged(false)
                    setNotice({
                      kind: "info",
                      text: "Partial download canceled. No progress was changed.",
                    })
                  }}
                >
                  Cancel partial download
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      <Feedback notice={notice} />
    </section>
  )
}

interface ImportSummary {
  exportedAt: string
  challengeIds: string[]
  lessonCount: number
  unknownChallenges: string[]
  unknownLessons: number
  revisionChanges: number
}
const emptySelection = (): RestoreSelection => ({ challengeIds: [], lessonActivity: false })

function restoreNotice(result: RestoreResult, summary: ImportSummary): Notice {
  if (result.status === "restored")
    return {
      kind: "success",
      text:
        "Restored " +
        result.challenges.length +
        " challenge record(s)" +
        (result.lessonActivity ? " and lesson activity." : ". Lesson activity was not selected.") +
        (result.challenges.length
          ? " Current challenge verification was invalidated; valid historical completion was preserved."
          : " Challenge records and their verification were left unchanged.") +
        " Imported drafts were not run." +
        (summary.unknownChallenges.length || summary.unknownLessons
          ? " Skipped " +
            summary.unknownChallenges.length +
            " unknown challenge(s) and " +
            summary.unknownLessons +
            " unknown lesson entries."
          : ""),
    }
  if (result.status === "canceled")
    return { kind: "info", text: "Restore canceled. No progress was changed." }
  if (result.status === "failed")
    return result.recoveryRequired || result.rollback === "failed"
      ? {
          kind: "recovery",
          text: "Recovery required: restoration failed and rollback could not be fully verified. Some local records may have changed. Do not assume your data is intact.",
        }
      : {
          kind: "error",
          text:
            "Restore failed (" +
            (result.reason === "quota"
              ? "storage full"
              : result.reason === "readback-mismatch"
                ? "save verification failed"
                : "storage unavailable") +
            "). Rollback was verified: attempted records were restored to their previous values. This was not a successful restore. Choose the backup again to create a fresh preview.",
        }
  switch (result.reason) {
    case "changed":
      return {
        kind: "error",
        text: "Local progress changed after preview. Nothing was restored. Choose the backup again, review current progress and create a fresh preview.",
      }
    case "locked":
      return {
        kind: "error",
        text: "Another tab holds a progress lock. Nothing was restored. Close any selected challenge editor or wait for the other save, then choose the backup again for a fresh preview.",
      }
    case "locks-unavailable":
      return {
        kind: "error",
        text: "Web Locks are unavailable, so progress cannot be safely restored in this browser. Nothing was restored. No unsafe fallback was used.",
      }
    case "invalid-preview":
      return {
        kind: "error",
        text: "This restore preview is no longer valid. Nothing was restored. Choose the backup again to create a fresh preview.",
      }
    case "unavailable":
      return {
        kind: "recovery",
        text: "The restore result could not be verified because browser storage or coordination became unavailable. Inspect current progress before another attempt; do not assume a successful restore or unchanged data.",
      }
  }
}

function RestoreProgress({
  catalog,
  onProgressChanged,
  onBusyChange,
}: {
  catalog: ProgressCatalog
  onProgressChanged: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const imported = useRef<ValidatedBackup | null>(null)
  const capability = useRef<RestorePreview | null>(null)
  const lifecycle = useRef({ generation: 0, active: true })
  const busyRef = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const reviewButton = useRef<HTMLButtonElement>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [selection, setSelection] = useState<RestoreSelection>(emptySelection)
  const [review, setReview] = useState<RestorePreview | null>(null)
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  useEffect(() => {
    const current = lifecycle.current
    current.active = true
    return () => {
      current.active = false
      current.generation++
      imported.current = null
      capability.current = null
    }
  }, [])

  function discard() {
    lifecycle.current.generation++
    imported.current = null
    capability.current = null
    setSummary(null)
    setSelection(emptySelection())
    setReview(null)
    setConfirmed(false)
    setReading(false)
    if (fileInput.current) fileInput.current.value = ""
  }
  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    if (busyRef.current) return
    const file = event.currentTarget.files?.[0]
    discard()
    setNotice(null)
    if (!file) return
    const token = lifecycle.current.generation
    setReading(true)
    try {
      const result = await readBackupFile(file, catalog)
      if (!lifecycle.current.active || token !== lifecycle.current.generation) return
      if (!result.ok) setNotice({ kind: "error", text: importErrors[result.error] })
      else {
        imported.current = result.backup
        setSummary({
          exportedAt: result.backup.exportedAt,
          challengeIds: result.backup.challenges.map((c) => c.challengeId),
          lessonCount: result.backup.lessonActivity?.length ?? 0,
          unknownChallenges: result.report.unknownChallenges,
          unknownLessons: result.report.unknownLessons,
          revisionChanges: result.backup.challenges.filter((c) => c.revisionChanged).length,
        })
      }
    } catch {
      if (lifecycle.current.active && token === lifecycle.current.generation)
        setNotice({ kind: "error", text: importErrors.malformed })
    } finally {
      if (lifecycle.current.active && token === lifecycle.current.generation) setReading(false)
    }
  }
  function preview() {
    if (!imported.current || busyRef.current) return
    capability.current = null
    setReview(null)
    setConfirmed(false)
    setNotice(null)
    try {
      const result = previewRestore(
        imported.current,
        selection,
        browserProgressEnvironment(),
        catalog,
      )
      if (!result.ok) setNotice({ kind: "error", text: previewErrors[result.error] })
      else {
        capability.current = result.preview
        setReview(result.preview)
      }
    } catch {
      setNotice({ kind: "error", text: previewErrors.unavailable })
    }
  }
  async function restore() {
    if (!confirmed || !review || !summary || !capability.current || busyRef.current) return
    const plan = capability.current
    capability.current = null // Take once, even when missing locks leave an engine capability reusable.
    busyRef.current = true
    setBusy(true)
    onBusyChange(true)
    setNotice(null)
    let result: Notice
    try {
      result = restoreNotice(
        await executeRestore(plan, { confirmed: true }, browserProgressEnvironment()),
        summary,
      )
    } catch {
      result = {
        kind: "recovery",
        text: "The restore result could not be verified. Some local records may have changed. Do not assume your data is intact.",
      }
    }
    if (!lifecycle.current.active) return
    discard()
    setNotice(result)
    busyRef.current = false
    setBusy(false)
    onBusyChange(false)
    // Reread canonical storage even after uncertain failures; never invent success or empty data.
    onProgressChanged()
  }
  function cancel() {
    if (busyRef.current) return
    discard()
    setNotice({ kind: "info", text: "Restore canceled. No progress was changed." })
  }
  return (
    <section
      className="mt-6 border-t pt-6"
      aria-labelledby="restore-progress-heading"
      aria-busy={reading || busy}
    >
      <h3 id="restore-progress-heading" className="text-lg font-semibold">
        Restore Progress
      </h3>
      <p id="backup-file-help" className="mt-2 text-sm leading-6 text-muted-foreground">
        Choose a previously exported Explain Dev JSON file (UTF-8, at most{" "}
        {MAX_BACKUP_BYTES / 1024 / 1024} MiB). Validation and preview do not change progress.
        Imported drafts are never executed.
      </p>
      <label
        htmlFor="progress-backup-file"
        className="mt-3 flex min-h-11 items-center text-sm font-medium"
      >
        Import Backup
      </label>
      <input
        ref={fileInput}
        id="progress-backup-file"
        type="file"
        accept=".json,application/json"
        aria-describedby="backup-file-help"
        disabled={busy}
        onChange={(event) => void chooseFile(event)}
        className="mt-2 block min-h-11 w-full min-w-0 max-w-full rounded-md border p-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-muted file:px-3 file:py-1 file:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {reading ? "Validating backup file…" : busy ? "Restoring selected progress…" : ""}
      </p>
      {reading ? (
        <Button variant="ghost" onClick={cancel}>
          Cancel import
        </Button>
      ) : null}
      {summary ? (
        <div className="mt-4 space-y-3" data-import-preview="">
          <p className="text-sm">
            Backup exported{" "}
            <time dateTime={summary.exportedAt}>
              {new Date(summary.exportedAt).toLocaleString("en")}
            </time>
            .
          </p>
          <p className="text-sm">
            {summary.challengeIds.length} restorable challenge(s); {summary.lessonCount} restorable
            lesson activity entries.
          </p>
          <p className="text-sm leading-6 text-muted-foreground">
            This format does not record whether the original export was complete. The file may be
            partial. Missing and unselected records will not be deleted. Selected challenges replace
            their local records; lesson activity merges by lesson ID.
          </p>
          {summary.unknownChallenges.length || summary.unknownLessons ? (
            <div className="rounded-lg border p-3 text-sm" data-import-skipped="">
              Skipped {summary.unknownChallenges.length} unknown challenge(s) and{" "}
              {summary.unknownLessons} unknown or unpublished lesson entries.
              {summary.unknownChallenges.length ? (
                <ul className="mt-2 list-disc pl-5">
                  {summary.unknownChallenges.map((id) => (
                    <li key={id} className="break-all">
                      {id}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {summary.revisionChanges ? (
            <p className="text-sm">
              {summary.revisionChanges} challenge record(s) were reconciled to current grading
              revisions.
            </p>
          ) : null}
          <fieldset>
            <legend className="text-sm font-medium">Choose progress to restore</legend>
            {summary.challengeIds.map((id) => (
              <label
                key={id}
                className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm"
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={selection.challengeIds.includes(id)}
                  onChange={(event) => {
                    capability.current = null
                    setSelection((current) => ({
                      ...current,
                      challengeIds: event.target.checked
                        ? [...current.challengeIds, id]
                        : current.challengeIds.filter((candidate) => candidate !== id),
                    }))
                  }}
                />
                {catalog.challenges.find((c) => c.id === id)?.title ?? id}
              </label>
            ))}
            {summary.lessonCount > 0 ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={selection.lessonActivity}
                  onChange={(event) => {
                    capability.current = null
                    setSelection((current) => ({
                      ...current,
                      lessonActivity: event.target.checked,
                    }))
                  }}
                />
                Lesson activity ({summary.lessonCount} entries)
              </label>
            ) : null}
          </fieldset>
          <p className="text-sm text-muted-foreground">
            Restoring challenge records invalidates their current verification. Valid historical
            completion may be preserved; imported drafts do not count as passing tests.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              ref={reviewButton}
              disabled={!selection.challengeIds.length && !selection.lessonActivity}
              onClick={preview}
            >
              Review Selected Progress
            </Button>
            <Button variant="ghost" onClick={cancel}>
              Cancel import
            </Button>
          </div>
        </div>
      ) : null}
      <Feedback notice={notice} />
      {!summary && notice && notice.kind !== "success" && notice.kind !== "info" ? (
        <Button variant="outline" className="mt-3" onClick={() => fileInput.current?.click()}>
          Choose Backup Again
        </Button>
      ) : null}
      <Dialog.Root
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open) cancel()
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby="restore-confirmation-description"
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              ;(reviewButton.current ?? fileInput.current)?.focus()
            }}
            onEscapeKeyDown={(event) => {
              if (busyRef.current) event.preventDefault()
            }}
            onPointerDownOutside={(event) => {
              if (busyRef.current) event.preventDefault()
            }}
            className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-background p-5 shadow-xl sm:p-6"
          >
            <Dialog.Title className="text-xl font-semibold">Confirm progress restore</Dialog.Title>
            <Dialog.Description
              id="restore-confirmation-description"
              className="mt-3 text-sm leading-6 text-muted-foreground"
            >
              Review the affected local records.{" "}
              {review?.challenges.length
                ? "Current challenge verification is removed; valid historical completion may remain."
                : "Challenge records and their verification remain unchanged."}{" "}
              Keep the original backup: a browser interruption can leave some records restored and
              others unchanged.
            </Dialog.Description>
            {review ? (
              <>
                <ul className="mt-4 space-y-3 text-sm">
                  {review.challenges.map((challenge) => (
                    <li key={challenge.challengeId} className="rounded-lg border p-3">
                      <p className="font-medium">{challenge.title}</p>
                      <p>
                        Local: {challenge.current.state} —{" "}
                        {lessonChallengeStatusLabels[challenge.current.status]}.
                      </p>
                      <p>
                        Incoming: {lessonChallengeStatusLabels[challenge.incoming.status]}. Local
                        challenge record will be replaced.
                      </p>
                    </li>
                  ))}
                </ul>
                {review.lessonActivity ? (
                  <p className="mt-3 text-sm">
                    Lesson activity: {review.lessonActivity.incoming} incoming entries;{" "}
                    {review.lessonActivity.added} added, {review.lessonActivity.replaced} replaced,{" "}
                    {review.lessonActivity.kept} existing entries kept.
                  </p>
                ) : (
                  <p className="mt-3 text-sm">Lesson activity is not selected.</p>
                )}
                {review.replacesInvalid.length ? (
                  <p
                    className="mt-3 rounded-lg border border-destructive p-3 text-sm"
                    data-invalid-replacement=""
                  >
                    Warning: selected invalid local record(s) will be replaced:{" "}
                    {review.replacesInvalid.join(", ")}. This is an explicit replacement, not
                    automatic repair.
                  </p>
                ) : null}
              </>
            ) : null}
            <p className="mt-3 text-sm text-muted-foreground">
              Missing and unselected records remain unchanged.
            </p>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy}
                className="size-4 shrink-0 accent-primary"
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              I understand and want to restore this selected progress.
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button disabled={!confirmed || busy} onClick={() => void restore()}>
                Restore Selected Progress
              </Button>
              <Button variant="outline" disabled={busy} onClick={cancel}>
                Cancel restore
              </Button>
            </div>
            <p role="status" className="mt-2 text-sm">
              {busy ? "Restoring. Please keep this page open." : ""}
            </p>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  )
}

export function BackupRecoveryTools({
  catalog,
  onProgressChanged,
  onClose,
}: BackupRecoveryToolsProps) {
  const busy = useRef(false)
  const [restoring, setRestoring] = useState(false)
  return (
    <div className="mt-6" data-backup-tools="">
      <ExportProgress catalog={catalog} />
      <RestoreProgress
        catalog={catalog}
        onProgressChanged={onProgressChanged}
        onBusyChange={(value) => {
          busy.current = value
          setRestoring(value)
        }}
      />
      <Button
        className="mt-6"
        variant="ghost"
        disabled={restoring}
        onClick={() => {
          if (!busy.current) onClose()
        }}
      >
        Close backup tools
      </Button>
    </div>
  )
}
