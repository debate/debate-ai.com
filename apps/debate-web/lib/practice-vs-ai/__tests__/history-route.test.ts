/**
 * @fileoverview `PATCH /api/vsbot/history`: links a signed-in user's Practice
 * vs AI round to the REASON doc it was saved as. Auth and body parsing live in
 * the route; the handler's own checks are covered in the package's
 * `handlers.test.ts`, so the store is a stub here.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

let signedInAs: string | null = "user-1"
const setSavedDoc = vi.fn()
const storeFor = vi.fn()

vi.mock("@/lib/auth/session", () => ({
  getSession: async () => (signedInAs ? { user: { id: signedInAs, email: "debater@example.com" } } : null),
}))
vi.mock("@/lib/practice-vs-ai/store", () => ({
  createPracticeVsAiStore: (userId: string) => {
    storeFor(userId)
    return {
      createDebate: async () => "1",
      getDebate: async () => null,
      getLatestDebate: async () => null,
      setOutcome: async () => {},
      setSavedDoc: (...args: unknown[]) => setSavedDoc(...args),
    }
  },
}))

const { PATCH } = await import("@/app/api/vsbot/history/route")

const patch = (body: string) =>
  PATCH(
    new Request("https://d.ebate.app/api/vsbot/history", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body,
    }),
  )

beforeEach(() => {
  signedInAs = "user-1"
  setSavedDoc.mockReset()
  storeFor.mockReset()
})

describe("PATCH /api/vsbot/history", () => {
  it("answers 401 signed out without touching the store", async () => {
    signedInAs = null
    const response = await patch(JSON.stringify({ debateId: "3", docId: 9 }))
    expect(response.status).toBe(401)
    expect(setSavedDoc).not.toHaveBeenCalled()
  })

  it("links the round through the caller's own store", async () => {
    setSavedDoc.mockResolvedValue(true)
    const response = await patch(JSON.stringify({ debateId: "3", docId: 9 }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ linked: true, docId: 9 })
    expect(storeFor).toHaveBeenCalledWith("user-1")
    expect(setSavedDoc).toHaveBeenCalledWith("3", 9, "debater@example.com")
  })

  it("answers 404 when the round or file isn't the caller's", async () => {
    setSavedDoc.mockResolvedValue(false)
    const response = await patch(JSON.stringify({ debateId: "3", docId: 9 }))
    expect(response.status).toBe(404)
  })

  it("answers 400 for a non-JSON body, a non-object body or a bad doc id", async () => {
    for (const body of ["not json", "null", "[1]", JSON.stringify({ debateId: "3", docId: "9" })]) {
      expect((await patch(body)).status).toBe(400)
    }
    expect(setSavedDoc).not.toHaveBeenCalled()
  })
})
