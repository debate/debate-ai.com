/**
 * @fileoverview Tests for `account-sync/failed-account-deletes.ts` — the list
 * behind the "couldn't be deleted from your account" notices.
 */

import { describe, expect, it, vi } from "vite-plus/test"

import { createFailedAccountDeletes } from "../../src/account-sync/failed-account-deletes"

describe("createFailedAccountDeletes", () => {
  it("counts each id once and tells subscribers only about real changes", () => {
    const failed = createFailedAccountDeletes()
    const listener = vi.fn()
    failed.subscribe(listener)

    failed.add("a")
    failed.add("a")
    failed.add("b")
    expect(failed.count()).toBe(2)
    expect(listener).toHaveBeenCalledTimes(2)

    failed.delete("missing")
    expect(listener).toHaveBeenCalledTimes(2)
    failed.delete("a")
    expect(failed.count()).toBe(1)
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it("hands back the reported ids when cleared, and is silent when already empty", () => {
    const failed = createFailedAccountDeletes()
    const listener = vi.fn()
    failed.add("a")
    failed.add("b")
    failed.subscribe(listener)

    expect(failed.clear()).toEqual(["a", "b"])
    expect(failed.count()).toBe(0)
    expect(failed.clear()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("stops calling an unsubscribed listener, and keeps lists separate", () => {
    const failed = createFailedAccountDeletes()
    const other = createFailedAccountDeletes()
    const listener = vi.fn()
    const unsubscribe = failed.subscribe(listener)
    unsubscribe()
    failed.add("a")
    expect(listener).not.toHaveBeenCalled()
    expect(other.count()).toBe(0)
  })
})
