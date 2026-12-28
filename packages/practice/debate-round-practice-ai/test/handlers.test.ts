/**
 * Guards the port of the four gin handlers in Go
 * `backend/controllers/debatevsbot_controller.go`, driven against the
 * package's in-memory store.
 */
import { describe, expect, it, vi } from "vite-plus/test"
import { createPracticeVsAiBackend, toClientPhaseTimings, toStoredPhaseTimings } from "../src/backend/handlers"
import { createInMemoryDebateStore } from "../src/backend/store"
import { createStaticModelClient } from "../src/backend/model-client"
import { MAX_LIVE_TRANSCRIPT_CHARS } from "../src/backend/record-validation"
import type { DebateActor } from "../src/backend/types"

const actor: DebateActor = { userId: "user-1", email: "debater@example.com" }

const scorecard = JSON.stringify({
  opening_statement: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
  cross_examination: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
  answers: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
  closing: { user: { score: 9, reason: "" }, bot: { score: 6, reason: "" } },
  total: { user: 36, bot: 24 },
  verdict: { winner: "User", reason: "", congratulations: "", opponent_analysis: "" },
})

function setup(reply = "A bot argument.") {
  const store = createInMemoryDebateStore()
  const backend = createPracticeVsAiBackend({ store, model: createStaticModelClient(reply) })
  return { store, backend }
}

const validCreate = {
  botName: "Yoda",
  botLevel: "Legends",
  topic: "Should AI rule the world?",
  stance: "against",
  history: [],
  phaseTimings: [{ name: "Opening Statements", time: 240 }],
}

describe("phase-timing conversion", () => {
  it("splits and recombines one duration, as the Go controller did", () => {
    const stored = toStoredPhaseTimings([{ name: "Opening Statements", time: 240 }])
    expect(stored).toEqual([{ name: "Opening Statements", userTime: 240, botTime: 240 }])
    expect(toClientPhaseTimings(stored)).toEqual([{ name: "Opening Statements", time: 240 }])
  })

  it("treats missing timings as none", () => {
    expect(toStoredPhaseTimings(undefined)).toEqual([])
    expect(toClientPhaseTimings(undefined)).toEqual([])
  })
})

describe("createDebate", () => {
  it("persists the round and echoes it back", async () => {
    const { backend, store } = setup()
    const result = await backend.createDebate(actor, validCreate)
    expect(result.status).toBe(200)
    const body = result.body as { debateId: string; phaseTimings: unknown }
    expect(body.debateId).toBeTruthy()
    expect(body.phaseTimings).toEqual([{ name: "Opening Statements", userTime: 240, botTime: 240 }])

    const stored = await store.getDebate(body.debateId)
    expect(stored?.email).toBe(actor.email)
    expect(stored?.topic).toBe(validCreate.topic)
  })

  it("keeps the chosen arguments with the round, without the evidence cards", async () => {
    const { backend, store } = setup()
    const plan = {
      evidence: "with" as const,
      userArguments: [{ title: "Uninsured Deaths advantage", kind: "advantage" }],
      botArguments: [{ title: "Spending DA" }],
      cards: [{ tag: "Card", cite: "Smith 24" }],
    }
    const result = await backend.createDebate(actor, { ...validCreate, plan })
    const stored = await store.getDebate((result.body as { debateId: string }).debateId)
    expect(stored?.plan?.userArguments.map((a) => a.title)).toEqual(["Uninsured Deaths advantage"])
    expect(stored?.plan?.botArguments.map((a) => a.title)).toEqual(["Spending DA"])
    expect(stored?.plan).not.toHaveProperty("cards")
  })

  it("stores no plan when the request has none", async () => {
    const { backend, store } = setup()
    const result = await backend.createDebate(actor, validCreate)
    const stored = await store.getDebate((result.body as { debateId: string }).debateId)
    expect(stored).not.toHaveProperty("plan")
  })

  it("rejects a payload missing a gin-required field", async () => {
    const { backend } = setup()
    const result = await backend.createDebate(actor, { ...validCreate, topic: "" })
    expect(result.status).toBe(400)
    expect((result.body as { error: string }).error).toContain("topic")
  })

  it("surfaces a store failure as a 500", async () => {
    const store = createInMemoryDebateStore()
    store.createDebate = vi.fn().mockRejectedValue(new Error("db down"))
    const backend = createPracticeVsAiBackend({ store, model: null })
    const result = await backend.createDebate(actor, validCreate)
    expect(result.status).toBe(500)
    expect((result.body as { error: string }).error).toContain("db down")
  })
})

