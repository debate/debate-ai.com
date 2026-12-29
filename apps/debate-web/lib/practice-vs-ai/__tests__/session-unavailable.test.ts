/**
 * @fileoverview Every `/api/vsbot/*` route when the session lookup itself
 * fails. That used to read as "signed out", so a signed-in player's round ran
 * as a guest's and was never saved, and Debate History said to sign in.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const lookup = vi.fn()
const storeFor = vi.fn()

vi.mock("@/lib/auth/session", () => ({ getSessionOrUnavailable: () => lookup() }))
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }))
vi.mock("@/lib/ai/provider-key", () => ({
  OPENROUTER_FREE_MODEL: "openrouter/free",
  cleanApiKey: () => null,
  parseOwnKeyHeader: () => null,
  sharedProviderKeys: () => [],
}))
vi.mock("@/lib/ai/write-language-chat", () => ({ logAIFailure: vi.fn(), writeLanguageChat: vi.fn() }))
vi.mock("../store", async (original) => ({
  ...(await original<typeof import("../store")>()),
  createPracticeVsAiStore: (userId: string) => {
    storeFor(userId)
    return {
      createDebate: async () => "7",
      getDebate: async () => null,
      getLatestDebate: async () => null,
      setOutcome: async () => {},
    }
  },
}))

const route = async (name: string) => (await import(`../../../app/api/vsbot/${name}/route.ts`)) as Record<string, (r: Request) => Promise<Response>>
const post = async (name: string, body: unknown) =>
  (await route(name)).POST(new Request(`https://example.test/api/vsbot/${name}`, { method: "POST", body: JSON.stringify(body) }))

const round = { botName: "Rookie Rick", botLevel: "Easy", topic: "Social media should be regulated", stance: "for" }
const history = [{ sender: "User", text: "Regulation protects teens." }]

async function expectBusy(response: Response) {
  expect(response.status).toBe(503)
  expect(response.headers.get("Retry-After")).toBeTruthy()
  expect((await response.json()).busy).toBe(true)
  expect(storeFor).not.toHaveBeenCalled()
}

beforeEach(() => {
  storeFor.mockReset()
  lookup.mockReset()
  lookup.mockRejectedValue(Object.assign(new Error("D1 overloaded"), { name: "SessionUnavailableError" }))
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

describe("/api/vsbot/* when the session lookup fails", () => {
  it.each([
    ["create", { ...round, history: [] }],
    ["concede", { debateId: "7", history }],
    ["debrief", { debateId: "7", personaId: "socratic", text: "Nice" }],
    ["judge", { debateId: "7", history }],
    ["transcript", { debateId: "7", history }],
    ["debate", { ...round, history }],
    ["create", null],
  ])("%s answers 503 busy instead of playing as a guest", async (name, body) => {
    await expectBusy(await post(name, body))
  })

  it.each(["GET", "DELETE", "PATCH"])("history %s answers 503 busy, not 401", async (method) => {
    const request = new Request("https://example.test/api/vsbot/history?id=7", {
      method,
      ...(method === "PATCH" ? { body: "{}" } : {}),
    })
    await expectBusy(await (await route("history"))[method](request))
  })

  it("still preps a case and plays the next turn of a round in progress", async () => {
    const prep = await post("prep", round)
    expect(prep.status).toBe(200)
    const turn = await post("debate", { ...round, debateId: "7", history })
    expect(turn.status).toBe(200)
    expect(await turn.json()).toMatchObject({ debateId: "7", response: expect.any(String), unsaved: true })
  })

  it("judges unsaved, and says so, only when the client asks", async () => {
    const response = await post("judge", { debateId: "7", history, allowUnsaved: true })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ result: expect.any(String), unsaved: true })
  })

  it("leaves a guest's own round playable", async () => {
    const response = await post("concede", { debateId: "guest_x", history })
    expect(response.status).toBe(200)
    expect(await response.json()).not.toHaveProperty("unsaved")
  })

  it("saves to the account once the lookup works, whatever the client allowed", async () => {
    lookup.mockResolvedValue({ user: { id: "user-1", email: "debater@example.com" } })
    const response = await post("judge", { debateId: "7", history, allowUnsaved: true })
    expect(response.status).toBe(200)
    expect(await response.json()).not.toHaveProperty("unsaved")
    expect(storeFor).toHaveBeenCalledWith("user-1")
  })
})
