/** @vitest-environment jsdom */
/**
 * @fileoverview `createPendingAccountDeletes`: the persisted ids awaiting an
 * account delete, shared between tabs, with a memory fallback.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { MAX_PENDING_ACCOUNT_DELETES, createPendingAccountDeletes } from "../../src/account-sync/pending-account-deletes"

const KEY = "test:pending"
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null")

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe("createPendingAccountDeletes", () => {
  it("persists unique ids for a later page load and removes the key once empty", () => {
    createPendingAccountDeletes(KEY).add(["a", "b", "a"])
    const later = createPendingAccountDeletes(KEY)
    expect(later.values()).toEqual(["a", "b"])
    later.delete("a")
    expect(later.has("a")).toBe(false)
    later.delete("b")
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("doesn't write back an id another tab already confirmed", () => {
    const tabA = createPendingAccountDeletes(KEY)
    const tabB = createPendingAccountDeletes(KEY)
    tabA.add(["a"])
    tabB.add(["b"])
    tabA.delete("a")
    tabB.add(["c"])
    expect(stored()).toEqual(["b", "c"])
  })

  it("ignores malformed stored values", () => {
    for (const raw of ["{not json", '{"a":1}', "null"]) {
      localStorage.setItem(KEY, raw)
      expect(createPendingAccountDeletes(KEY).values()).toEqual([])
    }
    localStorage.setItem(KEY, JSON.stringify(["a", 1, null, " ", "a"]))
    expect(createPendingAccountDeletes(KEY).values()).toEqual(["a"])
  })

  it("keeps a recorded deletion time, next to ids stored without one", () => {
    localStorage.setItem(KEY, JSON.stringify(["plain", { id: "bad-time", deletedAt: "x" }, { deletedAt: 5 }]))
    const pending = createPendingAccountDeletes(KEY)
    pending.add(["timed"], 100)
    pending.add(["timed"])
    expect(stored()).toEqual(["plain", "bad-time", { id: "timed", deletedAt: 100 }])
    const later = createPendingAccountDeletes(KEY)
    expect(later.values()).toEqual(["plain", "bad-time", "timed"])
    expect(later.entries()).toEqual([{ id: "plain" }, { id: "bad-time" }, { id: "timed", deletedAt: 100 }])
    later.add(["timed"], 200)
    expect(later.entries().at(-1)).toEqual({ id: "timed", deletedAt: 200 })
  })

  it("lists one id once per account, and forgets it for one account or for all", () => {
    const pending = createPendingAccountDeletes(KEY)
    pending.add(["r1"], 5, "alex")
    pending.add(["r1"], undefined, "blair")
    pending.add(["r1"])
    expect(stored()).toEqual([{ id: "r1", deletedAt: 5, accountId: "alex" }, { id: "r1", accountId: "blair" }, "r1"])
    expect(createPendingAccountDeletes(KEY).values()).toEqual(["r1"])

    pending.delete("r1", null)
    expect(pending.entries().map((entry) => entry.accountId)).toEqual(["alex", "blair"])
    pending.delete("r1", "alex")
    expect(pending.entries()).toEqual([{ id: "r1", accountId: "blair" }])
    pending.add(["r1"], 7, "alex")
    pending.delete("r1")
    expect(pending.has("r1")).toBe(false)
  })

  it("keeps only the newest ids past the cap", () => {
    const pending = createPendingAccountDeletes(KEY)
    pending.add(Array.from({ length: MAX_PENDING_ACCOUNT_DELETES + 2 }, (_, i) => `id${i}`))
    expect(pending.values()).toHaveLength(MAX_PENDING_ACCOUNT_DELETES)
    expect(pending.values()[0]).toBe("id2")
  })

  it("works from memory when storage refuses writes", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError")
    })
    const pending = createPendingAccountDeletes(KEY)
    pending.add(["a", "b"])
    pending.delete("a")
    expect(pending.values()).toEqual(["b"])
  })
})
