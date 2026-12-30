/**
 * @fileoverview `/api/collab-relay` must not treat a failed session lookup as
 * signed out. A 401 made the editor report that the relay rejected credentials
 * for a user who was still signed in.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const session = vi.hoisted(() => ({ down: false, user: { id: "ada", email: "ada@example.com", name: "Ada" } as { id: string; email: string; name: string } | null }))

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => ({}),
}))

vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    override name = "SessionUnavailableError"
  }
  return {
    SessionUnavailableError,
    getSession: async () => (session.down ? null : session.user ? { user: session.user } : null),
    getSessionOrUnavailable: async () => {
      if (session.down) throw new SessionUnavailableError("Could not look up the session")
      return session.user ? { user: session.user } : null
    },
  }
})

vi.mock("@/lib/collab-relay/handler", () => ({
  handleCollabRelay: async (_req: Request, _path: string[], ctx: { user: { id: string } | null }) =>
    Response.json({ userId: ctx.user?.id ?? null }, { status: ctx.user ? 200 : 401 }),
}))

describe("collab relay route session lookup", () => {
  beforeEach(() => {
    session.down = false
    session.user = { id: "ada", email: "ada@example.com", name: "Ada" }
  })
  afterEach(() => {
    vi.resetModules()
  })

  it("answers 503 when the session lookup fails, not 401", async () => {
    session.down = true
    const { GET } = await import("../../../app/api/collab-relay/[...path]/route")
    const res = await GET(new Request("https://debate-ai.test/api/collab-relay/account"), {
      params: Promise.resolve({ path: ["account"] }),
    })
    expect(res.status).toBe(503)
  })

  it("passes the signed-in account through when the lookup succeeds", async () => {
    const { GET } = await import("../../../app/api/collab-relay/[...path]/route")
    const res = await GET(new Request("https://debate-ai.test/api/collab-relay/account"), {
      params: Promise.resolve({ path: ["account"] }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ userId: "ada" })
  })

  it("still sees the signed-in account when the editor sends the marker bearer", async () => {
    const { GET } = await import("../../../app/api/collab-relay/[...path]/route")
    const res = await GET(
      new Request("https://debate-ai.test/api/collab-relay/messages?recipient=testrcpt1", {
        headers: { authorization: "Bearer account-session" },
      }),
      { params: Promise.resolve({ path: ["messages"] }) },
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ userId: "ada" })
  })
})