describe("sendDebateMessage", () => {
  it("stores both sides' turns, not only the bot's", async () => {
    const { backend, store } = setup("Reasoned, my answer is.")
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId

    const result = await backend.sendDebateMessage(actor, {
      ...validCreate,
      debateId,
      history: [{ sender: "User", text: "Opening.", phase: "Opening Statements" }],
      context: "Make your statement",
    })
    expect(result.status).toBe(200)
    expect((result.body as { response: string }).response).toBe("Reasoned, my answer is.")

    const stored = await store.getDebate(debateId)
    expect(stored?.history).toEqual([
      { sender: "User", text: "Opening.", phase: "Opening Statements" },
      { sender: "Bot", text: "Reasoned, my answer is." },
    ])
  })

  it("doesn't duplicate earlier turns, and never cuts a longer stored transcript short", async () => {
    const { backend, store } = setup("Reply.")
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    const first = { sender: "User", text: "One." }
    await backend.sendDebateMessage(actor, { ...validCreate, debateId, history: [first] })
    const history = [first, { sender: "Bot", text: "Reply.", phase: "Opening Statements" }, { sender: "User", text: "Two." }]
    await backend.sendDebateMessage(actor, { ...validCreate, debateId, history })
    const full = [...history, { sender: "Bot", text: "Reply." }]
    expect((await store.getDebate(debateId))?.history).toEqual(full)

    await backend.sendDebateMessage(actor, { ...validCreate, debateId, history: [first] })
    expect((await store.getDebate(debateId))?.history).toEqual(full)
  })

  it("falls back to appending the bot's turn when the client's transcript can't be stored", async () => {
    const { backend, store } = setup("Reply.")
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    const history = [{ sender: "User", text: "x".repeat(MAX_LIVE_TRANSCRIPT_CHARS) }]
    const result = await backend.sendDebateMessage(actor, { ...validCreate, debateId, history })
    expect(result.status).toBe(200)
    expect((await store.getDebate(debateId))?.history).toEqual([{ sender: "Bot", text: "Reply." }])
  })

  it("still answers when persisting the turn fails", async () => {
    const { backend, store } = setup("Still answering.")
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    store.saveHistory = vi.fn().mockRejectedValue(new Error("db down"))

    const history = [{ sender: "User", text: "Opening." }]
    const result = await backend.sendDebateMessage(actor, { ...validCreate, debateId, history })
    expect(store.saveHistory).toHaveBeenCalledOnce()
    expect(result.status).toBe(200)
    expect((result.body as { response: string }).response).toBe("Still answering.")
  })

  it("creates a round on the fly when no debateId is supplied", async () => {
    const { backend, store } = setup()
    const result = await backend.sendDebateMessage(actor, validCreate)
    const debateId = (result.body as { debateId: string }).debateId
    expect(debateId).toBeTruthy()
    expect((await store.getDebate(debateId))?.history).toHaveLength(1)
  })

  it("keeps the plan on a round it creates on the fly", async () => {
    const { backend, store } = setup()
    const result = await backend.sendDebateMessage(actor, {
      ...validCreate,
      plan: { evidence: "without", userArguments: [], botArguments: [{ title: "Politics DA" }] },
    })
    const stored = await store.getDebate((result.body as { debateId: string }).debateId)
    expect(stored?.plan?.botArguments).toEqual([{ title: "Politics DA" }])
  })
})

