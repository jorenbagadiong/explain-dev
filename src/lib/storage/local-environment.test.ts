import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { withExclusiveLocks, type LockRequester } from "./local-environment"

// Model storage becoming coherent only at task boundaries. A fulfilled promise
// alone must not let another tab enter between a write and its checkpoint.
const tasks: Array<() => void> = []
class ControlledChannel {
  port1 = { onmessage: () => {}, close: vi.fn() }
  port2 = { postMessage: () => tasks.push(() => this.port1.onmessage()), close: vi.fn() }
}

beforeEach(() => {
  tasks.length = 0
  vi.stubGlobal("MessageChannel", ControlledChannel)
})
afterEach(() => vi.unstubAllGlobals())

async function nextTask() {
  await vi.waitFor(() => expect(tasks.length).toBeGreaterThan(0))
  tasks.shift()!()
}

function locking(events: string[]): LockRequester {
  return {
    async request(_name, _options, callback) {
      events.push("acquired")
      try {
        return await callback({})
      } finally {
        events.push("released")
      }
    },
  }
}

describe("localStorage task checkpoints under native-style locks", () => {
  it("reads on a fresh task and holds the lock until writes can checkpoint", async () => {
    const events: string[] = []
    const result = withExclusiveLocks(locking(events), ["activity"], () => {
      events.push("read/write")
      return "persisted"
    })
    expect(events).toEqual(["acquired"])
    await nextTask()
    await vi.waitFor(() => expect(events).toEqual(["acquired", "read/write"]))
    await nextTask()
    expect(await result).toEqual({ held: true, value: "persisted" })
    expect(events).toEqual(["acquired", "read/write", "released"])
  })

  it("also checkpoints a failed transaction's rollback before releasing locks", async () => {
    const events: string[] = []
    const failure = new Error("rolled back")
    const result = withExclusiveLocks(locking(events), ["activity"], () => {
      events.push("write/rollback")
      throw failure
    })
    const rejected = expect(result).rejects.toBe(failure)
    await nextTask()
    await vi.waitFor(() => expect(events).toEqual(["acquired", "write/rollback"]))
    await nextTask()
    await rejected
    expect(events).toEqual(["acquired", "write/rollback", "released"])
  })

  it("refuses contention without running the transaction or scheduling storage work", async () => {
    const task = vi.fn()
    const locks: LockRequester = { request: async (_name, _options, callback) => callback(null) }
    expect(await withExclusiveLocks(locks, ["activity"], task)).toEqual({
      held: false,
      lockName: "activity",
    })
    expect(task).not.toHaveBeenCalled()
    expect(tasks).toHaveLength(0)
  })
})
