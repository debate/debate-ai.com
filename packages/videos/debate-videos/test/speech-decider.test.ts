import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import type { RoundSpeech } from "../src/lib/round-speeches"
import type { SpeechOutcomeSimulation } from "../src/lib/speech-outcomes"
import {
  AS_GIVEN_KEY,
  JUDGE_RUBRICS,
  RUBRIC_LEVELS,
  altKeys,
  buildDeciderRedoInput,
  buildDeciderRedoRequest,
  disagreesStrongly,
  llmAffProbability,
  parseDeciderRedoInput,
  questionKey,
  rubricLevelLabel,
} from "../src/lib/speech-decider"
import { requestDeciderRedoJudgement } from "../src/lib/speech-decider-client"

function speech(key: string, side: RoundSpeech["side"], summary: string): RoundSpeech {
  return { key, side, label: key.toUpperCase(), heading: `${key.toUpperCase()} heading`, parts: { summary } } as unknown as RoundSpeech
}

const ballot = { winner: "aff" as const, affWinProbability: 60, rfd: "r" }
const simulation: SpeechOutcomeSimulation = {
  actual: { assessment: "As given.", ballot },
  alternatives: [
    { title: "One", approach: "turn", outline: ["a", "b"], tradeoff: "t1", ballot },
    { title: "Two", approach: "collapse", outline: ["c"], tradeoff: "t2", ballot },
  ],
  keyClash: ["x"],
}
const speeches = [speech("1ac", "aff", "case"), speech("1nc", "neg", "off"), speech("2ac", "aff", "answers"), speech("1nr", "neg", "extends")]

afterEach(() => vi.unstubAllGlobals())

describe("buildDeciderRedoInput", () => {
  it("takes the side, the two previous speeches and the alternatives without their ballots", () => {
    const input = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow", "lay"] })
    expect(input).toMatchObject({ side: "neg", speechLabel: "1NR", speechExcerpt: "extends", actualAssessment: "As given." })
    expect(input?.earlier).toEqual(["1NC heading: off", "2AC heading: answers"])
    expect(input?.alternatives[0]).toEqual({ title: "One", approach: "turn", outline: ["a", "b"], tradeoff: "t1" })
    expect(input?.panel).toEqual(["flow", "lay"])
  })

  it("measures a cross-ex for the affirmative, like the swing does", () => {
    expect(buildDeciderRedoInput({ speeches: [speech("cx", "cx", "q")], index: 0, simulation, panel: [] })?.side).toBe("aff")
  })

  it("has nothing to decide between with fewer than two alternatives", () => {
    expect(
      buildDeciderRedoInput({ speeches, index: 0, simulation: { ...simulation, alternatives: simulation.alternatives.slice(0, 1) }, panel: [] }),
    ).toBeNull()
  })
})

describe("parseDeciderRedoInput", () => {
  const good = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow"] })

  it("accepts what the client builds", () => {
    expect(parseDeciderRedoInput(JSON.parse(JSON.stringify(good)))).toEqual(good)
  })

  it("rejects anything that is not two to four alternatives with titles", () => {
    expect(parseDeciderRedoInput(null)).toBeNull()
    expect(parseDeciderRedoInput({ ...good, alternatives: [] })).toBeNull()
    expect(parseDeciderRedoInput({ ...good, alternatives: good!.alternatives.slice(0, 1) })).toBeNull()
    expect(parseDeciderRedoInput({ ...good, alternatives: Array(5).fill(good!.alternatives[0]) })).toBeNull()
    expect(parseDeciderRedoInput({ ...good, alternatives: [{ title: "x" }, { title: "y" }] })).toBeNull()
  })

  it("clips oversized text and falls back to a lone flow judge for an unknown panel", () => {
    const parsed = parseDeciderRedoInput({ ...good, speechExcerpt: "x".repeat(100_000), panel: ["bogus"] })
    expect(parsed?.speechExcerpt.length).toBeLessThan(5100)
    expect(parsed?.panel).toEqual(["flow"])
  })
})