describe("judgeDebate", () => {
  it("stores the verdict and scores the round", async () => {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId

    const result = await backend.judgeDebate(actor, {
      debateId,
      history: [{ sender: "User", text: "Closing.", phase: "Closing Statements" }],
    })
    expect(result.status).toBe(200)
    expect((result.body as { result: string }).result).toBe(scorecard)
    expect((await store.getDebate(debateId))?.outcome).toBe(scorecard)

    // A win over a bot is worth 50 points and the FirstWin badge.
    const profile = await store.getGamificationProfile!(actor.userId)
    expect(profile?.score).toBe(50)
    expect(profile?.badges).toContain("FirstWin")
    expect(profile?.badges).toContain("Novice")

    // The response echoes the same award back for the scorecard to show.
    const award = (result.body as { gamification?: { newScore: number; badgesAwarded: string[] } })
      .gamification
    expect(award?.newScore).toBe(50)
    expect(award?.badgesAwarded).toEqual(["FirstWin", "Novice"])
  })

  it("falls back to the user's latest round when no debateId is given", async () => {
    const { backend, store } = setup(scorecard)
    await backend.createDebate(actor, validCreate)
    await backend.judgeDebate(actor, { history: [{ sender: "User", text: "Closing." }] })
    expect((await store.getLatestDebate(actor.email))?.outcome).toBe(scorecard)
  })

  it("passes the requested feedback style to the judge prompt", async () => {
    const model = { generateText: vi.fn().mockResolvedValue(scorecard) }
    const backend = createPracticeVsAiBackend({ store: createInMemoryDebateStore(), model })
    await backend.judgeDebate(actor, {
      history: [{ sender: "User", text: "Closing." }],
      feedbackStyle: "devils-advocate",
    })
    await backend.judgeDebate(actor, { history: [{ sender: "User", text: "Closing." }] })
    expect(model.generateText.mock.calls[0][0]).toContain("Feedback style — Devil's Advocate:")
    expect(model.generateText.mock.calls[1][0]).not.toContain("Feedback style")
  })

  it("stores the resolved feedback style with the verdict", async () => {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    const history = [{ sender: "User", text: "Closing." }]

    await backend.judgeDebate(actor, { debateId, history, feedbackStyle: "socratic" })
    expect((await store.getDebate(debateId))?.judgeFeedbackStyle).toBe("socratic")

    // No style, or one the judge doesn't know, is judged — and stored — as Standard.
    await backend.judgeDebate(actor, { debateId, history, feedbackStyle: "made-up" })
    expect((await store.getDebate(debateId))?.judgeFeedbackStyle).toBe("standard")
    await backend.judgeDebate(actor, { debateId, history })
    expect((await store.getDebate(debateId))?.judgeFeedbackStyle).toBe("standard")
  })

  it("clears a stored feedback style when the round is then conceded", async () => {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    await backend.judgeDebate(actor, { debateId, history: [{ sender: "User", text: "x" }], feedbackStyle: "socratic" })
    await backend.concedeDebate(actor, { debateId })
    const debate = await store.getDebate(debateId)
    expect(debate?.outcome).toBe("User conceded")
    expect(debate?.judgeFeedbackStyle).toBeUndefined()
  })

  it("rejects a payload with no transcript", async () => {
    const { backend } = setup()
    const result = await backend.judgeDebate(actor, {} as never)
    expect(result.status).toBe(400)
  })
})

