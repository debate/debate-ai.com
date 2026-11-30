/**
 * @fileoverview The "Who debated whom" graph's video lookup: a team's rounds
 * are narrowed to each opponent, one video per debate.
 */

import { describe, expect, it } from "vitest"
import { opponentVideos } from "../src/lib/head-to-head-videos"
import type { VideoType } from "../src/types/videos"

function round(id: string, aff: string | null, neg: string | null, stack: string | null = null, title = "Round"): VideoType {
  const video: VideoType = [id, title, "2026-03-30", "Channel", 10, "", 4, "NDT", "Finals", aff, neg, true, null, null, null, false, null, 2026, stack, null]
  return video
}

describe("opponentVideos", () => {
  const videos = [
    round("a", "Emory GY", "Michigan ES"),
    round("b", "Kansas BT", "Emory GY"),
    round("c", "Emory GY 1AC", "Michigan ES 1AC", "stack-1"),
    round("d", "Emory GY 1NC", "Michigan ES 1NC", "stack-1"),
    round("e", null, null, null, "Emory GY vs Michigan ES - Octas"),
  ]

  it("keeps the rounds naming the opponent on either side, one per stacked debate", () => {
    const found = opponentVideos(videos, ["michigan es", "michigan se"])
    expect(found.map((v) => v.id)).toEqual(["a", "c", "e"])
    expect(found[0]).toMatchObject({ tournament: "NDT", round: "Finals", year: 2026 })
    expect(found[0].href.startsWith("/videos/")).toBe(true)
  })

  it("does not match another team from the same school", () => {
    expect(opponentVideos(videos, ["michigan kt"])).toEqual([])
    expect(opponentVideos(videos, ["kansas bt"]).map((v) => v.id)).toEqual(["b"])
  })
})
