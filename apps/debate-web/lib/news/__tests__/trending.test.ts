import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("@/lib/env", () => ({
  getEnv: vi.fn(),
}))

vi.mock("trending-news-api/server", () => ({
  handleTrendingNewsRequest: vi.fn(),
}))

import { getEnv } from "@/lib/env"
import { handleTrendingNewsRequest } from "trending-news-api/server"
import { getNewsApiKey, resolveTrendingRequest, serveTrendingNews } from "../trending"
import { DEFAULT_NEWS_WIDGET_SETTINGS } from "../trending-settings"

const mockGetEnv = getEnv as ReturnType<typeof vi.fn>
const mockHandle = handleTrendingNewsRequest as ReturnType<typeof vi.fn>

describe("resolveTrendingRequest", () => {
  it("rewrites to hckrnews when there is no News API key and no source", () => {
    const next = resolveTrendingRequest(new Request("https://debate-ai.com/api/news/trending?limit=6"), undefined)
    const url = new URL(next.url)
    expect(url.searchParams.get("source")).toBe("hckrnews")
    expect(url.searchParams.get("limit")).toBe("6")
  })

  it("leaves an explicit hckr source alone without a key", () => {
    const next = resolveTrendingRequest(
      new Request("https://debate-ai.com/api/news/trending?source=hckr&limit=10"),
      undefined,
    )
    expect(new URL(next.url).searchParams.get("source")).toBe("hckr")
  })

  it("does not rewrite when a News API key is present", () => {
    const next = resolveTrendingRequest(new Request("https://debate-ai.com/api/news/trending?limit=6"), "secret")
    expect(new URL(next.url).searchParams.get("source")).toBeNull()
  })
})

describe("serveTrendingNews", () => {
  beforeEach(() => {
    mockGetEnv.mockReset()
    mockHandle.mockReset()
  })

  it("returns an empty list when the widget is disabled", async () => {
    const response = await serveTrendingNews(new Request("https://debate-ai.com/api/news/trending"), {
      ...DEFAULT_NEWS_WIDGET_SETTINGS,
      enabled: false,
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("X-Trending-News-Cache")).toBe("OFF")
    expect(await response.json()).toEqual({ source: "disabled", date: "", topics: [] })
    expect(mockHandle).not.toHaveBeenCalled()
  })

  it("passes the server-held API key to the shared handler", async () => {
    mockGetEnv.mockImplementation((key: string) => (key === "THE_NEWS_API_KEY" ? "worker-secret" : undefined))
    mockHandle.mockResolvedValue(
      new Response(JSON.stringify({ source: "wikipedia_daily_top", date: "2026-12-08", topics: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )

    const response = await serveTrendingNews(new Request("https://debate-ai.com/api/news/trending?limit=6"))

    expect(response.status).toBe(200)
    expect(getNewsApiKey()).toBe("worker-secret")
    expect(mockHandle).toHaveBeenCalledWith(expect.any(Request), { apiKey: "worker-secret" })
    expect(await response.json()).toEqual({ source: "wikipedia_daily_top", date: "2026-12-08", topics: [] })
  })

  it("falls back to hckrnews when no API key is configured", async () => {
    mockGetEnv.mockReturnValue(undefined)
    mockHandle.mockResolvedValue(
      new Response(JSON.stringify({ source: "hckrnews", date: "2026-12-08", topics: [{ topic: "github.com" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )

    const response = await serveTrendingNews(new Request("https://debate-ai.com/api/news/trending"))

    expect(response.status).toBe(200)
    const [request, opts] = mockHandle.mock.calls[0]
    expect(new URL((request as Request).url).searchParams.get("source")).toBe("hckrnews")
    expect(opts).toEqual({ apiKey: undefined })
    expect(await response.json()).toMatchObject({ source: "hckrnews" })
  })
})