describe("concedeDebate", () => {
  it("marks the round conceded and scores it as a loss", async () => {
    const { backend, store } = setup()
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId

    const result = await backend.concedeDebate(actor, { debateId, history: [] })
    expect(result.status).toBe(200)
    expect((await store.getDebate(debateId))?.outcome).toBe("User conceded")
    // A loss still earns the 10 participation points, but no FirstWin.
    const profile = await store.getGamificationProfile!(actor.userId)
    expect(profile?.score).toBe(10)
    expect(profile?.badges).not.toContain("FirstWin")

    const award = (result.body as { gamification?: { newScore: number; points: number } }).gamification
    // A loss over the 10-point Novice threshold still earns that badge, just not FirstWin.
    expect(award).toEqual({ points: 10, action: "debate_loss", badgesAwarded: ["Novice"], newScore: 10 })
  })

  it("gives a round's points once, however often it is finished", async () => {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    const history = [{ sender: "User", text: "My case." }]

    const first = await backend.concedeDebate(actor, { debateId, history })
    expect(first.body).toHaveProperty("gamification")
    const again = await backend.concedeDebate(actor, { debateId, history })
    expect(again).toEqual({ status: 200, body: { message: "Debate conceded successfully" } })
    const judged = await backend.judgeDebate(actor, { debateId, history })
    expect(judged.body).toEqual({ result: scorecard })
    expect((await store.getGamificationProfile!(actor.userId))?.score).toBe(10)

    // Another round still earns its own.
    const next = await backend.createDebate(actor, validCreate)
    await backend.judgeDebate(actor, { debateId: (next.body as { debateId: string }).debateId, history })
    expect((await store.getGamificationProfile!(actor.userId))?.score).toBe(60)
  })

  it("gives a judged round's points once when it is judged again", async () => {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    const debateId = (created.body as { debateId: string }).debateId
    const request = { debateId, history: [{ sender: "User", text: "My case." }] }
    await backend.judgeDebate(actor, request)
    const again = await backend.judgeDebate(actor, request)
    expect(again.body).toEqual({ result: scorecard })
    expect((await store.getGamificationProfile!(actor.userId))?.score).toBe(50)
  })

  it("still gives the award when the store doesn't say whether the round was finished", async () => {
    const store = createInMemoryDebateStore()
    const silent = { ...store, setOutcome: async (...args: Parameters<typeof store.setOutcome>) => void (await store.setOutcome(...args)) }
    const backend = createPracticeVsAiBackend({ store: silent, model: createStaticModelClient("") })
    const created = await backend.createDebate(actor, validCreate)
    const result = await backend.concedeDebate(actor, { debateId: (created.body as { debateId: string }).debateId })
    expect(result.body).toHaveProperty("gamification")
  })

  it("omits gamification from the response when the store doesn't implement the hooks", async () => {
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      async getDebate() {
        return {
          id: "id-1",
          email: actor.email,
          botName: "Yoda",
          botLevel: "Legends",
          topic: "Topic",
          stance: "for",
          history: [],
          phaseTimings: [],
          outcome: "",
          createdAt: 0,
        }
      },
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const backend = createPracticeVsAiBackend({ store: bareStore, model: createStaticModelClient("") })

    const result = await backend.concedeDebate(actor, { debateId: "id-1", history: [] })
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ message: "Debate conceded successfully" })
  })

  it("404s on an unknown debate", async () => {
    const { backend } = setup()
    const result = await backend.concedeDebate(actor, { debateId: "nope" })
    expect(result.status).toBe(404)
  })

  it("requires a debateId", async () => {
    const { backend } = setup()
    const result = await backend.concedeDebate(actor, {} as never)
    expect(result.status).toBe(400)
  })
})

describe("listDebates", () => {
  it("returns the actor's past debates, newest first", async () => {
    const { backend, store } = setup()
    const base = {
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "older",
      stance: "for",
      history: [],
      phaseTimings: [],
    }
    await store.createDebate({ ...base, topic: "older", createdAt: 100 })
    await store.createDebate({ ...base, topic: "newer", createdAt: 200 })

    const result = await backend.listDebates(actor)
    expect(result.status).toBe(200)
    const debates = (result.body as { debates: { topic: string }[] }).debates
    expect(debates.map((d) => d.topic)).toEqual(["newer", "older"])
  })

  it("pages through a store that can page, 50 rounds at a time", async () => {
    const { backend, store } = setup()
    const base = { email: actor.email, botName: "Yoda", botLevel: "Legends", stance: "for", history: [], phaseTimings: [] }
    for (let i = 0; i < 51; i++) await store.createDebate({ ...base, topic: `round ${i}`, createdAt: i })

    const first = await backend.listDebates(actor)
    const page = first.body as { debates: { topic: string }[]; nextCursor?: string }
    expect(page.debates).toHaveLength(50)
    expect(page.debates[0].topic).toBe("round 50")
    expect(page.nextCursor).toEqual(expect.any(String))

    const second = await backend.listDebates(actor, { cursor: ` ${page.nextCursor} ` })
    expect(second).toEqual({ status: 200, body: { debates: [expect.objectContaining({ topic: "round 0" })] } })
  })

  it("answers 400 for a cursor the store can't read, and rethrows other failures", async () => {
    const { backend } = setup()
    const result = await backend.listDebates(actor, { cursor: "garbage" })
    expect(result.status).toBe(400)
    expect((result.body as { error: string }).error).toContain("Reload Debate History")

    const failing = createPracticeVsAiBackend({
      store: { ...createInMemoryDebateStore(), listDebatePage: async () => Promise.reject(new Error("D1 down")) },
      model: null,
    })
    await expect(failing.listDebates(actor)).rejects.toThrow("D1 down")
  })

  it("treats a store without paging as one page: a cursor reaches nothing older", async () => {
    const store = createInMemoryDebateStore()
    const { listDebatePage: _paging, ...unpaged } = store
    await store.createDebate({ email: actor.email, botName: "Yoda", botLevel: "", topic: "only", stance: "for", history: [], phaseTimings: [], createdAt: 1 })
    const backend = createPracticeVsAiBackend({ store: unpaged, model: null })
    expect((await backend.listDebates(actor)).body).toEqual({ debates: [expect.objectContaining({ topic: "only" })] })
    expect(await backend.listDebates(actor, { cursor: "anything" })).toEqual({ status: 200, body: { debates: [] } })
  })

  it("returns an empty list for a store without listDebates", async () => {
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      async getDebate() {
        return null
      },
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const backend = createPracticeVsAiBackend({ store: bareStore, model: null })
    const result = await backend.listDebates(actor)
    expect(result).toEqual({ status: 200, body: { debates: [] } })
  })
})

