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
