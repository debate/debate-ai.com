import { describe, expect, it, vi } from "vite-plus/test"
import { createPracticeVsAiBackend } from "../src/backend/handlers"
import { createInMemoryDebateStore } from "../src/backend/store"
import { createStaticModelClient } from "../src/backend/model-client"
import {
  PERFORMANCE_LEVELS,
  buildPracticeDeciderRequest,
  reviewDeciderReading,
} from "../src/backend/decider-judge"
import type { DebateActor, DeciderReading, DebateMessage } from "../src/backend/types"

const actor: DebateActor = { userId: "user-1", email: "debater@example.com" }

const scorecard = (winner: string) =>
  JSON.stringify({
    opening_statement: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
    cross_examination: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
    answers: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
    closing: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
    total: { user: 36, bot: 24 },
    verdict: { winner, reason: "", congratulations: "", opponent_analysis: "" },
  })

const history: DebateMessage[] = [
  { sender: "User", text: "Opening for the motion.", phase: "Opening Statements" },
  { sender: "Yoda", text: "Opening against.", phase: "Opening Statements" },
  { sender: "User", text: "  ", phase: "Closing Statements" },
]

const reading = (overrides: Partial<DeciderReading> = {}): DeciderReading => ({
  model: "perplexity/pplx-decider-v1.3:free",
  fellBack: false,
  userWinProbability: 0.85,
  route: "decider",
  winner: "user",
  topProbability: 0.85,
  threshold: 0.7,
  performance: null,
  ...overrides,
})

describe("buildPracticeDeciderRequest", () => {
  it("asks who won and how the user debated, from the labelled transcript", () => {
    const request = buildPracticeDeciderRequest(history)!
    expect(request.state.transcript).toEqual([
      { speaker: "user", phase: "Opening Statements", text: "Opening for the motion." },
      { speaker: "opponent", phase: "Opening Statements", text: "Opening against." },
    ])
    expect(Object.keys(request.questions.winner.criteria)).toEqual(["user", "bot"])
    expect(request.questions.performance).toMatchObject({ type: "score", criteria: [...PERFORMANCE_LEVELS] })
  })

  it("has nothing to judge when the user never spoke", () => {
    expect(buildPracticeDeciderRequest([{ sender: "Yoda", text: "Hello." }])).toBeNull()
    expect(buildPracticeDeciderRequest([])).toBeNull()
  })

  it("clips a long transcript instead of sending it whole", () => {
    const long: DebateMessage[] = Array.from({ length: 40 }, (_, i) => ({
      sender: i % 2 ? "Yoda" : "User",
      text: "x".repeat(1400),
    }))
    const sent = (buildPracticeDeciderRequest(long)!.state.transcript as { text: string }[]).reduce(
      (sum, line) => sum + line.text.length,
      0,
    )
    expect(sent).toBeLessThan(30_000)
  })
})

describe("reviewDeciderReading", () => {
  it("confirms a confident reading that matches the scorecard", () => {
    expect(reviewDeciderReading(reading(), "win").review).toBe("confirmed")
    expect(reviewDeciderReading(reading({ winner: "bot", userWinProbability: 0.1 }), "loss").review).toBe("confirmed")
  })

  it("flags a confident reading that disagrees, including against a draw", () => {
    expect(reviewDeciderReading(reading(), "loss").review).toBe("disputed")
    expect(reviewDeciderReading(reading(), "draw").review).toBe("disputed")
  })

  it("leaves the scorecard standing when Decider is below its threshold", () => {
    const unsure = reading({ route: "default", winner: null, topProbability: 0.6, userWinProbability: 0.6 })
    expect(reviewDeciderReading(unsure, "loss").review).toBe("uncertain")
  })
})

describe("judge handler with a decider", () => {
  function setup(decider: (h: DebateMessage[]) => Promise<DeciderReading | null>, winner = "User") {
    const store = createInMemoryDebateStore()
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient(scorecard(winner)), decider })
    return { store, backend }
  }

  it("adds the reviewed opinion and leaves the scorecard, outcome and rewards alone", async () => {
    const decider = vi.fn(async () => reading({ winner: "bot", userWinProbability: 0.1, topProbability: 0.9 }))
    const { backend, store } = setup(decider)
    const result = await backend.judgeDebate(actor, { history })
    const body = result.body as { result: string; decider?: { review: string; winner: string }; gamification?: { points: number } }

    expect(decider).toHaveBeenCalledWith(history)
    expect(body.result).toBe(scorecard("User"))
    expect(body.decider).toMatchObject({ review: "disputed", winner: "bot" })
    expect(body.gamification?.points).toBe(50)
    expect((await store.getGamificationProfile!(actor.userId))?.score).toBe(50)
  })

  it("answers as it always did when Decider has nothing, or throws", async () => {
    for (const decider of [async () => null, async () => { throw new Error("boom") }]) {
      vi.spyOn(console, "error").mockImplementation(() => {})
      const { backend } = setup(decider)
      const result = await backend.judgeDebate(actor, { history })
      expect(result.status).toBe(200)
      expect(result.body).not.toHaveProperty("decider")
      expect((result.body as { result: string }).result).toBe(scorecard("User"))
    }
  })

  it("does not ask when no decider is configured", async () => {
    const backend = createPracticeVsAiBackend({
      store: createInMemoryDebateStore(),
      model: createStaticModelClient(scorecard("User")),
    })
    const result = await backend.judgeDebate(actor, { history })
    expect(result.body).not.toHaveProperty("decider")
  })
})
