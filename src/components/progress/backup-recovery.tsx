"use client"

import { useEffect, useRef, useState, type ComponentType } from "react"
import { Button } from "@/components/ui/button"
import type { ProgressCatalog } from "@/lib/progress/catalog"
import type { BackupRecoveryToolsProps } from "./backup-recovery-tools"

export function BackupRecovery({
  catalog,
  onProgressChanged,
}: {
  catalog: ProgressCatalog
  onProgressChanged: () => void
}) {
  const [Tools, setTools] = useState<ComponentType<BackupRecoveryToolsProps> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const active = useRef(true)
  const loadingRef = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  async function open() {
    if (loadingRef.current || Tools) return
    loadingRef.current = true
    setLoading(true)
    setError(false)
    try {
      // Import only from an explicit action, never on mount, prefetch or hover.
      const loadedTools = await import("./backup-recovery-tools")
      if (active.current) setTools(() => loadedTools.BackupRecoveryTools)
    } catch {
      if (active.current) setError(true)
    } finally {
      loadingRef.current = false
      if (active.current) setLoading(false)
    }
  }

  return (
    <section aria-labelledby="backup-recovery-heading" className="rounded-xl border p-5 sm:p-6">
      <h2 id="backup-recovery-heading" className="text-2xl font-semibold tracking-tight">
        Backup &amp; Recovery
      </h2>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">
        Progress stays in this browser. Save a JSON backup to your device and keep it somewhere
        safe: clearing browser data may erase progress. There is no account, cloud synchronization
        or automatic backup. Backup files can contain your draft code; they are never uploaded.
      </p>
      <Button
        ref={trigger}
        variant="outline"
        className="mt-4"
        aria-expanded={Boolean(Tools)}
        aria-controls="backup-tools"
        disabled={loading || Boolean(Tools)}
        onClick={() => void open()}
      >
        {loading ? "Loading backup tools…" : error ? "Retry backup tools" : "Manage backups"}
      </Button>
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {loading ? "Loading backup and recovery tools." : ""}
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm">
          Backup tools could not load. Retry when your connection is available. No progress was
          changed.
        </p>
      ) : null}
      <div id="backup-tools">
        {Tools ? (
          <Tools
            catalog={catalog}
            onProgressChanged={onProgressChanged}
            onClose={() => {
              setTools(null)
              // The trigger remains mounted. Restore focus after enabling it.
              requestAnimationFrame(() => trigger.current?.focus())
            }}
          />
        ) : null}
      </div>
    </section>
  )
}
