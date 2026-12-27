import { createHash } from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import { OPENROUTER_FREE_MODEL, authorizeUrl, challengeFor, exchangeCode, requestSummary } from "../src/lib/openrouter"
import { currentPfTopic } from "../src/lib/topic"
import { formatClock } from "../src/lib/use-countdown"

const topics = [
  {
    year: 2027,
    pf_topics: [
      { start_month: "September", topic: "Resolved: A." },
      { start_month: "November", topic: "Resolved: B." },
      { start_month: "January", topic: "Resolved: C." },
    ],
  },
]

describe("currentPfTopic", () => {
  it("picks the latest topic that has started this season", () => {
    expect(currentPfTopic(new Date(2026, 9, 5), topics)).toEqual({ text: "Resolved: A.", source: "NSDA Public Forum · September 2026" })
    expect(currentPfTopic(new Date(2026, 11, 27), topics)?.text).toBe("Resolved: B.")
    expect(currentPfTopic(new Date(2027, 1, 1), topics)).toEqual({ text: "Resolved: C.", source: "NSDA Public Forum · January 2027" })
    expect(currentPfTopic(new Date(2030, 1, 1), topics)).toBeNull()
  })

  it("finds a topic in the bundled data", () => {
    expect(currentPfTopic(new Date(2026, 11, 27))?.text).toMatch(/^Resolved:/)
  })
})

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(240)).toBe("4:00")
    expect(formatClock(6.2)).toBe("0:07")
    expect(formatClock(0)).toBe("0:00")
  })
})

describe("openrouter", () => {
  it("builds an S256 challenge and the sign-in URL", async () => {
    const verifier = "dBjftJeZ4CVP-mJ92K9yQwqJ6Y9Pg5_Fd4dI0eJS3qs"
    const expected = createHash("sha256").update(verifier).digest("base64url")
    expect(await challengeFor(verifier)).toBe(expected)
    const url = new URL(authorizeUrl("https://debate-ai.com/flow2", "abc"))
    expect(url.origin + url.pathname).toBe("https://openrouter.ai/auth")
    expect(url.searchParams.get("callback_url")).toBe("https://debate-ai.com/flow2")
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
  })

  it("exchanges the code for a key", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ key: "sk-or-1" }), { status: 200 }))
    expect(await exchangeCode("c", "v", fetcher as unknown as typeof fetch)).toBe("sk-or-1")
    const failing = vi.fn(async () => new Response("no", { status: 400 }))
    await expect(exchangeCode("c", "v", failing as unknown as typeof fetch)).rejects.toThrow(/sign-in failed/)
  })

  it("always asks for the free model", async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body)).model).toBe(OPENROUTER_FREE_MODEL)
      return new Response(JSON.stringify({ choices: [{ message: { content: " Feedback " } }] }), { status: 200 })
    })
    expect(OPENROUTER_FREE_MODEL).toBe("openrouter/free")
    expect(await requestSummary("k", "p", { fetcher: fetcher as unknown as typeof fetch })).toBe("Feedback")
    const unauthorized = vi.fn(async () => new Response("", { status: 401 }))
    await expect(requestSummary("k", "p", { fetcher: unauthorized as unknown as typeof fetch })).rejects.toThrow(/key/)
  })
})
