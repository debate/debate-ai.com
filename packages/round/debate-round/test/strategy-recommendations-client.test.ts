import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  deleteSavedStrategyRecommendationFromAccount,
  listSavedStrategyRecommendations,
  loadSavedStrategyRecommendations,
  saveStrategyRecommendationToAccount,
} from "../src/round/strategy-recommendations-client"
import type { StrategyRecommendationRecord } from "../src/state/strategyRecommendations"

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const record = { id: "a/b c", createdAt: "2026-01-01" } as unknown as StrategyRecommendationRecord

afterEach(() => vi.unstubAllGlobals())

describe("listSavedStrategyRecommendations", () => {
  it("returns the synced records", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json([record])))
    await expect(listSavedStrategyRecommendations()).resolves.toEqual([record])
  })

  it("returns null when signed out", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 401)))
    await expect(listSavedStrategyRecommendations()).resolves.toBeNull()
  })

  it("throws the server's message, or a default when the body is unreadable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "db down" }, 500)))
    await expect(listSavedStrategyRecommendations()).rejects.toThrow("db down")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 500 })))
    await expect(listSavedStrategyRecommendations()).rejects.toThrow("Failed to load your synced strategy recommendations.")
  })
})

describe("loadSavedStrategyRecommendations", () => {
  it.each([
    ["names the account that answered", { "X-Account-Id": "alex" }, "alex"],
    ["says null when the response doesn't name it", {}, null],
  ])("%s", async (_what, headers, accountId) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json([record], { headers })))
    expect(await loadSavedStrategyRecommendations()).toEqual({ recommendations: [record], accountId })
  })
})

describe("saveStrategyRecommendationToAccount", () => {
  it("PUTs the record to a URL-encoded id", async () => {
    const fetchMock = vi.fn(async () => json({}))
    vi.stubGlobal("fetch", fetchMock)
    await saveStrategyRecommendationToAccount(record, "/api/x")
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("/api/x/a%2Fb%20c")
    expect(init.method).toBe("PUT")
    expect(JSON.parse(init.body as string)).toEqual({ record })
  })

  it("throws on failure with the server message or a default", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "nope" }, 400)))
    await expect(saveStrategyRecommendationToAccount(record)).rejects.toThrow("nope")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 401 })))
    await expect(saveStrategyRecommendationToAccount(record)).rejects.toThrow(
      "Failed to sync this strategy recommendation to your account.",
    )
  })
})

describe("deleteSavedStrategyRecommendationFromAccount", () => {
  it("DELETEs the encoded id", async () => {
    const fetchMock = vi.fn(async () => json({}))
    vi.stubGlobal("fetch", fetchMock)
    await deleteSavedStrategyRecommendationFromAccount("a b")
    expect(fetchMock).toHaveBeenCalledWith("/api/strategy-recommendations/a%20b", { method: "DELETE" })
  })

  it("throws when the delete fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "forbidden" }, 403)))
    await expect(deleteSavedStrategyRecommendationFromAccount("x")).rejects.toThrow("forbidden")
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })))
    await expect(deleteSavedStrategyRecommendationFromAccount("x")).rejects.toThrow(
      "Failed to remove this synced strategy recommendation.",
    )
  })
})
