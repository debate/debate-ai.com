/**
 * @fileoverview The vs-bot client against a host that answers `503 busy`
 * because it couldn't look up the session: it waits and sends the request
 * again, and only a judge request asks to go ahead unsaved at the end.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { concedeDebate, createDebate, judgeDebate, prepareCase, saveRoundTranscript } from "../src/client"

const fetchMock = vi.fn()
const busy = (retryAfter: string | null = "5") =>
  new Response(JSON.stringify({ error: "The server is busy.", busy: true }), {
    status: 503,
    headers: retryAfter === null ? {} : { "Retry-After": retryAfter },
  })
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body))

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("vs-bot client on 503 busy", () => {
  it("waits for Retry-After, then sends the same request again", async () => {
    fetchMock.mockResolvedValueOnce(busy("5")).mockResolvedValueOnce(ok({ debateId: "7" }))
    const created = createDebate({ botName: "Yoda" } as never)
    await vi.advanceTimersByTimeAsync(4999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect((await created).debateId).toBe("7")
    expect(bodies()[1]).toEqual(bodies()[0])
  })

  it("gives up after three tries with the server's message", async () => {
    fetchMock.mockImplementation(async () => busy())
    const conceded = expect(concedeDebate("7")).rejects.toThrow("Failed to concede debate: The server is busy.")
    await vi.advanceTimersByTimeAsync(60_000)
    await conceded
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(bodies().some((body) => "allowUnsaved" in body)).toBe(false)
  })

  it("asks for an unsaved verdict on the last judge try only", async () => {
    fetchMock
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(ok({ result: "{}", unsaved: true }))
    const judged = judgeDebate({ history: [], debateId: "7" })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await judged).toEqual({ result: "{}", unsaved: true })
    expect(bodies().map((body) => body.allowUnsaved)).toEqual([undefined, undefined, true])
  })

  it.each([
    ["a missing", null, 5000],
    ["an unreadable", "Wed, 21 Oct 2026 07:28:00 GMT", 5000],
    ["a very long", "3600", 10_000],
  ])("bounds the wait for %s Retry-After", async (_name, header, delay) => {
    fetchMock.mockResolvedValueOnce(busy(header)).mockResolvedValueOnce(ok({ message: "done" }))
    const conceded = concedeDebate("7")
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await conceded
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("doesn't repeat a 503 that isn't marked busy, or any other failure", async () => {
    for (const response of [new Response("{}", { status: 503 }), new Response("oops", { status: 500 })]) {
      fetchMock.mockReset().mockResolvedValueOnce(response)
      await expect(concedeDebate("7")).rejects.toThrow("Failed to concede debate")
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  })

  it("stops waiting when the caller aborts", async () => {
    fetchMock.mockImplementation(async () => busy())
    const controller = new AbortController()
    const prep = expect(prepareCase({} as never, { signal: controller.signal })).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(1000)
    controller.abort()
    await prep
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("saveRoundTranscript", () => {
  const line = (text: string) => ({ sender: "User", text })

  it("posts the round so far in a request that outlives the page", async () => {
    fetchMock.mockResolvedValueOnce(ok({ saved: true }))
    expect(await saveRoundTranscript("7", [line("Hi.")])).toEqual({ saved: true })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("/api/vsbot/transcript")
    expect(init.keepalive).toBe(true)
    expect(bodies()).toEqual([{ debateId: "7", history: [line("Hi.")] }])
  })

  it("drops keepalive for a transcript browsers would refuse, counted in bytes", async () => {
    fetchMock.mockImplementation(async () => ok({ saved: true }))
    await saveRoundTranscript("7", [line("x".repeat(20_000))])
    await saveRoundTranscript("7", [line("字".repeat(20_000))])
    expect(fetchMock.mock.calls.map(([, init]) => init.keepalive)).toEqual([true, undefined])
  })
})
