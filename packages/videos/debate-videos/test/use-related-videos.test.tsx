/** @vitest-environment jsdom */
/**
 * @fileoverview Paging and category filters for the watch page's related list.
 */

import { describe, expect, it, vi, beforeEach } from "vite-plus/test"
import { act } from "react"
import { renderHook, flush } from "./helpers/mount"
import type { VideoType } from "../src/types/videos"

const pageHit = [
  "rel-page",
  "Quarters — Kansas vs Wake",
  "2022-03-01",
  "NDT",
  15,
  "",
  1,
  "2022 Harvard",
] as unknown as VideoType

const grabMock = vi.fn(async (path: string, params?: Record<string, string | number>) => {
  if (path !== "videos/related") return {}
  return {
    videos: [{ video: pageHit, category: params?.category ?? "more" }],
    categories: [
      { key: "tournament", label: "Harvard" },
      { key: "format", label: "Policy" },
      { key: "more", label: "More videos" },
    ],
    hasMore: false,
    offset: Number(params?.offset ?? 0),
    limit: Number(params?.limit ?? 12),
  }
})

vi.mock("grab-url", () => ({
  default: (path: string, params?: Record<string, string | number>) => grabMock(path, params),
}))

const { useRelatedVideos } = await import("../src/hooks/useRelatedVideos")

const seed = [
  [
    "rel-old",
    "Octas — Emory vs Kentucky",
    "2022-01-05",
    "NDT",
    10,
    "",
    1,
    "2022 Harvard",
  ],
] as unknown as VideoType[]

beforeEach(() => {
  grabMock.mockClear()
})

describe("useRelatedVideos", () => {
  it("keeps the seeded first page until loadMore asks for another", async () => {
    const hook = await renderHook(() =>
      useRelatedVideos({
        videoId: "OXdffJy8HIs",
        initialVideos: seed,
        initialCategories: [
          { key: "tournament", label: "Harvard" },
          { key: "format", label: "Policy" },
          { key: "more", label: "More videos" },
        ],
        initialCategoryByVideoId: { "rel-old": "tournament" },
        initialHasMore: true,
      }),
    )

    expect(hook.result.current.videos).toHaveLength(1)
    expect(grabMock).not.toHaveBeenCalled()

    await act(async () => {
      hook.result.current.loadMore()
      await flush()
    })

    expect(grabMock).toHaveBeenCalledWith(
      "videos/related",
      expect.objectContaining({ videoId: "OXdffJy8HIs", offset: 1 }),
    )
    expect(hook.result.current.videos.map((video) => video[0])).toEqual(["rel-old", "rel-page"])
    await hook.unmount()
  })

  it("refetches from offset 0 when a category label is picked", async () => {
    const hook = await renderHook(() =>
      useRelatedVideos({
        videoId: "OXdffJy8HIs",
        initialVideos: seed,
        initialCategories: [
          { key: "tournament", label: "Harvard" },
          { key: "format", label: "Policy" },
          { key: "more", label: "More videos" },
        ],
        initialHasMore: true,
      }),
    )

    await act(async () => {
      hook.result.current.setCategory("format")
      await flush()
    })

    expect(grabMock).toHaveBeenCalledWith(
      "videos/related",
      expect.objectContaining({ videoId: "OXdffJy8HIs", category: "format", offset: 0 }),
    )
    expect(hook.result.current.category).toBe("format")
    expect(hook.result.current.videos.map((video) => video[0])).toEqual(["rel-page"])
    await hook.unmount()
  })
})
