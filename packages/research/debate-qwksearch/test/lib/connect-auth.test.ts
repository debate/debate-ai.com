/**
 * @fileoverview "Sign in with QwkSearch" in the embedded research workspace:
 * the auth client reads the link from /api/qwksearch/session, and the linked
 * key goes to QwkSearch's API (direct or same-origin proxy) — and nowhere else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

type Seen = { url: string; key: string | null }

describe("connect-auth", () => {
  const seen: Seen[] = []
  let sessionBody: unknown

  beforeEach(() => {
    vi.resetModules()
    seen.length = 0
    sessionBody = { connected: false }
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      seen.push({ url, key: new Headers(init?.headers).get("x-api-key") })
      const body = url.startsWith("/api/qwksearch/session") ? sessionBody : {}
      return new Response(JSON.stringify(body), { status: 200 })
    })
    vi.stubGlobal("window", {
      fetch,
      location: {
        href: "https://d.ebate.app/research/agents",
        origin: "https://d.ebate.app",
        pathname: "/research/agents",
        search: "",
        assign: vi.fn(),
      },
    })
    vi.stubGlobal("fetch", (...args: Parameters<typeof fetch>) => (window.fetch as typeof fetch)(...args))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("matches qwksearch.com API URLs and the same-origin proxy", async () => {
    const { isQwkSearchApiRequest } = await import("../../src/components/connect-auth")
    expect(isQwkSearchApiRequest("https://qwksearch.com/api/agent/chat")).toBe(true)
    expect(isQwkSearchApiRequest("/api/qwksearch/api/agent/providers")).toBe(true)
    expect(isQwkSearchApiRequest("https://d.ebate.app/api/qwksearch/api/agent/chats")).toBe(true)
    expect(isQwkSearchApiRequest("https://qwksearch.com/connect")).toBe(false)
    expect(isQwkSearchApiRequest("https://qwksearch.com.evil.test/api/x")).toBe(false)
    expect(isQwkSearchApiRequest("/api/settings")).toBe(false)
    expect(isQwkSearchApiRequest("/api/qwksearch/session")).toBe(false)
    expect(isQwkSearchApiRequest("https://evil.example/api/qwksearch/api/agent/chats")).toBe(false)
  })

  it("stays a guest while no QwkSearch account is linked", async () => {
    const { authClient } = await import("../../src/components/connect-auth")
    expect(await authClient.getSession()).toEqual({ data: null })
    await window.fetch("/api/qwksearch/api/agent/providers")
    expect(seen.at(-1)).toEqual({ url: "/api/qwksearch/api/agent/providers", key: null })
  })

  it("sends the linked key on proxy API calls only, and stops after sign-out", async () => {
    sessionBody = { connected: true, user: { id: "u1", name: "Ada" }, apiKey: "qwk_abc", plan: "free" }
    const { authClient } = await import("../../src/components/connect-auth")
    expect(await authClient.getSession()).toEqual({ data: { user: { id: "u1", name: "Ada" } } })

    await window.fetch("/api/qwksearch/api/agent/chats")
    await window.fetch("/api/settings")
    expect(seen.find((r) => r.url === "/api/qwksearch/api/agent/chats")?.key).toBe("qwk_abc")
    expect(seen.find((r) => r.url === "/api/settings")?.key).toBeNull()

    await authClient.signOut()
    expect(seen.some((r) => r.url === "/api/qwksearch/disconnect")).toBe(true)
    await window.fetch("/api/qwksearch/api/agent/chats?after")
    expect(seen.at(-1)?.key).toBeNull()
  })

  it("starts the connect flow from the current page", async () => {
    const { authClient } = await import("../../src/components/connect-auth")
    authClient.signIn.social()
    expect(window.location.assign).toHaveBeenCalledWith(
      "/api/qwksearch/connect?returnTo=%2Fresearch%2Fagents",
    )
  })
})
