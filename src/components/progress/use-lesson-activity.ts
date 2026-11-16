"use client"

import { useSyncExternalStore } from "react"
import {
  readLessonActivity,
  subscribeLessonActivity,
  type LessonActivitySnapshot,
} from "@/lib/storage/lesson-activity"
import { browserProgressEnvironment } from "@/lib/storage/local-environment"

// A read-only view of the canonical store, shared by mounted consumers. No persistence here.
let snapshot: LessonActivitySnapshot | null = null
let identity = "null"
let stop: (() => void) | undefined
const listeners = new Set<() => void>()
const serverSnapshot = () => null
const getSnapshot = () => snapshot

export function refreshLessonActivity() {
  if (typeof window === "undefined") return
  const next = readLessonActivity(browserProgressEnvironment())
  const key = JSON.stringify(next)
  if (key === identity) return
  snapshot = next
  identity = key
  listeners.forEach((changed) => changed())
}

function subscribe(changed: () => void) {
  listeners.add(changed)
  if (listeners.size === 1) {
    stop = subscribeLessonActivity(refreshLessonActivity)
    window.addEventListener("focus", refreshLessonActivity)
    refreshLessonActivity()
  }
  return () => {
    listeners.delete(changed)
    if (!listeners.size) {
      stop?.()
      stop = undefined
      window.removeEventListener("focus", refreshLessonActivity)
      snapshot = null
      identity = "null"
    }
  }
}

export function useLessonActivity() {
  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot)
}