describe("buildDeciderRedoRequest", () => {
  const single = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow"] })!
  const panelInput = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow", "lay", "policymaker"] })!

  it("asks a vote and a rubric level per version in one request, as named questions", () => {
    const { questions } = buildDeciderRedoRequest(single)
    expect(Object.keys(questions)).toEqual([
      "vote_flow_as_given",
      "level_flow_as_given",
      "vote_flow_alt_1",
      "level_flow_alt_1",
      "vote_flow_alt_2",
      "level_flow_alt_2",
    ])
    expect(questions.vote_flow_alt_2).toMatchObject({ type: "noul", criteria: { true: expect.any(String), false: expect.any(String) } })
    expect(questions.vote_flow_alt_2.instructions).toContain("Would this judge vote for the affirmative")
    expect(questions.level_flow_alt_1).toMatchObject({ type: "score", criteria: [...RUBRIC_LEVELS] })
    expect(questions.level_flow_alt_1.instructions).toContain(JUDGE_RUBRICS.flow)
  })

  it("puts one vote and one level question per judge and version into the same request", () => {
    const { questions } = buildDeciderRedoRequest(panelInput)
    const versions = [AS_GIVEN_KEY, ...altKeys(2)]
    expect(Object.keys(questions)).toHaveLength(3 * versions.length * 2)
    for (const judge of ["flow", "lay", "policymaker"] as const) {
      for (const key of versions) {
        expect(questions[questionKey("vote", judge, key)].type).toBe("noul")
        expect(questions[questionKey("level", judge, key)].type).toBe("score")
      }
    }
    expect(questions.vote_lay_alt_1.instructions).toContain("lay judge")
    expect(questions.level_lay_alt_1.instructions).toContain(JUDGE_RUBRICS.lay)
  })

  it("has no text-generating question and no ballots from the LLM in state", () => {
    const { state, questions } = buildDeciderRedoRequest(single)
    expect(Object.values(questions).every((q) => q.type === "noul" || q.type === "score")).toBe(true)
    expect(JSON.stringify(state)).not.toContain("affWinProbability")
  })

  it("puts the round and every version in state and names the speaker's side", () => {
    const { state, questions } = buildDeciderRedoRequest(single)
    expect(JSON.stringify(state)).toContain("Two")
    expect(state.speaker_side).toBe("neg")
    expect(questions.level_flow_alt_1.instructions).toContain("the negative")
  })
})

describe("llmAffProbability", () => {
  const panelBallot = {
    winner: "aff" as const,
    affWinProbability: 60,
    rfd: "r",
    judges: [
      { judge: "flow" as const, winner: "aff" as const, affWinProbability: 80, rfd: "", decisive: "" },
      { judge: "lay" as const, winner: "neg" as const, affWinProbability: 30, rfd: "", decisive: "" },
    ],
  }

  it("uses the judge's own ballot on a panel and the lone ballot otherwise", () => {
    expect(llmAffProbability(panelBallot, "lay")).toBeCloseTo(0.3)
    expect(llmAffProbability(panelBallot, "flow")).toBeCloseTo(0.8)
    expect(llmAffProbability(ballot, "flow")).toBeCloseTo(0.6)
    expect(llmAffProbability(panelBallot, "theory")).toBeCloseTo(0.6)
  })
})

describe("disagreesStrongly", () => {
  it("flags opposite sides of 50% that are far apart", () => {
    expect(disagreesStrongly(0.8, 0.2, 0.3)).toBe(true)
    expect(disagreesStrongly(0.3, 0.75, 0.3)).toBe(true)
  })

  it("does not flag a wide gap on the same side, or a narrow gap across 50%", () => {
    expect(disagreesStrongly(0.95, 0.6, 0.3)).toBe(false)
    expect(disagreesStrongly(0.55, 0.4, 0.3)).toBe(false)
  })

  it("does not flag exactly 50% (no side) or the gap being just under the threshold", () => {
    expect(disagreesStrongly(0.5, 0.1, 0.3)).toBe(false)
    expect(disagreesStrongly(0.6, 0.31, 0.3)).toBe(false)
    expect(disagreesStrongly(0.6, 0.3, 0.3)).toBe(true)
  })

  it("has nothing to disagree with when Decider gave no answer", () => {
    expect(disagreesStrongly(0.9, null, 0.3)).toBe(false)
  })
})

describe("rubricLevelLabel", () => {
  it("names the nearest level and clamps", () => {
    expect(rubricLevelLabel(0)).toBe("Poor")
    expect(rubricLevelLabel(2.6)).toBe("Strong")
    expect(rubricLevelLabel(9)).toBe("Excellent")
    expect(rubricLevelLabel(-1)).toBe("Poor")
  })
})

describe("requestDeciderRedoJudgement", () => {
  const input = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow"] })!
  const judgement = {
    model: "m",
    fellBack: false,
    side: "neg",
    judges: [
      {
        judge: "flow",
        asGiven: { affVote: 0.5, level: 2 },
        alternatives: [{ affVote: 0.4, level: 3 }, { affVote: 0.6, level: 1 }],
        route: "decider",
        pickIndex: 0,
        topProbability: 0.6,
      },
    ],
    threshold: 0.6,
    disagreementGap: 0.3,
  }

  it("posts the input and returns the judgement", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ available: true, judgement })))
    vi.stubGlobal("fetch", fetchMock)
    await expect(requestDeciderRedoJudgement(input)).resolves.toEqual(judgement)
    expect(fetchMock.mock.calls[0]).toMatchObject(["/api/speech-decider", { method: "POST" }])
  })

  it("is null, never a throw, when Decider is unavailable, the user is signed out or the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ available: false, reason: "402" }))))
    await expect(requestDeciderRedoJudgement(input)).resolves.toBeNull()
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })))
    await expect(requestDeciderRedoJudgement(input)).resolves.toBeNull()
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline") }))
    await expect(requestDeciderRedoJudgement(input)).resolves.toBeNull()
  })
})
