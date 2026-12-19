// @vitest-environment jsdom
/**
 * @fileoverview The network side of "AI outcome responses": reading prior
 * speech docs (linked document first, flow doc as fallback), posting the round
 * to the AI proxy, and card searches. `fetch` is stubbed per test.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import {
  loadPriorSpeeches,
  requestSpeechOutcomeResponses,
  searchOutcomeCards,
} from "../src/round/outcome-responses-client"
import { setSpeechDocLink } from "../src/state/speechDocLinks"
import { judgeParadigms } from "@debate-ai/speech-writer/src/judge/judge-paradigms"
import type { Flow } from "../src/types/flow"

const flow = (id: number, speechDocs: Record<string, string> = {}, extra: Partial<Flow> = {}) =>
  ({ id, speechDocs, ...extra }) as unknown as Flow

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe("loadPriorSpeeches", () => {
  it("falls back to the first non-empty speech doc among the round's flows, current flow first", async () => {
    const current = flow(1, { "1AC": "", "1NC": "<p>current neg</p>" })
    const sibling = flow(2, { "1AC": "<p>sibling aff</p>", "1NC": "<p>sibling neg</p>" })
    const out = await loadPriorSpeeches(current, [current, sibling], ["1AC", "1NC", "2AC"])
    expect(out.map((s) => s.speech)).toEqual(["1AC", "1NC", "2AC"])
    expect(out[0].text).toContain("sibling aff")
    expect(out[1].text).toContain("current neg")
    expect(out[1].text).not.toContain("sibling neg")
    expect(out[2].text).toBe("")
    expect(out[0].side).toBe("aff")
    expect(out[1].side).toBe("neg")
  })

  it("prefers a linked editor document over the flow's speech doc", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ title: "Linked", content: "<p>from the editor doc</p>", format: "html" })),
    )
    const current = flow(1, { "1AC": "<p>flow copy</p>" })
    setSpeechDocLink("flow-1", "1AC", { id: 40, title: "Linked" })
    const [speech] = await loadPriorSpeeches(current, [current], ["1AC"])
    expect(speech.text).toContain("from the editor doc")
    expect(speech.text).not.toContain("flow copy")
  })

  it("uses the flow's doc when the linked document fails to load", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })))
    const current = flow(1, { "1AC": "<p>flow copy</p>" })
    setSpeechDocLink("flow-1", "1AC", { id: 40, title: "Linked" })
    const [speech] = await loadPriorSpeeches(current, [], ["1AC"])
    expect(speech.text).toContain("flow copy")
  })
})

describe("requestSpeechOutcomeResponses", () => {
  const input = {
    speechName: "2AR",
    side: "aff",
    priorSpeeches: [],
    flowText: "",
    judge: { name: "Judge Judy", paradigm: judgeParadigms.policymaker },
  } as unknown as Parameters<typeof requestSpeechOutcomeResponses>[0]

  const candidate = {
    title: "Go for the plan",
    strategy: "Collapse to the advantage",
    outline: ["Overview", "Impact calc"],
    cardSearches: ["warming impacts"],
    opponentAnswers: [],
    judgeDecision: { winner: "aff", rationale: "Wins impact calc" },
    issues: [],
    successRate: 72,
  }

  it("posts the system prompt and user prompt and parses the reply", async () => {
    const fetchMock = vi.fn(async () => json({ text: JSON.stringify({ candidates: [candidate], recommendedIndex: 0 }) }))
    vi.stubGlobal("fetch", fetchMock)
    const result = await requestSpeechOutcomeResponses(input, "/custom/ai")
    expect(result.candidates).toHaveLength(1)
    expect(result.candidates[0].title).toBe("Go for the plan")
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("/custom/ai")
    expect(init.method).toBe("POST")
    const body = JSON.parse(init.body as string)
    expect(body.maxTokens).toBe(6144)
    expect(body.messages[0].role).toBe("user")
    expect(body.messages[0].content).toContain("2AR")
    expect(typeof body.system).toBe("string")
  })

  it("surfaces the proxy's error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Upgrade your plan" }, 402)))
    await expect(requestSpeechOutcomeResponses(input)).rejects.toThrow("Upgrade your plan")
  })

  it("falls back to a status message when the error body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 502 })))
    await expect(requestSpeechOutcomeResponses(input)).rejects.toThrow("AI outcome responses request failed (502).")
  })

  it("rejects an unreadable AI reply", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ text: "I cannot do that" })))
    await expect(requestSpeechOutcomeResponses(input)).rejects.toThrow(/couldn't be read as outcome responses/)
    vi.stubGlobal("fetch", vi.fn(async () => json({})))
    await expect(requestSpeechOutcomeResponses(input)).rejects.toThrow(/couldn't be read/)
  })
})

describe("searchOutcomeCards", () => {
  it("maps the top five hits, preferring highlighted text and the short cite", async () => {
    const results = Array.from({ length: 7 }, (_, i) => ({
      id: i + 1,
      tag: i === 0 ? "  Warming is real " : "",
      cite_short: i === 0 ? " Smith 20 " : "",
      cite: "Jones 19, long cite",
      html: i === 0 ? "<p>plain <mark>marked words</mark> tail</p>" : "",
      summary: "A summary",
    }))
    const fetchMock = vi.fn(async () => json({ results }))
    vi.stubGlobal("fetch", fetchMock)
    const hits = await searchOutcomeCards("warming")
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("/api/search?")
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("warming")
    expect(hits).toHaveLength(5)
    expect(hits[0]).toMatchObject({ id: "1", tag: "Warming is real", cite: "Smith 20" })
    expect(hits[0].highlighted).toContain("marked words")
    expect(hits[1]).toMatchObject({ tag: "Untitled card", cite: "Jones 19, long cite", highlighted: "A summary" })
  })

  it("uses the index as id when a card has none, and tolerates missing results", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ results: [{ tag: "x" }] })))
    expect((await searchOutcomeCards("q"))[0].id).toBe("0")
    vi.stubGlobal("fetch", vi.fn(async () => json({})))
    expect(await searchOutcomeCards("q")).toEqual([])
  })

  it("throws the server's error or a status fallback", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "rate limited" }, 429)))
    await expect(searchOutcomeCards("q")).rejects.toThrow("rate limited")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 500 })))
    await expect(searchOutcomeCards("q")).rejects.toThrow("Card search failed (500).")
  })
})
