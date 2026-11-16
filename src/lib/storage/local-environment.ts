// Injectable browser storage and lock access for local progress operations.
// Nothing here runs during import or SSR; callers construct the browser environment on the client.

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

/** The subset of the Web Locks API these modules use (always with ifAvailable). */
export interface LockRequester {
  request<T>(
    name: string,
    options: { ifAvailable: true },
    callback: (lock: unknown) => Promise<T> | T,
  ): Promise<T>
}

export interface LocalProgressEnvironment {
  /** A function so that a throwing `window.localStorage` getter is caught by the caller. */
  storage: () => StorageLike
  /** `null` when Web Locks are unavailable: writers must refuse rather than write unprotected. */
  locks: LockRequester | null
  now: () => Date
}

/** Client-only. Call from an effect or event handler, never during render or SSR. */
export function browserProgressEnvironment(): LocalProgressEnvironment {
  const locks =
    typeof navigator !== "undefined" && navigator.locks
      ? (navigator.locks as unknown as LockRequester)
      : null
  return { storage: () => window.localStorage, locks, now: () => new Date() }
}

/** Finish the current task while retaining the lock. Firefox can keep a
 * localStorage snapshot until the task ends, independently of Web Lock delivery.
 * A microtask (Promise.resolve) does not checkpoint that snapshot.
 */
function storageTaskBoundary(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      channel.port2.close()
      resolve()
    }
    channel.port2.postMessage(null)
  })
}

export type LockOutcome<T> = { held: true; value: T } | { held: false; lockName: string }

/**
 * Acquires every named lock without waiting, in sorted order, then runs `task` while all are held.
 * If any lock is already held elsewhere, `task` never runs and every acquired lock is released.
 */
export async function withExclusiveLocks<T>(
  locks: LockRequester,
  names: readonly string[],
  task: () => Promise<T> | T,
): Promise<LockOutcome<T>> {
  const ordered = [...new Set(names)].sort()
  const step = async (index: number): Promise<LockOutcome<T>> => {
    if (index === ordered.length) {
      if (!ordered.length) return { held: true, value: await task() }
      // Read on a fresh task, then checkpoint writes/rollback before releasing
      // any lock. Revision checks still reject stale callers; no unlocked retry.
      await storageTaskBoundary()
      try {
        return { held: true, value: await task() }
      } finally {
        await storageTaskBoundary()
      }
    }
    return locks.request(ordered[index], { ifAvailable: true }, (lock) =>
      lock ? step(index + 1) : { held: false, lockName: ordered[index] },
    )
  }
  return step(0)
}

export function isQuotaError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")
  )
}
