import { describe, expect, it, vi } from "vite-plus/test"
import {
  DECIDER_ENDPOINT,
  DECIDER_FLASH_MODEL,
  DECIDER_PRIMARY_MODEL,
  DECIDER_THRESHOLDS,
  choiceDistribution,
  decide,
  noulProbability,
  parseDecisionsResponse,
  routeByThreshold,
  type DeciderQuestion,
} from "../decider"

const questions: Record<string, DeciderQuestion> = {
  winner: { type: "choice", instructions: "Who won?", criteria: { user: "The user.", bot: "The bot." } },
  user_won: { type: "noul", instructions: "Did the user win?" },
}

const okBody = {
  id: "gen-1",
  model: DECIDER_PRIMARY_MODEL,
  answers: {
    winner: { type: "choice", choice: "user", probabilities: { user: 0.8, bot: 0.2 }, confidence: 0.6 },
    user_won: { type: "noul", noul: 0.77 },
  },
  usage: { cost: 0 },
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
}

function sentModel(call: unknown[]): string {
  return JSON.parse(String((call[1] as RequestInit).body)).model
}

const fast = { apiKey: "sk-or-test", baseDelayMs: 1, sleep: async () => {} }

describe("decide()", () => {
  it("posts model, state and questions with the bearer key and parses the answers", async () => {
    const fetchMock = vi.fn(async () => json(okBody))
    const raw = vi.fn()
    const result = await decide({ ...fast, state: { text: "hi" }, questions, fetch: fetchMock as never, onRawResponse: raw })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.model).toBe(DECIDER_PRIMARY_MODEL)
    expect(result.fellBack).toBe(false)
    expect(result.attempts).toBe(1)
    expect(noulProbability(result.response.answers.user_won)).toBe(0.77)
    expect(raw).toHaveBeenCalledWith(okBody, { model: DECIDER_PRIMARY_MODEL, status: 200 })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(DECIDER_ENDPOINT)
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-test")
    expect(JSON.parse(String(init.body))).toEqual({ model: DECIDER_PRIMARY_MODEL, state: { text: "hi" }, questions })
  })

  it("retries a 429 with backoff and succeeds on the primary model", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "slow down" } }, 429))
      .mockResolvedValueOnce(json(okBody))
    const sleep = vi.fn(async () => {})
    const result = await decide({ ...fast, sleep, baseDelayMs: 100, state: "s", questions, fetch: fetchMock as never })

    expect(result.ok && result.attempts).toBe(2)
    expect(result.ok && result.fellBack).toBe(false)
    expect(fetchMock.mock.calls.map(sentModel)).toEqual([DECIDER_PRIMARY_MODEL, DECIDER_PRIMARY_MODEL])
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(100)
  })

  it("waits at least as long as Retry-After, up to the cap", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429, { "retry-after": "2" }))
      .mockResolvedValueOnce(json({}, 429, { "retry-after": "60" }))
      .mockResolvedValueOnce(json(okBody))
    const sleep = vi.fn(async () => {})
    await decide({ ...fast, sleep, baseDelayMs: 100, maxDelayMs: 4000, state: "s", questions, fetch: fetchMock as never })
    expect(sleep.mock.calls.map((call) => (call as unknown[])[0])).toEqual([2000, 4000])
  })

  it("uses the flash model on the last attempt after the primary keeps failing", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({}, 502))
      .mockResolvedValueOnce(json({ ...okBody, model: DECIDER_FLASH_MODEL }))
    const result = await decide({ ...fast, state: "s", questions, fetch: fetchMock as never })

    expect(fetchMock.mock.calls.map(sentModel)).toEqual([DECIDER_PRIMARY_MODEL, DECIDER_PRIMARY_MODEL, DECIDER_FLASH_MODEL])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.fellBack).toBe(true)
    expect(result.model).toBe(DECIDER_FLASH_MODEL)
    expect(result.attempts).toBe(3)
  })

  it("fails with a described error, not a throw, when every attempt is retryable and fails", async () => {
    const fetchMock = vi.fn(async () => json({ error: { message: "bad gateway" } }, 502))
    const result = await decide({ ...fast, state: "s", questions, fetch: fetchMock as never })

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result).toEqual({ ok: false, error: { kind: "upstream", status: 502, message: "bad gateway", attempts: 3 } })
  })

  it("does not retry a 402: a negative balance blocks the free flash model too", async () => {
    const fetchMock = vi.fn(async () => json({ error: { message: "Insufficient credits" } }, 402))
    const sleep = vi.fn(async () => {})
    const result = await decide({ ...fast, sleep, state: "s", questions, fetch: fetchMock as never })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
    expect(result).toEqual({
      ok: false,
      error: { kind: "payment-required", status: 402, message: "Insufficient credits", attempts: 1 },
    })
  })

  it.each([400, 401, 403, 404, 413])("does not retry a %i", async (status) => {
    const fetchMock = vi.fn(async () => json({ error: { message: "nope" } }, status))
    const result = await decide({ ...fast, state: "s", questions, fetch: fetchMock as never })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(false)
  })

  it("retries a network error, then fails as a network error", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("socket hang up")
    })
    const result = await decide({ ...fast, state: "s", questions, fetch: fetchMock as never })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result).toEqual({ ok: false, error: { kind: "network", message: "socket hang up", attempts: 3 } })
  })

  it("makes no request without a key", async () => {
    const fetchMock = vi.fn()
    const result = await decide({ ...fast, apiKey: null, state: "s", questions, fetch: fetchMock as never })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.ok === false && result.error.kind).toBe("no-key")
  })

  it("rejects a 200 reply that has no answers", async () => {
    const fetchMock = vi.fn(async () => json({ model: "x" }))
    const result = await decide({ ...fast, state: "s", questions, fetch: fetchMock as never })
    expect(result.ok === false && result.error.kind).toBe("invalid-response")
  })
})

