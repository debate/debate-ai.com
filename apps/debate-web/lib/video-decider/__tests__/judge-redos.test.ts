import { describe, expect, it, vi } from "vite-plus/test"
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
  panel: ["flow", "lay"],
}

type Votes = Record<string, number | undefined>

/** A reply whose noul answers are `votes` (affirmative chance), and whose levels follow `levels`. */
function reply(votes: Votes, levels: Record<string, number> = {}) {
  const answers: Record<string, unknown> = {}
  for (const [key, p] of Object.entries(votes)) {
    if (p !== undefined) answers[`vote_${key}`] = { type: "noul", noul: p }
  }
  for (const [key, level] of Object.entries(levels)) {
    answers[`level_${key}`] = { type: "score", score: level, probabilities: { [String(level)]: 1 } }
  }
  return new Response(JSON.stringify({ model: DECIDER_PRIMARY_MODEL, answers }), { status: 200 })
}

const tuning = { apiKey: "k", sleep: async () => {}, baseDelayMs: 1 }
const call = (fetchMock: unknown, i = input) => judgeRedoAlternatives(i, { ...tuning, fetch: fetchMock as never })

describe("judgeRedoAlternatives", () => {
  it("sends one request with a vote and a level question per judge and version", async () => {
    const fetchMock = vi.fn(async () => reply({ flow_alt_1: 0.5 }))
    await call(fetchMock)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(Object.keys(body.questions)).toHaveLength(2 * 4 * 2)
    expect(body.questions.vote_lay_alt_3.type).toBe("noul")
    expect(body.questions.level_flow_as_given.type).toBe("score")
  })

  it("routes each judge on its own threshold: one picks, one is not sure", async () => {
    // Speaker is neg, so its chance is 1 - the affirmative's vote.
    const fetchMock = vi.fn(async () =>
      reply(
        {
          flow_as_given: 0.6, flow_alt_1: 0.5, flow_alt_2: 0.2, flow_alt_3: 0.4,
          lay_as_given: 0.6, lay_alt_1: 0.5, lay_alt_2: 0.45, lay_alt_3: 0.55,
        },
        { flow_alt_2: 3, lay_alt_2: 1 },
      ),
    )
    const result = await call(fetchMock)
    expect(result.available).toBe(true)
    if (!result.available) return
    const [flow, lay] = result.judgement.judges
    expect(flow).toMatchObject({ judge: "flow", route: "decider", pickIndex: 1 })
    expect(flow.topProbability).toBeCloseTo(0.8)
    expect(flow.alternatives[1]).toEqual({ affVote: 0.2, level: 3 })
    expect(flow.asGiven).toEqual({ affVote: 0.6, level: null })
    expect(lay).toMatchObject({ judge: "lay", route: "default", pickIndex: null })
    expect(lay.topProbability).toBeCloseTo(0.55)
    expect(result.judgement).toMatchObject({
      side: "neg",
      threshold: DECIDER_THRESHOLDS.rebuttalPick,
      disagreementGap: DECIDER_THRESHOLDS.rebuttalDisagreement,
      model: DECIDER_PRIMARY_MODEL,
      fellBack: false,
    })
  })

  it("uses the affirmative's own vote for an affirmative speaker, and marks nothing at exactly the threshold minus a hair", async () => {
    const aff = { ...input, side: "aff" as const, panel: ["flow" as const] }
    const above = await call(vi.fn(async () => reply({ flow_alt_1: 0.3, flow_alt_2: DECIDER_THRESHOLDS.rebuttalPick, flow_alt_3: 0.1 })), aff)
    expect(above.available && above.judgement.judges[0]).toMatchObject({ route: "decider", pickIndex: 1 })
    const below = await call(vi.fn(async () => reply({ flow_alt_1: 0.3, flow_alt_2: DECIDER_THRESHOLDS.rebuttalPick - 0.01, flow_alt_3: 0.1 })), aff)
    expect(below.available && below.judgement.judges[0]).toMatchObject({ route: "default", pickIndex: null })
  })

  it("reads the level from the answer's probabilities, weighted", async () => {
    const answers = {
      vote_flow_alt_1: { type: "noul", noul: 0.5 },
      level_flow_alt_1: { type: "score", score: 0, probabilities: { "2": 0.5, "4": 0.5 } },
    }
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ model: "m", answers }), { status: 200 }))
    const result = await call(fetchMock, { ...input, panel: ["flow"] })
    expect(result.available && result.judgement.judges[0].alternatives[0].level).toBeCloseTo(3)
  })

  it("is unavailable, not an error, when Decider fails (402)", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: "Insufficient credits" } }), { status: 402 }))
    expect(await call(fetchMock)).toEqual({ available: false, reason: "Insufficient credits" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("is unavailable when there is no key", async () => {
    const fetchMock = vi.fn()
    const result = await judgeRedoAlternatives(input, { ...tuning, apiKey: null, fetch: fetchMock as never })
    expect(result.available).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("is unavailable when Decider scores nothing", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ model: "m", answers: {} }), { status: 200 }))
    expect(await call(fetchMock)).toEqual({ available: false, reason: "Decider did not score the alternatives." })
  })

  it("reports a flash-model answer after the primary is rate limited twice", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(reply({ flow_alt_1: 0.2 }))
    const result = await call(fetchMock)
    expect(result.available && result.judgement.fellBack).toBe(true)
    expect(JSON.parse(String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body)).model).toBe(DECIDER_FLASH_MODEL)
  })
})
