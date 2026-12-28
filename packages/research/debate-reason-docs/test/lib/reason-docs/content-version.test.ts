import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  contentVersion,
  MAX_BASE_VERSIONS,
  otherVersionMessage,
  otherVersionTitle,
  readBaseVersions,
  replacesUnseenContent,
} from "../../../src/lib/reason-docs/content-version"
import { DocumentSaveQueue, type SendResult } from "../../../src/lib/reason-docs/save-queue"

describe("contentVersion", () => {
  it("is stable, and differs for texts of the same length", () => {
    expect(contentVersion("<p>aff</p>")).toBe(contentVersion("<p>aff</p>"))
    expect(contentVersion("<p>aff</p>")).not.toBe(contentVersion("<p>neg</p>"))
    expect(contentVersion("")).toMatch(/^0:/)
  })

  it("reads half an emoji the way the database stores it, and leaves whole ones alone", () => {
    expect(contentVersion("a\uD83D")).toBe(contentVersion("a\uFFFD"))
    expect(contentVersion("a😀")).not.toBe(contentVersion("a\uFFFD\uFFFD"))
  })
})

describe("readBaseVersions", () => {
  it("keeps the strings, capped, and reads anything else as none sent", () => {
    expect(readBaseVersions({ baseVersions: ["a", 3, "b"] })).toEqual(["a", "b"])
    expect(readBaseVersions({ baseVersions: Array.from({ length: 50 }, String) })).toHaveLength(MAX_BASE_VERSIONS)
    for (const body of [null, {}, { baseVersions: "a" }, { baseVersions: [] }, { baseVersions: [1] }]) {
      expect(readBaseVersions(body)).toBeNull()
    }
  })
})

describe("replacesUnseenContent", () => {
  const base = [contentVersion("old")]
  it("is only true for text the saving device never had", () => {
    expect(replacesUnseenContent("theirs", "mine", base)).toBe(true)
    expect(replacesUnseenContent("old", "mine", base)).toBe(false)
    expect(replacesUnseenContent("mine", "mine", base)).toBe(false)
    expect(replacesUnseenContent("  ", "mine", base)).toBe(false)
    expect(replacesUnseenContent("theirs", "mine", null)).toBe(false)
  })
})

describe("other version wording", () => {
  it("falls back when the file has no name", () => {
    expect(otherVersionTitle(" ")).toBe("Untitled (other version)")
    expect(otherVersionMessage(undefined, "X")).toMatch(/^A file was also changed/)
  })
})

describe("DocumentSaveQueue base versions", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  function makeQueue(results: SendResult[] = []) {
    const bases: (readonly string[] | undefined)[] = []
    const queue = new DocumentSaveQueue({
      delayMs: 10,
      retryDelayMs: 10,
      send: async (_id, _patch, _init, baseVersions) => {
        bases.push(baseVersions)
        return results.shift() ?? { ok: true }
      },
    })
    const save = async (content: string) => {
      queue.queue(1, { content })
      await vi.advanceTimersByTimeAsync(10)
    }
    return { queue, bases, save }
  }
  const v = (...texts: string[]) => texts.map(contentVersion)

  it("starts from the loaded text, then from what it last saved", async () => {
    const { queue, bases, save } = makeQueue()
    queue.startFrom(1, "loaded")
    await save("one")
    queue.startFrom(1, "ignored")
    await save("two")
    expect(bases).toEqual([v("loaded", "one"), v("one", "two")])
  })

  it("keeps a text whose answer was lost, so the next save isn't taken for a conflict", async () => {
    const { queue, bases, save } = makeQueue([{ ok: false, status: 503 }])
    queue.startFrom(1, "loaded")
    await save("one")
    await save("two")
    expect(bases[1]).toEqual(v("loaded", "one", "two"))
  })

  it("keeps the confirmed text when many answers in a row are lost", async () => {
    const { queue, bases, save } = makeQueue(Array.from({ length: 12 }, () => ({ ok: false })))
    queue.startFrom(1, "loaded")
    for (let i = 0; i < 12; i++) await save(`edit ${i}`)
    const last = bases.at(-1)!
    expect(last).toHaveLength(MAX_BASE_VERSIONS)
    expect(last[0]).toBe(contentVersion("loaded"))
    expect(last).toContain(contentVersion("edit 11"))
  })

  it("sends none for a rename, an unknown start, or a forgotten file", async () => {
    const { queue, bases, save } = makeQueue()
    await save("no start")
    queue.startFrom(1, "loaded")
    queue.queue(1, { title: "Renamed" })
    await vi.advanceTimersByTimeAsync(10)
    queue.forgetBase(1)
    await save("after forgetBase")
    queue.startFrom(1, "loaded")
    queue.forgetAllBases()
    await save("after forgetAllBases")
    expect(bases).toEqual([undefined, undefined, undefined, undefined])
  })
})
