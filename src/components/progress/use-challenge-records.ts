"use client"

import { useMemo, useSyncExternalStore } from "react"
import { progressKey } from "@/lib/lab/progress-read"
import type { ProgressCatalog } from "@/lib/progress/catalog"
import { readChallengeRecords, type ChallengeRawRecord } from "@/lib/progress/resume"
import { browserProgressEnvironment } from "@/lib/storage/local-environment"

const serverSnapshot = () => null

function createChallengeRecordStore(catalog: ProgressCatalog) {
  let snapshot: ChallengeRawRecord[] | null = null
  let identity = "null"
  const listeners = new Set<() => void>()
  const keys = new Set(catalog.challenges.map((challenge) => progressKey(challenge.id)))
  const refresh = () => {
    const next = readChallengeRecords(browserProgressEnvironment(), catalog)
    const key = JSON.stringify(next)
    if (key === identity) return
    identity = key
    snapshot = next
    listeners.forEach((changed) => changed())
  }
  const storage = (event: StorageEvent) => {
    if (event.key !== null && !keys.has(event.key)) return
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return
    } catch {
      /* Read the unavailable state. */
    }
    refresh()
  }
  const visible = () => {
    if (document.visibilityState === "visible") refresh()
  }
  return {
    getSnapshot: () => snapshot,
    refresh,
    subscribe(changed: () => void) {
      listeners.add(changed)
      window.addEventListener("storage", storage)
      window.addEventListener("pageshow", refresh)
      window.addEventListener("focus", refresh)
      document.addEventListener("visibilitychange", visible)
      refresh()
      return () => {
        listeners.delete(changed)
        window.removeEventListener("storage", storage)
        window.removeEventListener("pageshow", refresh)
        window.removeEventListener("focus", refresh)
        document.removeEventListener("visibilitychange", visible)
      }
    },
  }
}

export function useChallengeRecords(catalog: ProgressCatalog) {
  const store = useMemo(() => createChallengeRecordStore(catalog), [catalog])
  const records = useSyncExternalStore(store.subscribe, store.getSnapshot, serverSnapshot)
  return { records, refresh: store.refresh }
}
