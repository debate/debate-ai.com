import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import {
  createFailedMessage,
  deleteDocumentTree,
  deleteFailedMessage,
  fileActionResult,
  requestDocumentDelete,
  type FileActionResult,
} from "../../../src/lib/reason-docs/file-action-failure"

afterEach(() => vi.unstubAllGlobals())

const TREE = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 2 },
  { id: 4, parentId: 1 },
  { id: 9, parentId: null },
]

describe("deleteDocumentTree", () => {
  it("deletes contents before their folder and leaves other files alone", async () => {
    const order: number[] = []
    const outcome = await deleteDocumentTree(TREE, 1, async (id) => {
      order.push(id)
      return { ok: true, status: 200 }
    })
    expect([...order].sort()).toEqual([1, 2, 3, 4])
    expect(order.indexOf(3)).toBeLessThan(order.indexOf(2))
    expect(order.at(-1)).toBe(1)
    expect(outcome).toEqual({ deleted: [1, 2, 4, 3], kept: [], failure: null })
  })

  it("keeps the folders above a file that wasn't deleted", async () => {
    const asked: number[] = []
    const outcome = await deleteDocumentTree(TREE, 1, async (id): Promise<FileActionResult> => {
      asked.push(id)
      return id === 3 ? { ok: false, status: 503 } : { ok: true, status: 200 }
    })
    expect([...asked].sort()).toEqual([3, 4])
    expect(outcome).toEqual({ deleted: [4], kept: [1, 2, 3], failure: { ok: false, status: 503 } })
  })

  it("asks once per file on a cycle already in the data", async () => {
    const remove = vi.fn(async () => ({ ok: true, status: 200 }))
    const outcome = await deleteDocumentTree([{ id: 1, parentId: 2 }, { id: 2, parentId: 1 }], 1, remove)
    expect(remove).toHaveBeenCalledTimes(2)
    expect(outcome.deleted).toEqual([1, 2])
  })
})

describe("requestDocumentDelete", () => {
  it("counts a file that is already gone as deleted", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })))
    expect(await requestDocumentDelete(1)).toEqual({ ok: true, status: 404 })
  })

  it("reports no answer without throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))))
    expect(await requestDocumentDelete(1)).toEqual({ ok: false })
  })
})

describe("messages", () => {
  it("reads the server's reason, and survives a body that isn't JSON", async () => {
    expect(await fileActionResult(new Response('{"error":" Too many files "}', { status: 429 }))).toEqual({
      ok: false,
      status: 429,
      error: "Too many files",
    })
    expect(await fileActionResult(new Response("<html>", { status: 502 }))).toEqual({ ok: false, status: 502 })
  })

  it("says what happened to a delete", () => {
    expect(deleteFailedMessage("Case", { deleted: [], failure: { ok: false } })).toBe(
      "We couldn't confirm that \u201cCase\u201d was deleted. Check your connection and try again.",
    )
    expect(deleteFailedMessage("Case", { deleted: [], failure: { ok: false, status: 403, error: "Unauthorized" } })).toBe(
      "\u201cCase\u201d wasn't deleted. It isn't yours to change.",
    )
    expect(deleteFailedMessage(" ", { deleted: [4], failure: { ok: false, status: 503, error: "busy" } })).toBe(
      "Only part of the file was deleted. The server couldn't do it just now. Try again in a moment.",
    )
  })

  it("says why a file or folder wasn't created", () => {
    expect(createFailedMessage(false, { ok: false })).toBe("The new file wasn't created. Check your connection and try again.")
    expect(createFailedMessage(true, { ok: false, status: 400, error: "That folder no longer exists" })).toBe(
      "The new folder wasn't created. That folder no longer exists.",
    )
  })
})
