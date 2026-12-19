// @vitest-environment jsdom
/**
 * @fileoverview `useSpeechWordStats` and `fetchLinkedDocumentHtml`: word counts
 * come from the flow's own speech doc until a linked editor document loads,
 * errors surface from the doc fetch, and spoken counts follow the recorder
 * store. `fetch` is stubbed; the speech-doc link and spoken-word stores are
 * the real localStorage-backed ones.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { act } from "react"
import { appendSpokenSegment } from "@debate-ai/timer/src/recorder/spoken-words-store"
import { fetchLinkedDocumentHtml, useSpeechWordStats } from "../src/hooks/useSpeechWordStats"
import { clearSpeechDocLink, setSpeechDocLink } from "../src/state/speechDocLinks"
import type { Flow } from "../src/types/flow"
import { cleanup, flush, renderHook, run } from "./dom-helpers"

const flow = (speechDocs: Record<string, string> = {}, extra: Partial<Flow> = {}) =>
  ({ id: "f1", speechDocs, ...extra }) as unknown as Flow

function stubDocs(docs: Record<number, { status?: number; body?: unknown }>) {
  const fetchMock = vi.fn(async (url: string) => {
    const id = Number(String(url).split("/").pop())
    const doc = docs[id]
    if (!doc) return new Response("nope", { status: 404 })
    return new Response(JSON.stringify(doc.body ?? {}), { status: doc.status ?? 200 })
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("fetchLinkedDocumentHtml", () => {
  it("returns the stored html and title", async () => {
    stubDocs({ 7: { body: { title: "My 1AC", content: "<p>hi there</p>", format: "html" } } })
    await expect(fetchLinkedDocumentHtml(7)).resolves.toEqual({ html: "<p>hi there</p>", title: "My 1AC" })
  })

  it("returns an empty string for a document with no content", async () => {
    stubDocs({ 8: { body: { title: "Blank", content: null } } })
    await expect(fetchLinkedDocumentHtml(8)).resolves.toEqual({ html: "", title: "Blank" })
  })

  it("throws a descriptive error when the document cannot be loaded", async () => {
    stubDocs({})
    await expect(fetchLinkedDocumentHtml(9)).rejects.toThrow("Linked document 9 could not be loaded (404).")
  })
})

describe("useSpeechWordStats", () => {
  it("counts the flow's own speech doc when nothing is linked", async () => {
    const hook = await renderHook(() =>
      useSpeechWordStats(flow({ "1AC": "<h1>Value</h1><p>one two three four</p>" }), "1AC"),
    )
    const r = hook.result.current
    expect(r.link).toBeNull()
    expect(r.sourceLabel).toBe("Flow speech doc")
    expect(r.error).toBeNull()
    expect(r.stats.total).toBeGreaterThanOrEqual(5)
    expect(r.signposts.map((s) => s.text)).toContain("Value")
    expect(r.spoken).toBe(0)
  })

  it("yields empty stats for a missing flow or speech", async () => {
    const hook = await renderHook(() => useSpeechWordStats(null, "1AC"))
    expect(hook.result.current.stats.total).toBe(0)
    expect(hook.result.current.signposts).toEqual([])
    expect(hook.result.current.link).toBeNull()
  })

  it("loads a linked document, preferring it over the flow's doc, and labels it by title", async () => {
    const fetchMock = stubDocs({
      12: { body: { title: "Linked Case", content: "<h2>Plan</h2><p>alpha beta gamma delta epsilon zeta</p>", format: "html" } },
    })
    const f = flow({ "1AC": "<p>flow only</p>" })
    setSpeechDocLink("flow-f1", "1AC", { id: 12, title: "Old title" })
    const hook = await renderHook(() => useSpeechWordStats(f, "1AC"))
    expect(hook.result.current.link?.docId).toBe(12)
    await flush(8)
    const r = hook.result.current
    expect(fetchMock).toHaveBeenCalledWith("/api/doc/documents/12")
    expect(r.sourceLabel).toBe("Linked Case")
    expect(r.stats.total).toBeGreaterThanOrEqual(7)
    expect(r.signposts.map((s) => s.text)).toContain("Plan")
  })

  it("surfaces a fetch failure as an error message", async () => {
    stubDocs({})
    setSpeechDocLink("flow-f1", "1AC", { id: 99, title: "Gone" })
    const hook = await renderHook(() => useSpeechWordStats(flow(), "1AC"))
    await flush(8)
    expect(hook.result.current.error).toBe("Linked document 99 could not be loaded (404).")
  })

  it("reacts to the link being cleared and set while mounted", async () => {
    stubDocs({ 3: { body: { title: "T", content: "<p>one two</p>", format: "html" } } })
    const f = flow({ "1AC": "<p>a b c</p>" })
    const hook = await renderHook(() => useSpeechWordStats(f, "1AC"))
    expect(hook.result.current.link).toBeNull()
    await run(() => setSpeechDocLink("flow-f1", "1AC", { id: 3, title: "T" }))
    await flush(8)
    expect(hook.result.current.link?.docId).toBe(3)
    await run(() => clearSpeechDocLink("flow-f1", "1AC"))
    await flush(4)
    expect(hook.result.current.link).toBeNull()
    expect(hook.result.current.sourceLabel).toBe("Flow speech doc")
  })

  it("refreshes the link when another tab writes the links key", async () => {
    stubDocs({ 4: { body: { title: "T4", content: "<p>x</p>", format: "html" } } })
    const hook = await renderHook(() => useSpeechWordStats(flow(), "1AC"))
    localStorage.setItem(
      "speechDocLinks",
      JSON.stringify([{ id: "flow-f1:1AC", docId: 4, title: "T4", linkedAt: 1 }]),
    )
    await run(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }))
    })
    expect(hook.result.current.link).toBeNull()
    await run(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "speechDocLinks" }))
    })
    expect(hook.result.current.link?.docId).toBe(4)
  })

  it("tracks the spoken word count from the recorder store", async () => {
    const hook = await renderHook(() => useSpeechWordStats(flow(), "1AC"))
    expect(hook.result.current.spoken).toBe(0)
    await run(() => {
      appendSpokenSegment("1AC", "we value justice above all")
    })
    expect(hook.result.current.spoken).toBe(5)
  })

  it("re-fetches a linked doc on an interval only when live", async () => {
    vi.useFakeTimers()
    const fetchMock = stubDocs({ 5: { body: { title: "T", content: "<p>x</p>", format: "html" } } })
    setSpeechDocLink("flow-f1", "1AC", { id: 5, title: "T" })
    const f = flow()
    const hook = await renderHook(() => useSpeechWordStats(f, "1AC", { live: true }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    const initial = fetchMock.mock.calls.length
    expect(initial).toBeGreaterThanOrEqual(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(fetchMock.mock.calls.length).toBe(initial + 1)
    hook.unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(fetchMock.mock.calls.length).toBe(initial + 1)
  })

  it("does not poll when not live", async () => {
    vi.useFakeTimers()
    const fetchMock = stubDocs({ 6: { body: { title: "T", content: "<p>x</p>", format: "html" } } })
    setSpeechDocLink("flow-f1", "1AC", { id: 6, title: "T" })
    const f = flow()
    await renderHook(() => useSpeechWordStats(f, "1AC"))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    const initial = fetchMock.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })
    expect(fetchMock.mock.calls.length).toBe(initial)
  })
})