describe("getHistoryDebate", () => {
  const base = {
    email: actor.email,
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [{ sender: "User", text: "Tariffs raise prices." }],
    phaseTimings: [],
    createdAt: 100,
  }

  it("returns the actor's round with its transcript", async () => {
    const { backend, store } = setup()
    const id = await store.createDebate(base)
    const result = await backend.getHistoryDebate(actor, ` ${id} `)
    expect(result.status).toBe(200)
    expect(result.body).toEqual({ debate: { ...base, id } })
  })

  it("answers 404 for an unknown id, a removed round or another user's round", async () => {
    const { backend, store } = setup()
    const theirs = await store.createDebate({ ...base, email: "someone@example.com" })
    const removed = await store.createDebate(base)
    await backend.deleteDebate(actor, removed)
    for (const id of ["nope", removed, theirs]) {
      expect(await backend.getHistoryDebate(actor, id)).toEqual({
        status: 404,
        body: { error: "This round isn't in your account." },
      })
    }
  })

  it("rejects a missing, blank or malformed id", async () => {
    const { backend } = setup()
    for (const id of [null, undefined, "", "   ", 42, "a/b", "x".repeat(65)]) {
      expect((await backend.getHistoryDebate(actor, id)).status).toBe(400)
    }
  })

  it("answers 404 for a store that keeps nothing", async () => {
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      async getDebate() {
        return null
      },
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const backend = createPracticeVsAiBackend({ store: bareStore, model: null })
    expect((await backend.getHistoryDebate(actor, "id-1")).status).toBe(404)
  })
})

describe("deleteDebate", () => {
  const base = {
    email: actor.email,
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [],
    phaseTimings: [],
    createdAt: 100,
  }

  it("removes the actor's debate so it no longer lists", async () => {
    const { backend, store } = setup()
    const id = await store.createDebate(base)
    expect(await backend.deleteDebate(actor, id)).toEqual({ status: 200, body: { deleted: true } })
    expect(await store.getDebate(id)).toBeNull()
    const listed = await backend.listDebates(actor)
    expect((listed.body as { debates: unknown[] }).debates).toEqual([])
  })

  it("answers 404 for an unknown id, a second removal, or another user's debate", async () => {
    const { backend, store } = setup()
    const theirs = await store.createDebate({ ...base, email: "someone@example.com" })
    const mine = await store.createDebate(base)
    await backend.deleteDebate(actor, mine)

    for (const id of ["nope", mine, theirs]) {
      const result = await backend.deleteDebate(actor, id)
      expect(result.status).toBe(404)
      expect(result.body).toEqual({ error: "This round is no longer in your account." })
    }
    expect(await store.getDebate(theirs)).not.toBeNull()
  })

  it("rejects a missing or blank id", async () => {
    const { backend } = setup()
    for (const id of [null, undefined, "", "   ", 42]) {
      expect((await backend.deleteDebate(actor, id)).status).toBe(400)
    }
  })

  it("answers { deleted: false } for a store that keeps nothing", async () => {
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      async getDebate() {
        return null
      },
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const backend = createPracticeVsAiBackend({ store: bareStore, model: null })
    expect(await backend.deleteDebate(actor, "id-1")).toEqual({ status: 200, body: { deleted: false } })
  })

  it("describes a store failure as a 500", async () => {
    const store = {
      ...createInMemoryDebateStore(),
      async deleteDebate(): Promise<boolean> {
        throw new Error("D1 unavailable")
      },
    }
    const backend = createPracticeVsAiBackend({ store, model: null })
    expect(await backend.deleteDebate(actor, "1")).toEqual({
      status: 500,
      body: { error: "Failed to remove the debate: D1 unavailable" },
    })
  })
})

