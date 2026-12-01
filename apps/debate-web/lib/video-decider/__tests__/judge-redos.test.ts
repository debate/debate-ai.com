import { describe, expect, it, vi } from "vitest"
import { DECIDER_FLASH_MODEL, DECIDER_PRIMARY_MODEL, DECIDER_THRESHOLDS } from "@/lib/ai/decider"
import type { DeciderRedoInput } from "@debate-ai/videos/src/lib/speech-decider"
import { judgeRedoAlternatives } from "../judge-redos"

const input: DeciderRedoInput = {
  side: "neg",
  speechLabel: "2NR",
  speechExcerpt: "We go for the disad.",
  earlier: ["1AR: ..."],
  actualAssessment: "Spread thin.",
  alternatives: [
    { title: "Collapse to the DA", approach: "collapse", outline: ["a"], tradeoff: "drops T" },
    { title: "Kick the DA", approach: "concession", outline: ["b"], tradeoff: "loses offense" },
    { title: "Go for theory", approach: "framework", outline: ["c"], tradeoff: "risky" },
  ],
  panel: ["flow"],
}

function reply(probabilities: Record<string, number>) {
  return new Response(
    JSON.stringify({
      model: DECIDER_PRIMARY_MODEL,
      answers: {
        best_redo: { type: "choice", choice: "alt_1", probabilities },
        aff_wins_as_given: { type: "noul", noul: 0.7 },
        aff_wins_alt_1: { type: "noul", noul: 0.3 },
        aff_wins_alt_2: { type: "noul", noul: 0.55 },
      },
    }),
    { status: 200 },
  )
}

const tuning = { apiKey: "k", sleep: async () => {}, baseDelayMs: 1 }

describe("judgeRedoAlternatives", () => {
  it("asks one choice question over the alternatives and a noul per version", async () => {
    const fetchMock = vi.fn(async () => reply({ alt_1: 0.7, alt_2: 0.2, alt_3: 0.1 }))
    await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(Object.keys(body.questions)).toEqual([
      "best_redo",
      "aff_wins_as_given",
      "aff_wins_alt_1",
      "aff_wins_alt_2",
      "aff_wins_alt_3",
    ])
    expect(Object.keys(body.questions.best_redo.criteria)).toEqual(["alt_1", "alt_2", "alt_3"])
  })

  it("marks Decider's pick when its top probability clears the threshold", async () => {
    const fetchMock = vi.fn(async () => reply({ alt_1: 0.2, alt_2: 0.7, alt_3: 0.1 }))
    const result = await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    expect(result).toEqual({
      available: true,
      judgement: {
        model: DECIDER_PRIMARY_MODEL,
        fellBack: false,
        side: "neg",
        pick: [0.2, 0.7, 0.1].map((p) => expect.closeTo(p, 6)),
        affWin: { actual: 0.7, alternatives: [0.3, 0.55, null] },
        route: "decider",
        pickIndex: 1,
        topProbability: expect.closeTo(0.7, 6),
        threshold: DECIDER_THRESHOLDS.rebuttalPick,
      },
    })
  })

  it("routes to the existing pick when the top probability is below the threshold", async () => {
    const fetchMock = vi.fn(async () => reply({ alt_1: 0.4, alt_2: 0.35, alt_3: 0.25 }))
    const result = await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    expect(result.available && result.judgement.route).toBe("default")
    expect(result.available && result.judgement.pickIndex).toBeNull()
    expect(result.available && result.judgement.topProbability).toBeCloseTo(0.4)
  })

  it("is unavailable, not an error, when Decider fails (402)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: "Insufficient credits" } }), { status: 402 }))
    const result = await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    expect(result).toEqual({ available: false, reason: "Insufficient credits" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("is unavailable when there is no key", async () => {
    const fetchMock = vi.fn()
    const result = await judgeRedoAlternatives(input, { ...tuning, apiKey: null, fetch: fetchMock as never })
    expect(result.available).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("is unavailable when Decider ranks nothing", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ model: "m", answers: {} }), { status: 200 }))
    const result = await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    expect(result).toEqual({ available: false, reason: "Decider did not rank the alternatives." })
  })

  it("reports a flash-model answer after the primary is rate limited twice", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(reply({ alt_1: 0.6, alt_2: 0.3, alt_3: 0.1 }))
    const result = await judgeRedoAlternatives(input, { ...tuning, fetch: fetchMock as never })
    expect(result.available && result.judgement.fellBack).toBe(true)
    expect(JSON.parse(String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body)).model).toBe(DECIDER_FLASH_MODEL)
  })
})
