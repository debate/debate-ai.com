/** @vitest-environment jsdom */
/**
 * @fileoverview `createAccountDeleteQueue`: when a delete is recorded, sent,
 * retried by the merge, cancelled, or skipped because nobody is signed in.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createAccountDeleteQueue } from "../../src/account-sync/account-delete-queue"
import { SYNCED_ID_BASELINE_KEY } from "../../src/account-sync/synced-id-baseline"

const KEY = "test:pending"
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "[]")
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const rows = (...ids: string[]) => ids.map((id) => ({ id }))
const idOf = (row: { id: string }) => row.id

beforeEach(() => localStorage.clear())

describe("createAccountDeleteQueue", () => {
  it("only records a delete until the merge finds the account, then sends it and leaves its record out", async () => {
    const send = vi.fn(async (_id: string) => {})
    const queue = createAccountDeleteQueue(KEY, send)
    queue.request(["a"])
    expect(send).not.toHaveBeenCalled()
    expect(stored()).toEqual(["a"])

    expect(queue.applyToMerge(rows("a", "b"), idOf)).toEqual(rows("b"))
    await settle()
    expect(send.mock.calls).toEqual([["a"]])
    expect(stored()).toEqual([])
  })

  it("forgets the ids the account confirmed and keeps the ones that failed for the next page load", async () => {
    const queue = createAccountDeleteQueue(KEY, async (id) => {
      if (id === "bad") throw new Error("503")
    })
    queue.applyToMerge([], idOf)
    queue.request(["ok", "bad"])
    await settle()
    expect(stored()).toEqual(["bad"])

    const send = vi.fn(async (_id: string) => {})
    const nextLoad = createAccountDeleteQueue(KEY, send)
    expect(nextLoad.applyToMerge(rows("bad", "ok"), idOf)).toEqual(rows("ok"))
    await settle()
    expect(send.mock.calls).toEqual([["bad"]])
    expect(stored()).toEqual([])
  })

  it("has an id from its delete until the account confirms it", async () => {
    const queue = createAccountDeleteQueue(KEY, async () => {})
    expect(queue.has("a")).toBe(false)
    queue.request(["a"])
    expect(queue.has("a")).toBe(true)
    queue.applyToMerge(rows("a"), idOf)
    expect(queue.has("a")).toBe(true)
    await settle()
    expect(queue.has("a")).toBe(false)
  })

  it("adopts a record whose delete was cancelled", () => {
    const send = vi.fn(async (_id: string) => {})
    const queue = createAccountDeleteQueue(KEY, send)
    queue.request(["a"])
    queue.cancel("a")
    expect(queue.applyToMerge(rows("a"), idOf)).toEqual(rows("a"))
    expect(send).not.toHaveBeenCalled()
  })

  it("keeps a record saved after its delete, and still deletes one saved before or with no save time", async () => {
    const send = vi.fn(async (_id: string) => {})
    const queue = createAccountDeleteQueue(KEY, send)
    queue.request(["newer", "older", "same", "unstamped"], 100)
    const records = [
      { id: "newer", savedAt: 101 },
      { id: "older", savedAt: 99 },
      { id: "same", savedAt: 100 },
      { id: "unstamped" },
    ]
    const kept = queue.applyToMerge(records, idOf, { savedAtOf: (record: { savedAt?: number }) => record.savedAt })
    expect(kept).toEqual([{ id: "newer", savedAt: 101 }])
    await settle()
    expect(send.mock.calls.map(([id]) => id)).toEqual(["older", "same", "unstamped"])
    expect(stored()).toEqual([])
  })

  it("records and sends nothing once signed out, but keeps earlier deletes for the next sign-in", () => {
    const send = vi.fn(async (_id: string) => {})
    const queue = createAccountDeleteQueue(KEY, send)
    queue.request(["before"])
    queue.markSignedOut()
    queue.request(["after"])
    expect(stored()).toEqual(["before"])
    expect(send).not.toHaveBeenCalled()
  })
})

describe("createAccountDeleteQueue on a browser two people share", () => {
  const fails = async () => {
    throw new Error("503")
  }
  /** A page load's queue; `last` is the account this browser last synced with. */
  const load = (last: string | null, send: (id: string) => Promise<unknown>) =>
    createAccountDeleteQueue(KEY, send, () => last)

  /** Alex deletes `r1`, and the account never confirms it. */
  async function alexFailsToDelete() {
    const queue = load("alex", fails)
    queue.applyToMerge(rows("r1"), idOf, { accountId: "alex" })
    queue.request(["r1"])
    await settle()
    expect(stored()).toEqual([{ id: "r1", accountId: "alex" }])
  }

  it("never deletes another account's record with the same id, and retries on the first account's return", async () => {
    await alexFailsToDelete()
    const send = vi.fn(async (_id: string) => {})
    expect(load("alex", send).applyToMerge(rows("r1"), idOf, { accountId: "blair" })).toEqual(rows("r1"))
    await settle()
    expect(send).not.toHaveBeenCalled()

    expect(load("blair", send).applyToMerge(rows("r1"), idOf, { accountId: "alex" })).toEqual([])
    await settle()
    expect(send.mock.calls).toEqual([["r1"]])
    expect(stored()).toEqual([])
  })

  it("keeps the first account's delete when the second deletes or saves the same id", async () => {
    await alexFailsToDelete()
    const queue = load("alex", async () => {})
    queue.applyToMerge(rows("r1"), idOf, { accountId: "blair" })
    queue.request(["r1"])
    await settle()
    expect(stored()).toEqual([{ id: "r1", accountId: "alex" }])
    queue.cancel("r1")
    expect(stored()).toEqual([{ id: "r1", accountId: "alex" }])
  })

  it("files a delete made before a failed merge under the last account", async () => {
    load("alex", fails).request(["r1"])
    const send = vi.fn(async (_id: string) => {})
    expect(load("alex", send).applyToMerge(rows("r1"), idOf, { accountId: "blair" })).toEqual(rows("r1"))
    expect(send).not.toHaveBeenCalled()
  })

  it("moves a delete made before the merge to the account the merge finds", async () => {
    const queue = load("alex", fails)
    queue.request(["r1"], 5)
    expect(queue.applyToMerge(rows("r1"), idOf, { accountId: "blair" })).toEqual([])
    await settle()
    expect(stored()).toEqual([{ id: "r1", deletedAt: 5, accountId: "blair" }])
  })

  it("gives ids stored without an account to the first one that merges", async () => {
    localStorage.setItem(KEY, JSON.stringify(["r1"]))
    load(null, fails).applyToMerge([], idOf, { accountId: "alex" })
    await settle()
    expect(stored()).toEqual([{ id: "r1", accountId: "alex" }])
  })

  it("leaves a listed record out without deleting it when the answer names no account", async () => {
    await alexFailsToDelete()
    const send = vi.fn(async (_id: string) => {})
    const queue = load("alex", send)
    expect(queue.applyToMerge(rows("r1", "r2"), idOf, { accountId: null })).toEqual(rows("r2"))
    await settle()
    expect(send).not.toHaveBeenCalled()
    // Saved again by someone unknown: a later merge must not delete it.
    queue.cancel("r1")
    expect(stored()).toEqual([])
  })

  it("doesn't let another account's newer copy drop the first account's delete", async () => {
    load("alex", fails).request(["r1"], 100)
    const newer = [{ id: "r1", savedAt: 200 }]
    const savedAtOf = (record: { savedAt: number }) => record.savedAt
    expect(load("alex", fails).applyToMerge(newer, idOf, { savedAtOf, accountId: "blair" })).toEqual(newer)
    expect(stored()).toEqual([{ id: "r1", deletedAt: 100, accountId: "alex" }])
  })
})