describe("saveTranscript", () => {
  const opening = { sender: "User", text: "Opening.", phase: "Opening Statements" }
  const started = async () => {
    const { backend, store } = setup("Reply.")
    const created = await backend.createDebate(actor, validCreate)
    return { backend, store, debateId: (created.body as { debateId: string }).debateId }
  }

  it("keeps a speech the bot hasn't answered, and the next turn builds on it", async () => {
    const { backend, store, debateId } = await started()
    const result = await backend.saveTranscript(actor, { debateId, history: [{ ...opening, extra: 1 } as never] })
    expect(result).toEqual({ status: 200, body: { saved: true } })
    expect((await store.getDebate(debateId))?.history).toEqual([opening])

    await backend.sendDebateMessage(actor, { ...validCreate, debateId, history: [opening] })
    expect((await store.getDebate(debateId))?.history).toEqual([opening, { sender: "Bot", text: "Reply." }])
  })

  it("changes nothing when it arrives after a longer transcript", async () => {
    const { backend, store, debateId } = await started()
    await backend.sendDebateMessage(actor, { ...validCreate, debateId, history: [opening] })
    const result = await backend.saveTranscript(actor, { debateId, history: [opening] })
    expect(result).toEqual({ status: 200, body: { saved: false } })
    expect((await store.getDebate(debateId))?.history).toHaveLength(2)
  })

  it("answers saved: false for an unknown round and for a store that keeps nothing", async () => {
    const { backend, store } = await started()
    const unknown = await backend.saveTranscript(actor, { debateId: "missing", history: [opening] })
    expect(unknown).toEqual({ status: 200, body: { saved: false } })
    delete store.saveHistory
    const guest = await backend.saveTranscript(actor, { debateId: "guest_1", history: [opening] })
    expect(guest).toEqual({ status: 200, body: { saved: false } })
  })

  it.each([
    ["no body", null],
    ["no debateId", { history: [opening] }],
    ["a numeric debateId", { debateId: 7, history: [opening] }],
    ["an empty history", { debateId: "x", history: [] }],
    ["a malformed line", { debateId: "x", history: [{ sender: "User" }] }],
    ["a runaway transcript", { debateId: "x", history: [{ sender: "User", text: "x".repeat(MAX_LIVE_TRANSCRIPT_CHARS) }] }],
  ])("rejects %s", async (_name, body) => {
    const { backend } = await started()
    expect((await backend.saveTranscript(actor, body as never)).status).toBe(400)
  })

  it("reports a failed write as a 500", async () => {
    const { backend, store, debateId } = await started()
    store.saveHistory = vi.fn().mockRejectedValue(new Error("db down"))
    const result = await backend.saveTranscript(actor, { debateId, history: [opening] })
    expect(result.status).toBe(500)
    expect((result.body as { error: string }).error).toContain("db down")
  })
})