describe("parseDecisionsResponse", () => {
  it("keeps well-formed answers and drops malformed ones", () => {
    const parsed = parseDecisionsResponse({
      model: "m",
      answers: {
        good: { type: "noul", noul: 0.4 },
        outOfRange: { type: "noul", noul: 4078.5 },
        refused: { type: "refusal" },
        score: { type: "score", score: 1.99, probabilities: { "0": 0, "1": 0.01, "2": 0.99 }, legend: { "0": "a" } },
        unknown: { type: "box" },
      },
    })
    expect(Object.keys(parsed?.answers ?? {})).toEqual(["good", "refused", "score"])
  })
})

describe("threshold routing", () => {
  const answer = { type: "choice" as const, choice: "a", probabilities: { a: 0.6, b: 0.3, c: 0.1 } }

  it("normalises a choice answer onto the given options", () => {
    const dist = choiceDistribution({ ...answer, probabilities: { a: 0.3, b: 0.1 } }, ["a", "b", "c"])
    expect(dist?.a).toBeCloseTo(0.75)
    expect(dist?.b).toBeCloseTo(0.25)
    expect(dist?.c).toBe(0)
    expect(choiceDistribution(answer, ["x", "y"])).toBeNull()
    expect(choiceDistribution({ type: "refusal" }, ["a"])).toBeNull()
    expect(choiceDistribution(undefined, ["a"])).toBeNull()
  })

  it("follows Decider when the top option reaches the threshold", () => {
    expect(routeByThreshold({ a: 0.6, b: 0.4 }, 0.5)).toEqual({ route: "decider", top: { key: "a", probability: 0.6 }, threshold: 0.5 })
    expect(routeByThreshold({ a: 0.5, b: 0.5 }, 0.5).route).toBe("decider")
  })

  it("keeps the default behavior below the threshold or with nothing to go on", () => {
    expect(routeByThreshold({ a: 0.4, b: 0.35, c: 0.25 }, 0.5)).toMatchObject({ route: "default", top: { key: "a" } })
    expect(routeByThreshold(null, 0.5)).toEqual({ route: "default", top: null, threshold: 0.5 })
  })

  it("keeps the thresholds in config, above chance for the question they gate and below certainty", () => {
    const chance = { rebuttalPick: 1 / 2, practiceWinner: 1 / 2, practicePerformance: 1 / 5 }
    // A gap between two probabilities, not a probability to reach.
    const { rebuttalDisagreement, ...probabilities } = DECIDER_THRESHOLDS
    expect(rebuttalDisagreement).toBeGreaterThan(0)
    expect(rebuttalDisagreement).toBeLessThan(1)
    for (const [name, value] of Object.entries(probabilities)) {
      expect(value).toBeGreaterThan(chance[name as keyof typeof chance])
      expect(value).toBeLessThan(1)
    }
    expect(DECIDER_THRESHOLDS.practiceWinner).toBeGreaterThanOrEqual(0.5)
    expect(DECIDER_THRESHOLDS.rebuttalPick).toBeGreaterThanOrEqual(0.5)
  })
})
