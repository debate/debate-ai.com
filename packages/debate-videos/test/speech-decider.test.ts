import { afterEach, describe, expect, it, vi } from "vitest"
import type { RoundSpeech } from "../src/lib/round-speeches"
import type { SpeechOutcomeSimulation } from "../src/lib/speech-outcomes"
import {
  altKeys,
  buildDeciderRedoInput,
  buildDeciderRedoRequest,
  parseDeciderRedoInput,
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
  const input = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow"] })!
  const { state, questions } = buildDeciderRedoRequest(input)

  it("asks which alternative is best as a choice, and one noul per version", () => {
    expect(Object.keys(questions)).toEqual(["best_redo", "aff_wins_as_given", "aff_wins_alt_1", "aff_wins_alt_2"])
    expect(questions.best_redo.type).toBe("choice")
    expect(Object.keys(questions.best_redo.criteria)).toEqual(altKeys(2))
    expect(questions.aff_wins_alt_2).toMatchObject({ type: "noul", criteria: { true: expect.any(String), false: expect.any(String) } })
  })

  it("puts the round and every version in state and names the speaker's side", () => {
    expect(JSON.stringify(state)).toContain("Two")
    expect(state.speaker_side).toBe("neg")
    expect(questions.best_redo.instructions).toContain("the negative")
  })
})

describe("requestDeciderRedoJudgement", () => {
  const input = buildDeciderRedoInput({ speeches, index: 3, simulation, panel: ["flow"] })!
  const judgement = { model: "m", fellBack: false, side: "neg", pick: [0.6, 0.4], affWin: { actual: 0.5, alternatives: [0.4, 0.6] }, route: "decider", pickIndex: 0, topProbability: 0.6, threshold: 0.5 }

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
