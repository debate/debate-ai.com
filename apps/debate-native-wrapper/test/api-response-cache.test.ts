import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  fetchWithApiCache,
  isCacheableApiRequest,
} from "../offline/api-response-cache"

describe("isCacheableApiRequest", () => {
  it("allows public catalogue GETs and rejects sensitive paths", () => {
    expect(isCacheableApiRequest(new Request("https://site.test/api/videos"), "/api/videos")).toBe(true)
    expect(isCacheableApiRequest(new Request("https://site.test/api/videos", { method: "POST" }), "/api/videos")).toBe(
      false,
    )
    expect(isCacheableApiRequest(new Request("https://site.test/api/auth/session"), "/api/auth/session")).toBe(false)
    expect(isCacheableApiRequest(new Request("https://site.test/api/admin/x"), "/api/admin/x")).toBe(false)
  })
})

describe("fetchWithApiCache", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", undefined)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("passes non-cacheable requests straight through", async () => {
    const native = vi.fn(async () => new Response("auth"))
    const request = new Request("https://site.test/api/auth/session")
    const res = await fetchWithApiCache(request, "/api/auth/session", native as unknown as typeof fetch)
    expect(await res.text()).toBe("auth")
    expect(native).toHaveBeenCalledTimes(1)
  })

  it("fetches the network on a cold cache miss", async () => {
    const native = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    const request = new Request("https://site.test/api/videos")
    const res = await fetchWithApiCache(request, "/api/videos", native as unknown as typeof fetch)
    expect(await res.json()).toEqual({ ok: true })
    expect(native).toHaveBeenCalledTimes(1)
  })
})