describe("saveDebrief", () => {
  async function createRound(store: ReturnType<typeof createInMemoryDebateStore>) {
    return store.createDebate({
      email: actor.email,
      botName: "Yoda",
      botLevel: "Legends",
      topic: "Should AI rule the world?",
      stance: "against",
      history: [],
      phaseTimings: [],
      createdAt: 100,
    })
  }

  it("keeps the debrief with the round, trimmed, and returns it", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)

    const result = await backend.saveDebrief(actor, { debateId: id, personaId: " socratic ", text: "  Weigh earlier.  " })

    expect(result.status).toBe(200)
    const body = result.body as { saved: boolean; debrief: { personaId: string; text: string; savedAt: number } }
    expect(body.saved).toBe(true)
    expect(body.debrief).toMatchObject({ personaId: "socratic", text: "Weigh earlier." })
    expect(Number.isInteger(body.debrief.savedAt)).toBe(true)
    expect((await store.getDebate(id))?.debrief).toEqual(body.debrief)
  })

  it("replaces an earlier debrief instead of keeping both", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "First." })
    await backend.saveDebrief(actor, { debateId: id, personaId: "fact-checker", text: "Second." })
    expect((await store.getDebate(id))?.debrief).toMatchObject({ personaId: "fact-checker", text: "Second." })
  })

  it("keeps writtenAt with the debrief", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "Hi.", writtenAt: 5_000 })
    expect((await store.getDebate(id))?.debrief).toMatchObject({ text: "Hi.", writtenAt: 5_000 })
  })

  it("keeps the later-written debrief when an older one arrives last", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)
    await backend.saveDebrief(actor, { debateId: id, personaId: "socratic", text: "Newer.", writtenAt: 2_000 })

    const late = await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "Older.", writtenAt: 1_000 })

    expect(late).toEqual({ status: 200, body: { saved: false, superseded: true } })
    expect((await store.getDebate(id))?.debrief).toMatchObject({ personaId: "socratic", text: "Newer.", writtenAt: 2_000 })
  })

  it("replaces on an equal or later writtenAt, and when either save has none", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "A.", writtenAt: 2_000 })
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "B.", writtenAt: 2_000 })
    expect((await store.getDebate(id))?.debrief?.text).toBe("B.")
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "C." })
    expect((await store.getDebate(id))?.debrief?.text).toBe("C.")
    await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "D.", writtenAt: 1 })
    expect((await store.getDebate(id))?.debrief?.text).toBe("D.")
  })

  it("answers superseded when the store's own re-check keeps a newer debrief", async () => {
    const store = createInMemoryDebateStore()
    const id = await createRound(store)
    const racing = { ...store, setDebrief: vi.fn(async () => false as const) }
    const backend = createPracticeVsAiBackend({ store: racing, model: null })
    const result = await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "Hi.", writtenAt: 9 })
    expect(result).toEqual({ status: 200, body: { saved: false, superseded: true } })
  })

  it("answers saved: false for a store that keeps no debriefs, without looking the round up", async () => {
    const getDebate = vi.fn(async () => null)
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      getDebate,
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const backend = createPracticeVsAiBackend({ store: bareStore, model: null })
    const result = await backend.saveDebrief(actor, { debateId: "guest_1", personaId: "standard", text: "Hi." })
    expect(result).toEqual({ status: 200, body: { saved: false } })
    expect(getDebate).not.toHaveBeenCalled()
  })

  it("404s on an unknown debate", async () => {
    const { backend } = setup()
    const result = await backend.saveDebrief(actor, { debateId: "missing", personaId: "standard", text: "Hi." })
    expect(result.status).toBe(404)
  })

  it.each([
    ["a missing debateId", { personaId: "standard", text: "Hi." }],
    ["a blank personaId", { debateId: "x", personaId: "  ", text: "Hi." }],
    ["an over-long personaId", { debateId: "x", personaId: "p".repeat(65), text: "Hi." }],
    ["blank text", { debateId: "x", personaId: "standard", text: "   " }],
    ["non-string text", { debateId: "x", personaId: "standard", text: 42 }],
    ["a fractional writtenAt", { debateId: "x", personaId: "standard", text: "Hi.", writtenAt: 1.5 }],
    ["a zero writtenAt", { debateId: "x", personaId: "standard", text: "Hi.", writtenAt: 0 }],
    ["a string writtenAt", { debateId: "x", personaId: "standard", text: "Hi.", writtenAt: "now" }],
  ])("400s on %s", async (_label, body) => {
    const { backend } = setup()
    const result = await backend.saveDebrief(actor, body as never)
    expect(result.status).toBe(400)
  })

  it("413s on a debrief over the length cap and stores nothing", async () => {
    const { store, backend } = setup()
    const id = await createRound(store)
    const result = await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "x".repeat(8_001) })
    expect(result.status).toBe(413)
    expect((await store.getDebate(id))?.debrief).toBeUndefined()
  })

  it("500s when the store fails to write", async () => {
    const store = createInMemoryDebateStore()
    const id = await createRound(store)
    const failing = { ...store, setDebrief: vi.fn(async () => { throw new Error("disk full") }) }
    const backend = createPracticeVsAiBackend({ store: failing, model: null })
    const result = await backend.saveDebrief(actor, { debateId: id, personaId: "standard", text: "Hi." })
    expect(result).toEqual({ status: 500, body: { error: "Failed to save the debrief: disk full" } })
  })
})

