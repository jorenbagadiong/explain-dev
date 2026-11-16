// Test doubles for local progress modules. Imported only by unit tests.
import type {
  LocalProgressEnvironment,
  LockRequester,
  StorageLike,
} from "@/lib/storage/local-environment"

export class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  readonly writes: string[] = []
  /** Throw on setItem for these keys (once each unless persistent). */
  failSet = new Map<string, { error: Error; persistent?: boolean }>()
  /** Corrupt what getItem returns for these keys once setItem has written them. */
  corruptAfterWrite = new Set<string>()
  private written = new Set<string>()
  failRemove = false
  blocked = false
  getItem(key: string): string | null {
    if (this.blocked) throw new DOMException("Storage disabled", "SecurityError")
    if (this.corruptAfterWrite.has(key) && this.written.has(key)) return "corrupted"
    return this.values.has(key) ? this.values.get(key)! : null
  }
  setItem(key: string, value: string): void {
    if (this.blocked) throw new DOMException("Storage disabled", "SecurityError")
    const failure = this.failSet.get(key)
    if (failure) {
      if (!failure.persistent) this.failSet.delete(key)
      throw failure.error
    }
    this.writes.push(key)
    this.written.add(key)
    this.values.set(key, String(value))
  }
  removeItem(key: string): void {
    if (this.blocked || this.failRemove) throw new DOMException("Storage disabled", "SecurityError")
    this.writes.push(`remove:${key}`)
    this.values.delete(key)
  }
}

/** Matches navigator.locks.request(name, { ifAvailable: true }, callback) semantics. */
export class FakeLocks implements LockRequester {
  readonly held = new Set<string>()
  readonly requested: string[] = []
  async request<T>(
    name: string,
    _options: { ifAvailable: true },
    callback: (lock: unknown) => Promise<T> | T,
  ): Promise<T> {
    this.requested.push(name)
    if (this.held.has(name)) return callback(null)
    this.held.add(name)
    try {
      return await callback({ name })
    } finally {
      this.held.delete(name)
    }
  }
}

export const quotaError = () => new DOMException("Quota exceeded", "QuotaExceededError")

export function memoryEnvironment(
  options: { storage?: MemoryStorage; locks?: FakeLocks | null; now?: string } = {},
) {
  const storage = options.storage ?? new MemoryStorage()
  const locks = options.locks === undefined ? new FakeLocks() : options.locks
  let now = new Date(options.now ?? "2026-11-15T09:00:00.000Z")
  const environment: LocalProgressEnvironment = { storage: () => storage, locks, now: () => now }
  return {
    environment,
    storage,
    locks,
    setNow: (value: string) => {
      now = new Date(value)
    },
  }
}
