/**
 * @fileoverview Error paths and edge cases of the backend handlers, the case
 * prep module and the bot prompt that the happy-path suites don't reach.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { createPracticeVsAiBackend } from "../src/backend/handlers"
import { createInMemoryDebateStore } from "../src/backend/store"
import { createStaticModelClient } from "../src/backend/model-client"
import {
  buildFallbackCaseBrief,
  constructCasePrepPrompt,
  parseCaseBrief,
  prepareCaseBrief,
  sanitizePrepCards,
  sanitizePrepCases,
} from "../src/backend/case-prep"
import { DEFAULT_PRACTICE_TOPIC } from "../src/backend/round-plan"
import { constructPrompt } from "../src/backend/prompt"
import { getBotPersonality } from "../src/backend/personalities"
import type { DebateActor } from "../src/backend/types"

const actor: DebateActor = { userId: "user-1", email: "debater@example.com" }
const validBody = {
  botName: "Yoda",
  botLevel: "Legends",
  topic: "Should AI rule the world?",
  stance: "against",
  history: [],
}
const history = [{ sender: "User", text: "Opening.", phase: "Opening Statements" }]

afterEach(() => {
  vi.restoreAllMocks()
})

function quietConsole() {
  return vi.spyOn(console, "error").mockImplementation(() => {})
}

describe("handler error paths", () => {
  it("createDebate reports a non-Error store rejection as text", async () => {
    const store = createInMemoryDebateStore()
    store.createDebate = vi.fn().mockRejectedValue("disk full")
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.createDebate(actor, { ...validBody, phaseTimings: [] })
    expect(result.status).toBe(500)
    expect((result.body as { error: string }).error).toBe("Failed to create debate: disk full")
  })

  it("sendDebateMessage rejects a payload missing a required field", async () => {
    const backend = createPracticeVsAiBackend({ store: createInMemoryDebateStore(), model: null })
    const result = await backend.sendDebateMessage(actor, { ...validBody, botName: "", stance: "" })
    expect(result.status).toBe(400)
    expect((result.body as { error: string }).error).toContain("botName, stance")
  })

  it("sendDebateMessage tolerates a request with no history and creates a round", async () => {
    const store = createInMemoryDebateStore()
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient("Hmm.") })
    const { history: _omit, ...noHistory } = validBody
    const result = await backend.sendDebateMessage(actor, noHistory)
    expect(result.status).toBe(200)
    const debateId = (result.body as { debateId: string }).debateId
    expect((await store.getDebate(debateId))?.history).toEqual([{ sender: "Bot", text: "Hmm." }])
  })

  it("sendDebateMessage keeps the supplied debateId when the store cannot append", async () => {
    const store = createInMemoryDebateStore()
    store.appendMessage = undefined
    const createSpy = vi.spyOn(store, "createDebate")
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient("Reply.") })
    const result = await backend.sendDebateMessage(actor, { ...validBody, debateId: "existing-id", history })
    expect(result.status).toBe(200)
    expect((result.body as { debateId: string }).debateId).toBe("existing-id")
    expect(createSpy).not.toHaveBeenCalled()
  })

  it("judge still answers when the latest debate can't be read, and falls back to the default opponent", async () => {
    const log = quietConsole()
    const store = createInMemoryDebateStore()
    store.getLatestDebate = vi.fn().mockRejectedValue(new Error("read failed"))
    const saveTranscript = vi.fn().mockResolvedValue(undefined)
    store.saveTranscript = saveTranscript
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient("not json") })
    const result = await backend.judgeDebate(actor, { history })
    expect(result.status).toBe(200)
    expect(log).toHaveBeenCalledWith("[practice-vs-ai] failed to read latest debate:", expect.any(Error))
    expect(saveTranscript).toHaveBeenCalledWith(
      expect.objectContaining({ topic: "Debate vs Bot", opponentName: "AI Bot", debateType: "user_vs_bot" }),
    )
  })

  it("judge survives a failing outcome write and a failing transcript write", async () => {
    const log = quietConsole()
    const store = createInMemoryDebateStore()
    const created = await store.createDebate({
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "T",
      stance: "for",
      history: [],
      phaseTimings: [],
      createdAt: 1,
    })
    store.setOutcome = vi.fn().mockRejectedValue(new Error("write failed"))
    store.saveTranscript = vi.fn().mockRejectedValue(new Error("transcript failed"))
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient("not json") })
    const result = await backend.judgeDebate(actor, { debateId: created, history })
    expect(result.status).toBe(200)
    const messages = log.mock.calls.map((call) => String(call[0]))
    expect(messages).toContain("[practice-vs-ai] failed to store outcome:")
    expect(messages).toContain("[practice-vs-ai] failed to save transcript:")
  })

  it("judge returns the gamification award and swallows a failing award write", async () => {
    const log = quietConsole()
    const store = createInMemoryDebateStore()
    const award = { points: 10, action: "debate", badgesAwarded: [], newScore: 10 }
    store.getGamificationProfile = vi.fn().mockResolvedValue({ score: 0, badges: [] })
    store.applyGamificationAward = vi.fn().mockResolvedValue(award)
    const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient("not json") })
    const ok = await backend.judgeDebate(actor, { history })
    expect(ok.body).toMatchObject({ gamification: award })

    store.applyGamificationAward = vi.fn().mockRejectedValue(new Error("award failed"))
    const failed = await backend.judgeDebate(actor, { history })
    expect(failed.status).toBe(200)
    expect(failed.body).not.toHaveProperty("gamification")
    expect(log).toHaveBeenCalledWith("[practice-vs-ai] failed to apply gamification award:", expect.any(Error))
  })

  it("concede answers 500 when the debate can't be loaded", async () => {
    const store = createInMemoryDebateStore()
    store.getDebate = vi.fn().mockRejectedValue(new Error("load failed"))
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.concedeDebate(actor, { debateId: "d1" })
    expect(result).toEqual({ status: 500, body: { error: "Failed to load debate: load failed" } })

    store.getDebate = vi.fn().mockRejectedValue("weird")
    const text = await backend.concedeDebate(actor, { debateId: "d1" })
    expect((text.body as { error: string }).error).toBe("Failed to load debate: weird")
  })

  it("concede answers 500 when the outcome can't be stored", async () => {
    const store = createInMemoryDebateStore()
    const id = await store.createDebate({
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "T",
      stance: "for",
      history: [],
      phaseTimings: [],
      createdAt: 1,
    })
    store.setOutcome = vi.fn().mockRejectedValue(new Error("update failed"))
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.concedeDebate(actor, { debateId: id })
    expect(result).toEqual({ status: 500, body: { error: "Failed to update debate: update failed" } })
  })

  it("concede prefers a non-empty client transcript and hands back the award", async () => {
    const store = createInMemoryDebateStore()
    const id = await store.createDebate({
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "Stored topic",
      stance: "for",
      history: [{ sender: "User", text: "stored line" }],
      phaseTimings: [],
      createdAt: 1,
    })
    const award = { points: 1, action: "loss", badgesAwarded: [], newScore: 1 }
    const saveTranscript = vi.fn().mockResolvedValue(undefined)
    store.saveTranscript = saveTranscript
    store.getGamificationProfile = vi.fn().mockResolvedValue({ score: 0, badges: [] })
    store.applyGamificationAward = vi.fn().mockResolvedValue(award)
    const backend = createPracticeVsAiBackend({ store, model: null })

    const first = await backend.concedeDebate(actor, { debateId: id, history: [] })
    expect(first.body).toEqual({ message: "Debate conceded successfully", gamification: award })
    expect(saveTranscript).toHaveBeenLastCalledWith(
      expect.objectContaining({ history: [{ sender: "User", text: "stored line" }] }),
    )

    const client = [{ sender: "User", text: "client line" }]
    const result = await backend.concedeDebate(actor, { debateId: id, history: client })
    // The round's points were given the first time.
    expect(result.body).toEqual({ message: "Debate conceded successfully" })
    expect(saveTranscript).toHaveBeenLastCalledWith(expect.objectContaining({ history: client, result: "loss" }))
  })

  it("deleteDebate maps a non-Error failure to a 500 with its text", async () => {
    const store = createInMemoryDebateStore()
    store.deleteDebate = vi.fn().mockRejectedValue("boom")
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.deleteDebate(actor, "d1")
    expect(result).toEqual({ status: 500, body: { error: "Failed to remove the debate: boom" } })
  })

  it("prepareCase rejects a body missing its required fields", async () => {
    const backend = createPracticeVsAiBackend({ store: createInMemoryDebateStore(), model: null })
    const result = await backend.prepareCase(actor, { botName: "Yoda", botLevel: "x", topic: "", stance: "" })
    expect(result.status).toBe(400)
    expect((result.body as { error: string }).error).toContain("topic, stance")
  })
})

describe("saveDebrief validation and failures", () => {
  async function seeded() {
    const store = createInMemoryDebateStore()
    const id = await store.createDebate({
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "T",
      stance: "for",
      history: [],
      phaseTimings: [],
      createdAt: 1,
    })
    return { store, id }
  }

  it("rejects a missing personaId, a non-string personaId and a missing text", async () => {
    const { store, id } = await seeded()
    store.setDebrief = vi.fn()
    const backend = createPracticeVsAiBackend({ store, model: null })
    const noPersona = await backend.saveDebrief(actor, { debateId: id, personaId: undefined as never, text: "x" })
    expect(noPersona.status).toBe(400)
    const numericPersona = await backend.saveDebrief(actor, { debateId: id, personaId: 5 as never, text: "x" })
    expect(numericPersona.status).toBe(400)
    const noText = await backend.saveDebrief(actor, { debateId: id, personaId: "socratic", text: undefined as never })
    expect(noText.status).toBe(400)
    expect(store.setDebrief).not.toHaveBeenCalled()
  })

  it("reports a failing debate load and a failing debrief write as 500s", async () => {
    const { store, id } = await seeded()
    store.setDebrief = vi.fn().mockRejectedValue("nope")
    const backend = createPracticeVsAiBackend({ store, model: null })
    const write = await backend.saveDebrief(actor, { debateId: id, personaId: "socratic", text: "Debrief" })
    expect(write).toEqual({ status: 500, body: { error: "Failed to save the debrief: nope" } })

    store.getDebate = vi.fn().mockRejectedValue(new Error("gone"))
    const load = await backend.saveDebrief(actor, { debateId: id, personaId: "socratic", text: "Debrief" })
    expect(load).toEqual({ status: 500, body: { error: "Failed to load debate: gone" } })
  })

  it("answers 404 for a debate that doesn't exist", async () => {
    const { store } = await seeded()
    store.setDebrief = vi.fn()
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.saveDebrief(actor, { debateId: "missing", personaId: "socratic", text: "Debrief" })
    expect(result).toEqual({ status: 404, body: { error: "Debate not found" } })
  })
})

describe("case prep sanitizing", () => {
  it("returns no cards or cases for a non-array", () => {
    expect(sanitizePrepCards("nope")).toEqual([])
    expect(sanitizePrepCards(undefined)).toEqual([])
    expect(sanitizePrepCases({ title: "x" })).toEqual([])
  })

  it("keeps well-formed cases, clips fields and drops untitled or malformed entries", () => {
    const cases = sanitizePrepCases([
      { id: " c1 ", title: "  Michigan AB Aff  ", owner: "Michigan AB", side: "aff" },
      { title: "" },
      null,
      "string",
      { title: "Bare" },
      { title: "x".repeat(1000) },
    ])
    expect(cases).toHaveLength(3)
    expect(cases[0]).toEqual({ id: "c1", title: "Michigan AB Aff", owner: "Michigan AB", side: "aff" })
    expect(cases[1]).toEqual({ id: undefined, title: "Bare", owner: undefined, side: undefined })
    expect(cases[2].title).toHaveLength(300)
  })

  it("caps the number of cases", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ title: `Case ${i}` }))
    expect(sanitizePrepCases(many)).toHaveLength(6)
  })
})

describe("case prep prompt and parsing", () => {
  const input = { botName: "Yoda", botLevel: "", topic: "An unlisted topic about gardens", stance: "against" }

  it("renders case owners and sides, and card excerpts", () => {
    const prompt = constructCasePrepPrompt(
      { ...input, botLevel: "Hard" },
      [{ tag: "Tag", cite: "Doe 22", excerpt: "Quoted text", side: "neg" }, { tag: "Bare" }],
      [{ title: "Outline", owner: "Harvard", side: "neg" }, { title: "Plain" }],
    )
    expect(prompt).toContain('"Quoted text"')
    expect(prompt).toContain("- Outline (Harvard) [neg]")
    expect(prompt).toContain("- Plain")
    expect(prompt).toContain("Hard-level")
    expect(prompt).toContain("debates the Against side")
  })

  it("falls back to the persona's own level and explains an evidence-free round", () => {
    const prompt = constructCasePrepPrompt({ ...input, evidence: "without" }, [], [])
    expect(prompt).toContain(`${getBotPersonality("Yoda").level}-level`)
    expect(prompt).toContain("debated without evidence")
    expect(prompt).toContain("(none found)")
  })

  it("rejects replies that are not a usable brief", () => {
    expect(parseCaseBrief("no braces at all", 2)).toBeNull()
    expect(parseCaseBrief("{ not: json }", 2)).toBeNull()
    expect(parseCaseBrief("{}", 2)).toBeNull()
    expect(parseCaseBrief('{"yourArguments": "x", "opponentArguments": [null, {"claim": ""}]}', 2)).toBeNull()
  })

  it("parses a reply wrapped in prose, clipping and de-duplicating card indexes", () => {
    const brief = parseCaseBrief(
      'Here you go: {"summary":"S","yourArguments":[{"claim":"A","warrant":"W","cardIndexes":[1,1,-1,9,"0",0]}],"opponentArguments":[{"claim":"B","cardIndexes":"all"}]} done',
      2,
    )
    expect(brief).toEqual({
      summary: "S",
      yourArguments: [{ claim: "A", warrant: "W", cardIndexes: [1, 0] }],
      opponentArguments: [{ claim: "B", warrant: "", cardIndexes: [] }],
      generated: true,
    })
  })

  it("uses a side the preset topic doesn't pin when sorting cards, flipping for an Against debater", () => {
    const brief = buildFallbackCaseBrief(input, [
      { tag: "One", excerpt: "e1" },
      { tag: "Two", cite: "Doe" },
      { tag: "Three", side: "A" },
      { tag: "Four", side: "n" },
      { tag: "Five" },
    ])
    expect(brief.generated).toBe(false)
    expect(brief.summary).toContain("Found 5 cards")
    // "against" => the debater is not the affirmative.
    expect(brief.yourArguments.map((a) => a.claim)).toEqual(["Two", "Four"])
    expect(brief.opponentArguments.map((a) => a.claim)).toEqual(["One", "Three", "Five"])
    expect(brief.opponentArguments[0].warrant).toBe("e1")
    expect(brief.yourArguments[0].warrant).toBe("Doe")
  })

  it("stops adding to a side once it holds four arguments", () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({ tag: `Card ${i}`, side: "aff" }))
    const brief = buildFallbackCaseBrief({ ...input, stance: "for" }, cards)
    expect(brief.yourArguments).toHaveLength(4)
    expect(brief.opponentArguments).toHaveLength(0)
  })

  it("says no cards matched, and uses the singular for one card", () => {
    expect(buildFallbackCaseBrief(input, []).summary).toContain("No evidence cards matched")
    expect(buildFallbackCaseBrief(input, [{ tag: "Only" }]).summary).toContain("Found 1 card ")
  })

  it("builds a brief from preset positions when a known topic has no cards", () => {
    const brief = buildFallbackCaseBrief(
      { botName: "Yoda", botLevel: "x", topic: DEFAULT_PRACTICE_TOPIC, stance: "for" },
      [],
    )
    expect(brief.generated).toBe(false)
    expect(brief.summary).toContain("Yoda will run the Against side")
    expect(brief.yourArguments.length).toBeGreaterThan(0)
    expect(brief.opponentArguments.length).toBeGreaterThan(0)
    expect(brief.yourArguments[0].cardIndexes).toEqual([])
  })

  it("prepareCaseBrief ignores cards for an evidence-free round and falls back when the model throws", async () => {
    const log = quietConsole()
    const generateText = vi.fn().mockRejectedValue(new Error("model down"))
    const brief = await prepareCaseBrief(
      { generateText } as never,
      { ...input, evidence: "without", cards: [{ tag: "Ignored" }], cases: [{ title: "Ignored" }] },
    )
    expect(generateText.mock.calls[0][0]).not.toContain("Ignored")
    expect(brief.generated).toBe(false)
    expect(brief.yourArguments).toEqual([])
    expect(log).toHaveBeenCalled()
  })

  it("prepareCaseBrief falls back to the cards when the model's reply is unusable", async () => {
    const brief = await prepareCaseBrief(createStaticModelClient("gibberish"), {
      ...input,
      cards: [{ tag: "Real card", side: "neg" }],
    })
    expect(brief.generated).toBe(false)
    expect(brief.yourArguments.map((a) => a.claim)).toEqual(["Real card"])
  })
})

describe("constructPrompt levels and phases", () => {
  const base = getBotPersonality("Yoda")
  const turn = (level: string, phase?: string) =>
    constructPrompt(
      { ...base, level },
      "Topic",
      [
        { sender: "User", text: "Point", phase },
        { sender: "Bot", text: "Reply" },
        { sender: "User", text: "Another point", phase },
      ],
      "for",
      "",
      0,
    )

  it.each([
    ["Easy", "simple, accessible language"],
    ["Hard", "complex, evidence-based"],
    ["Expert", "highly sophisticated"],
    ["Unknown", "clear and balanced language"],
  ])("gives %s bots their own level instruction", (level, snippet) => {
    expect(turn(level, "Opening Statement")).toContain(snippet)
  })

  it("maps round-screen phase labels onto their own instruction", () => {
    expect(turn("Medium", "Closing Statements")).toContain("This is the Closing Statement phase")
    expect(turn("Medium", "Cross-Examination")).toContain("This is the Cross Examination phase")
    expect(turn("Medium", "Opening Statements")).toContain("Respond to the user’s opening statement")
    expect(turn("Medium", "First Rebuttal")).toContain("This is the Cross Examination phase")
  })

  it("falls back to a generic phase instruction for an unknown phase", () => {
    expect(turn("Medium", "Rebuttals")).toContain("This is the Rebuttals phase")
  })

  it("stands in a placeholder for an empty last message and skips the style inference", () => {
    const prompt = constructPrompt(
      base,
      "Topic",
      [{ sender: "User", text: "   " }, { sender: "Bot", text: "x" }, { sender: "User", text: "" }],
      "against",
      "extra context",
      120,
    )
    expect(prompt).toContain("It appears you didn’t say anything.")
    expect(prompt).toContain("Additional context: extra context")
    expect(prompt).toContain("Limit your response to 120 words.")
  })

  it("opens with the debater's first speech when the debater went first, but not a bot line", () => {
    const withUser = constructPrompt(base, "Topic", [{ sender: "User", text: "My opening" }], "against", "", 0)
    expect(withUser).toContain('"My opening"')
    const withBot = constructPrompt(base, "Topic", [{ sender: "Bot", text: "Bot opening" }], "against", "", 0)
    expect(withBot).not.toContain("Bot opening")
  })
})
