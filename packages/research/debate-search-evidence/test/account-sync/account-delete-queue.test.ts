/** @vitest-environment jsdom */
/**
 * @fileoverview `createAccountDeleteQueue`: when a delete is recorded, sent,
 * retried by the merge, cancelled, or skipped because nobody is signed in.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createAccountDeleteQueue } from "../../src/account-sync/account-delete-queue"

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