describe("linkDebateDoc", () => {
  const base = {
    email: actor.email,
    botName: "Yoda",
    botLevel: "Legends",
    topic: "Tariffs",
    stance: "for",
    history: [],
    phaseTimings: [],
    createdAt: 100,
  }

  it("keeps the doc id with the actor's round, replacing an earlier one", async () => {
    const { backend, store } = setup()
    const id = await store.createDebate(base)
    expect(await backend.linkDebateDoc(actor, { debateId: id, docId: 9 })).toEqual({
      status: 200,
      body: { linked: true, docId: 9 },
    })
    expect((await store.getDebate(id))?.savedDocId).toBe(9)
    await backend.linkDebateDoc(actor, { debateId: ` ${id} `, docId: 12 })
    const listed = await backend.listDebates(actor)
    expect((listed.body as { debates: { savedDocId?: number }[] }).debates[0].savedDocId).toBe(12)
  })

  it("answers 404 for an unknown id or another user's round, leaving theirs unlinked", async () => {
    const { backend, store } = setup()
    const theirs = await store.createDebate({ ...base, email: "someone@example.com" })
    for (const debateId of ["nope", theirs]) {
      const result = await backend.linkDebateDoc(actor, { debateId, docId: 3 })
      expect(result).toEqual({ status: 404, body: { error: "This round or file is no longer in your account." } })
    }
    expect((await store.getDebate(theirs))?.savedDocId).toBeUndefined()
  })

  it("rejects a missing round id or a doc id that isn't a positive integer", async () => {
    const { backend, store } = setup()
    const id = await store.createDebate(base)
    for (const body of [null, undefined, {}, { debateId: "  ", docId: 1 }, { debateId: 4, docId: 1 }]) {
      expect((await backend.linkDebateDoc(actor, body as never)).status).toBe(400)
    }
    for (const docId of [0, -1, 1.5, "9", null, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
      const result = await backend.linkDebateDoc(actor, { debateId: id, docId: docId as never })
      expect(result).toEqual({ status: 400, body: { error: "Invalid request: docId must be a positive integer" } })
    }
    expect((await store.getDebate(id))?.savedDocId).toBeUndefined()
  })

  it("answers { linked: false } for a store that keeps nothing, and 500 when the store throws", async () => {
    const bareStore = {
      async createDebate() {
        return "id-1"
      },
      async getDebate() {
        return null
      },
      async getLatestDebate() {
        return null
      },
      async setOutcome() {},
    }
    const bare = createPracticeVsAiBackend({ store: bareStore, model: null })
    expect(await bare.linkDebateDoc(actor, { debateId: "id-1", docId: 2 })).toEqual({
      status: 200,
      body: { linked: false },
    })
    const failing = createPracticeVsAiBackend({
      store: { ...bareStore, setSavedDoc: async () => Promise.reject(new Error("db down")) },
      model: null,
    })
    expect(await failing.linkDebateDoc(actor, { debateId: "id-1", docId: 2 })).toEqual({
      status: 500,
      body: { error: "Failed to link the doc: db down" },
    })
  })
})

describe("the transcript a finished round keeps", () => {
  const history = [
    { sender: "Bot", text: "Opening.", phase: "Opening Statements" },
    { sender: "User", text: "My closing.", phase: "Closing Statements" },
  ]
  async function started() {
    const { backend, store } = setup(scorecard)
    const created = await backend.createDebate(actor, validCreate)
    return { backend, store, debateId: (created.body as { debateId: string }).debateId }
  }

  it("is the one that was judged, including a last speech no bot turn followed", async () => {
    const { backend, store, debateId } = await started()
    await backend.judgeDebate(actor, { debateId, history })
    const stored = await store.getDebate(debateId)
    expect(stored?.history).toEqual(history)
    expect(stored?.outcome).toBe(scorecard)
  })

  it("is the one conceded, and stays as stored when the client sends none", async () => {
    const { backend, store, debateId } = await started()
    await backend.concedeDebate(actor, { debateId, history })
    await backend.concedeDebate(actor, { debateId, history: [] })
    expect((await store.getDebate(debateId))?.history).toEqual(history)
  })

  it("isn't written over the latest round when no round is named", async () => {
    const { backend, store, debateId } = await started()
    await backend.judgeDebate(actor, { history })
    expect((await store.getDebate(debateId))?.history).toEqual([])
  })

  it("still records the outcome when the transcript is malformed", async () => {
    const { backend, store, debateId } = await started()
    await backend.judgeDebate(actor, { debateId, history: [{ sender: "User", text: 5 }] as never })
    const stored = await store.getDebate(debateId)
    expect(stored?.outcome).toBe(scorecard)
    expect(stored?.history).toEqual([])
  })
})
