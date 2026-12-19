import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { DocumentSaveQueue, isRefusal, type DocumentPatch, type SaveRejection, type SendResult } from "../../../src/lib/reason-docs/save-queue"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("isRefusal", () => {
  it("is true only for statuses a retry cannot change", () => {
    expect([400, 403, 404].every(isRefusal)).toBe(true)
    expect([200, 401, 408, 429, 500, undefined].some(isRefusal)).toBe(false)
  })
})

describe("default sender", () => {
  const respond = (status: number, body?: unknown) =>
    vi.fn(async (_url?: string, _init?: RequestInit) => new Response(body === undefined ? "not json" : JSON.stringify(body), { status }))

  it("PUTs the patch as JSON to the document's URL", async () => {
    const fetchMock = respond(200, {})
    vi.stubGlobal("fetch", fetchMock)
    const onSaved = vi.fn()
    const queue = new DocumentSaveQueue({ delayMs: 10, onSaved })
    queue.queue(7, { title: "T" })
    await vi.advanceTimersByTimeAsync(10)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("/api/doc/documents/7")
    expect(init.method).toBe("PUT")
    expect(JSON.parse(init.body as string)).toEqual({ title: "T" })
    expect(onSaved).toHaveBeenCalledWith(7, { title: "T" })
  })

  it("reports a refusal with the server's trimmed error message", async () => {
    vi.stubGlobal("fetch", respond(400, { error: "  Title too long " }))
    const onRejected = vi.fn()
    const queue = new DocumentSaveQueue({ delayMs: 10, onRejected })
    queue.queue(1, { title: "x" })
    await vi.advanceTimersByTimeAsync(10)
    expect(onRejected).toHaveBeenCalledWith({ id: 1, patch: { title: "x" }, status: 400, error: "Title too long" })
  })

  it("reports a refusal without a message when the body is not JSON or has a blank error", async () => {
    const onRejected = vi.fn()
    vi.stubGlobal("fetch", respond(403))
    const queue = new DocumentSaveQueue({ delayMs: 10, onRejected })
    queue.queue(1, { title: "x" })
    await vi.advanceTimersByTimeAsync(10)
    expect(onRejected).toHaveBeenLastCalledWith({ id: 1, patch: { title: "x" }, status: 403 })

    vi.stubGlobal("fetch", respond(404, { error: "   " }))
    queue.queue(2, { title: "y" })
    await vi.advanceTimersByTimeAsync(10)
    expect(onRejected).toHaveBeenLastCalledWith({ id: 2, patch: { title: "y" }, status: 404 })
  })

  it("retries a server error rather than treating it as a refusal", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValue(new Response("{}", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const onRejected = vi.fn()
    const queue = new DocumentSaveQueue({ delayMs: 10, retryDelayMs: 20, onRejected })
    queue.queue(1, { title: "x" })
    await vi.advanceTimersByTimeAsync(10)
    expect(queue.state().failedIds).toEqual([1])
    await vi.advanceTimersByTimeAsync(20)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(onRejected).not.toHaveBeenCalled()
    expect(queue.state()).toEqual({ pendingIds: [], saving: false, failedIds: [] })
  })
})

describe("flush and cancel", () => {
  const ok = async (): Promise<SendResult> => ({ ok: true })

  it("resolves immediately when nothing is queued for the document", async () => {
    const send = vi.fn(ok)
    const queue = new DocumentSaveQueue({ send })
    await expect(queue.flush(99)).resolves.toBeUndefined()
    expect(send).not.toHaveBeenCalled()
  })

  it("skips the rest of the debounce and passes the init through", async () => {
    const send = vi.fn(async (_id: number, _patch: DocumentPatch, _init: RequestInit) => ({ ok: true }))
    const queue = new DocumentSaveQueue({ delayMs: 1000, send })
    queue.queue(1, { content: "a" })
    await queue.flush(1, { keepalive: true })
    expect(send).toHaveBeenCalledWith(1, { content: "a" }, { keepalive: true })
    await vi.advanceTimersByTimeAsync(2000)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("flushAll sends every waiting document", async () => {
    const send = vi.fn(async (_id: number, _patch: DocumentPatch, _init: RequestInit) => ({ ok: true }))
    const queue = new DocumentSaveQueue({ delayMs: 1000, send })
    queue.queue(1, { content: "a" })
    queue.queue(2, { title: "b" })
    await queue.flushAll({ keepalive: true })
    expect(send.mock.calls.map((call) => call[0]).sort()).toEqual([1, 2])
    expect(queue.state().pendingIds).toEqual([])
  })

  it("cancel drops a queued document and ignores an unknown one", async () => {
    const send = vi.fn(ok)
    const states: number[][] = []
    const queue = new DocumentSaveQueue({ delayMs: 10, send, onStateChange: (state) => states.push(state.pendingIds) })
    queue.cancel(5)
    queue.queue(1, { content: "a" })
    queue.cancel(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(send).not.toHaveBeenCalled()
    expect(states.at(-1)).toEqual([])
  })

  it("a cancel that lands while a write is in flight discards the result", async () => {
    let resolveSend!: (result: SendResult) => void
    const onSaved = vi.fn()
    const queue = new DocumentSaveQueue({
      delayMs: 10,
      onSaved,
      send: () => new Promise<SendResult>((resolve) => (resolveSend = resolve)),
    })
    queue.queue(1, { content: "a" })
    await vi.advanceTimersByTimeAsync(10)
    expect(queue.state().saving).toBe(true)
    queue.cancel(1)
    resolveSend({ ok: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(onSaved).not.toHaveBeenCalled()
    expect(queue.state()).toEqual({ pendingIds: [], saving: false, failedIds: [] })
  })

  it("does not start a second write for a document that is already in flight", async () => {
    let resolveSend!: (result: SendResult) => void
    const send = vi.fn(() => new Promise<SendResult>((resolve) => (resolveSend = resolve)))
    const queue = new DocumentSaveQueue({ delayMs: 10, send })
    queue.queue(1, { content: "a" })
    await vi.advanceTimersByTimeAsync(10)
    const second = queue.flush(1)
    await second
    expect(send).toHaveBeenCalledTimes(1)
    resolveSend({ ok: true })
    await vi.advanceTimersByTimeAsync(0)
  })

  it("treats a throwing sender as a failed attempt and stops after max attempts", async () => {
    const send = vi.fn(async () => {
      throw new Error("network")
    })
    const queue = new DocumentSaveQueue({ delayMs: 10, retryDelayMs: 10, maxAttempts: 2, send })
    queue.queue(1, { content: "a" })
    await vi.advanceTimersByTimeAsync(10)
    await vi.advanceTimersByTimeAsync(10)
    await vi.advanceTimersByTimeAsync(1000)
    expect(send).toHaveBeenCalledTimes(2)
    expect(queue.state()).toEqual({ pendingIds: [1], saving: false, failedIds: [1] })
  })

  it("dispose stops timers but keeps the queued work", async () => {
    const send = vi.fn(ok)
    const queue = new DocumentSaveQueue({ delayMs: 10, send })
    queue.queue(1, { content: "a" })
    queue.dispose()
    await vi.advanceTimersByTimeAsync(100)
    expect(send).not.toHaveBeenCalled()
    expect(queue.state().pendingIds).toEqual([1])
  })

  it("keeps an edit made while a refused write was in flight and sends it", async () => {
    const rejections: SaveRejection[] = []
    const sent: DocumentPatch[] = []
    let first = true
    let release!: () => void
    const queue = new DocumentSaveQueue({
      delayMs: 10,
      onRejected: (rejection) => rejections.push(rejection),
      send: async (_id, patch) => {
        sent.push({ ...patch })
        if (first) {
          first = false
          await new Promise<void>((resolve) => (release = resolve))
          return { ok: false, status: 403, error: "No" }
        }
        return { ok: true }
      },
    })
    queue.queue(1, { content: "old" })
    await vi.advanceTimersByTimeAsync(10)
    queue.queue(1, { content: "newer" })
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(rejections).toEqual([])
    await vi.advanceTimersByTimeAsync(10)
    expect(sent.at(-1)).toEqual({ content: "newer" })
  })

  it("blames only the move on a 400 for a patch that also carries other fields, then resends the rest", async () => {
    const rejections: SaveRejection[] = []
    const sent: DocumentPatch[] = []
    const queue = new DocumentSaveQueue({
      delayMs: 10,
      onRejected: (rejection) => rejections.push(rejection),
      send: async (_id, patch) => {
        sent.push({ ...patch })
        return "parentId" in patch ? { ok: false, status: 400 } : { ok: true }
      },
    })
    queue.queue(1, { title: "New", parentId: 9 })
    await vi.advanceTimersByTimeAsync(10)
    expect(rejections).toEqual([{ id: 1, patch: { parentId: 9 }, status: 400 }])
    expect(sent).toEqual([{ title: "New", parentId: 9 }, { title: "New" }])
  })
})