describe("createAccountDeleteQueue failures", () => {
  it("reports a failed delete until a retry gets through", async () => {
    let online = false
    const send = vi.fn(async (_id: string) => {
      if (!online) throw new Error("503")
    })
    const queue = createAccountDeleteQueue(KEY, send)
    const listener = vi.fn()
    queue.failures.subscribe(listener)
    queue.applyToMerge([], idOf)
    queue.request(["a", "b"])
    await settle()
    expect(queue.failures.count()).toBe(2)
    expect(listener).toHaveBeenCalledTimes(2)

    queue.failures.retry()
    expect(queue.failures.count()).toBe(0)
    await settle()
    expect(queue.failures.count()).toBe(2)

    online = true
    queue.failures.retry()
    await settle()
    expect(queue.failures.count()).toBe(0)
    expect(stored()).toEqual([])
    expect(send).toHaveBeenCalledTimes(6)
  })

  it("reports a delete the merge sent again, and nothing that was only recorded", async () => {
    const queue = createAccountDeleteQueue(KEY, () => Promise.reject(new Error("503")))
    queue.request(["a"])
    await settle()
    expect(queue.failures.count()).toBe(0)
    queue.applyToMerge(rows("a"), idOf)
    await settle()
    expect(queue.failures.count()).toBe(1)
  })

  it("keeps a dismissed delete pending, and doesn't retry it from the page", async () => {
    const send = vi.fn((_id: string) => Promise.reject(new Error("503")))
    const queue = createAccountDeleteQueue(KEY, send)
    queue.applyToMerge([], idOf)
    queue.request(["a"])
    await settle()
    queue.failures.dismiss()
    expect(queue.failures.count()).toBe(0)
    expect(stored()).toEqual(["a"])
    queue.failures.retry()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("stops reporting a record saved again, even when its delete fails afterwards", async () => {
    let reject: (error: Error) => void = () => {}
    const queue = createAccountDeleteQueue(KEY, () => new Promise((_resolve, no) => (reject = no)))
    queue.applyToMerge([], idOf)
    queue.request(["a"])
    reject(new Error("503"))
    await settle()
    expect(queue.failures.count()).toBe(1)
    queue.cancel("a")
    expect(queue.failures.count()).toBe(0)

    queue.request(["a"])
    queue.cancel("a")
    reject(new Error("503"))
    await settle()
    expect(queue.failures.count()).toBe(0)
  })

  it("doesn't resend one another tab has got through since", async () => {
    const send = vi.fn((_id: string) => Promise.reject(new Error("503")))
    const queue = createAccountDeleteQueue(KEY, send)
    queue.applyToMerge([], idOf)
    queue.request(["a"])
    await settle()
    localStorage.removeItem(KEY)
    queue.failures.retry()
    await settle()
    expect(send).toHaveBeenCalledTimes(1)
    expect(queue.failures.count()).toBe(0)
  })

  it("retries only this account's delete when two accounts have one for the same id", async () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: "a", accountId: "sam" }]))
    let online = false
    const queue = createAccountDeleteQueue(KEY, async () => {
      if (!online) throw new Error("503")
    })
    queue.applyToMerge([], idOf, { accountId: "alex" })
    queue.request(["a"])
    await settle()
    expect(queue.failures.count()).toBe(1)
    online = true
    queue.failures.retry()
    await settle()
    expect(stored()).toEqual([{ id: "a", accountId: "sam" }])
  })
})

