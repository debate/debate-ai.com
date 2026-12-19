import { describe, expect, it, vi } from "vite-plus/test"
import { DECIDER_FLASH_MODEL, DECIDER_PRIMARY_MODEL } from "@/lib/ai/decider"
import { judgePracticeDebateWithDecider } from "../decider"

const history = [
  { sender: "User", text: "Opening for.", phase: "Opening Statements" },
  { sender: "Yoda", text: "Opening against.", phase: "Opening Statements" },
]

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const answers = (user: number, levels: Record<string, number> = { "0": 0.05, "1": 0.1, "2": 0.15, "3": 0.6, "4": 0.1 }) => ({
  model: DECIDER_PRIMARY_MODEL,
  answers: {
    winner: { type: "choice", choice: user >= 0.5 ? "user" : "bot", probabilities: { user, bot: 1 - user } },
    performance: { type: "score", score: 3, probabilities: levels },
  },
})

const tuning = { apiKey: "sk-or-test", baseDelayMs: 1, sleep: async () => {}, maxAttempts: 2 }
const run = (fetchMock: unknown) => judgePracticeDebateWithDecider(history, { ...tuning, fetch: fetchMock as never })

describe("judgePracticeDebateWithDecider", () => {
  it("calls the winner and names a performance level when both clear their thresholds", async () => {
    const fetchMock = vi.fn(async () => json(answers(0.85)))
    const reading = await run(fetchMock)
    expect(reading).toMatchObject({
      route: "decider",
      winner: "user",
      userWinProbability: 0.85,
      threshold: 0.7,
      fellBack: false,
      performance: { level: "Strong", probability: 0.6 },
    })
    const sent = JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    expect(sent.model).toBe(DECIDER_PRIMARY_MODEL)
    expect(Object.keys(sent.questions)).toEqual(["winner", "performance"])
  })

  it("routes to the scorecard when the likelier winner is under the threshold", async () => {
    const reading = await run(vi.fn(async () => json(answers(0.6, { "0": 0.2, "1": 0.2, "2": 0.2, "3": 0.2, "4": 0.2 }))))
    expect(reading).toMatchObject({ route: "default", winner: null, topProbability: 0.6, userWinProbability: 0.6, performance: null })
  })

  it("calls the bot when it is the confident side", async () => {
    const reading = await run(vi.fn(async () => json(answers(0.1))))
    expect(reading).toMatchObject({ route: "decider", winner: "bot", topProbability: 0.9 })
  })

  it("retries a 429 and falls back to the flash model on the last attempt", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { message: "slow down" } }, 429))
      .mockResolvedValueOnce(json({ ...answers(0.9), model: DECIDER_FLASH_MODEL }))
    const reading = await run(fetchMock)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(reading).toMatchObject({ fellBack: true, winner: "user" })
  })

  it("answers null on a 402 so the judge response is unchanged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const fetchMock = vi.fn(async () => json({ error: { message: "negative balance" } }, 402))
    expect(await run(fetchMock)).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it("answers null without calling out when the user never spoke", async () => {
    const fetchMock = vi.fn()
    expect(await judgePracticeDebateWithDecider([{ sender: "Yoda", text: "Hi" }], { ...tuning, fetch: fetchMock as never })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("answers null when Decider refuses the question", async () => {
    expect(await run(vi.fn(async () => json({ model: DECIDER_PRIMARY_MODEL, answers: { winner: { type: "refusal" } } })))).toBeNull()
  })
})