describe("createAccountDeleteQueue when the account can't be loaded", () => {
  const syncedWith = (accountId: string) =>
    localStorage.setItem(SYNCED_ID_BASELINE_KEY, JSON.stringify({ accountId, collections: {} }))

  function failedLoad(send: (id: string) => Promise<void>, lastAccountId?: () => string | null) {
    const queue = createAccountDeleteQueue(KEY, send, lastAccountId)
    const reload = vi.fn()
    queue.onReload(reload)
    return { queue, reload }
  }

  it("reports deletes made before and after, and a retry reloads instead of sending them", async () => {
    syncedWith("alex")
    const send = vi.fn(async (_id: string) => {})
    const { queue, reload } = failedLoad(send)
    queue.request(["before"])
    expect(queue.failures.count()).toBe(0)
    queue.markLoadFailed()
    queue.request(["after"])
    expect(queue.failures.count()).toBe(2)

    queue.failures.retry()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(queue.failures.count()).toBe(0)
    expect(send).not.toHaveBeenCalled()

    queue.markLoadFailed()
    expect(queue.failures.count()).toBe(2)

    queue.failures.retry()
    expect(queue.applyToMerge(rows("before", "after", "other"), idOf)).toEqual(rows("other"))
    await settle()
    expect(send.mock.calls).toEqual([["before"], ["after"]])
    expect(queue.failures.count()).toBe(0)
    expect(stored()).toEqual([])
  })

  it("sends a delete that fails after the reload straight to the account on the next retry", async () => {
    syncedWith("alex")
    const send = vi.fn(async (_id: string) => {}).mockRejectedValueOnce(new Error("503"))
    const { queue, reload } = failedLoad(send)
    queue.markLoadFailed()
    queue.request(["a"])
    queue.failures.retry()
    queue.applyToMerge(rows("a"), idOf)
    await settle()
    expect(queue.failures.count()).toBe(1)
    queue.failures.retry()
    await settle()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(send.mock.calls).toEqual([["a"], ["a"]])
    expect(stored()).toEqual([])
  })

  it("keeps reporting them when the reload finds the login expired", () => {
    syncedWith("alex")
    const { queue, reload } = failedLoad(async () => {})
    queue.markLoadFailed()
    queue.request(["a"])
    queue.failures.retry()
    queue.markSignedOut()
    expect(queue.failures.count()).toBe(1)
    queue.failures.retry()
    expect(reload).toHaveBeenCalledTimes(2)
    expect(stored()).toEqual(["a"])
  })

  it("doesn't bring back dismissed or saved-again ones when a later retry fails too", () => {
    syncedWith("alex")
    const { queue } = failedLoad(async () => {})
    queue.markLoadFailed()
    queue.request(["dismissed"])
    queue.failures.dismiss()
    queue.request(["saved", "deleted"])
    queue.cancel("saved")
    expect(queue.failures.count()).toBe(1)
    queue.failures.retry()
    queue.markLoadFailed()
    expect(queue.failures.count()).toBe(1)
    expect(stored()).toEqual(["dismissed", "deleted"])
  })

  it("reports nothing in a browser that never synced, but keeps the delete", () => {
    const { queue } = failedLoad(async () => {})
    queue.request(["before"])
    queue.markLoadFailed()
    queue.request(["after"])
    expect(queue.failures.count()).toBe(0)
    expect(stored()).toEqual(["before", "after"])
  })

  it("doesn't delete the record of someone who signed in before the retry", async () => {
    syncedWith("alex")
    const send = vi.fn(async (_id: string) => {})
    const { queue } = failedLoad(send, () => "alex")
    queue.request(["before"])
    queue.markLoadFailed()
    queue.request(["after"])
    queue.failures.retry()
    expect(queue.applyToMerge(rows("before", "after"), idOf, { accountId: "blair" })).toEqual(rows("before", "after"))
    await settle()
    expect(send).not.toHaveBeenCalled()
    expect(stored()).toEqual([
      { id: "before", accountId: "alex" },
      { id: "after", accountId: "alex" },
    ])
  })

  it("stops calling a listener that unsubscribed, and ignores a merge that broke after the load", () => {
    syncedWith("alex")
    const { queue, reload } = failedLoad(async () => {})
    const gone = vi.fn()
    queue.onReload(gone)()
    queue.markLoadFailed()
    queue.request(["a"])
    queue.failures.retry()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(gone).not.toHaveBeenCalled()
    queue.applyToMerge([], idOf)
    queue.markLoadFailed()
    expect(queue.failures.count()).toBe(0)
  })
})
