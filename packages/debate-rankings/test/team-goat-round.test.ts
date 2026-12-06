/**
 * @fileoverview Team hover GOAT round lookup: competitor phrases and the
 * `/api/videos` fetch that backs the tooltip trophy link.
 */

import { describe, expect, it, vi } from "vitest"
import {
  loadTeamGoatRound,
  teamGoatCompetitors,
} from "../src/leaderboard/team-label/teamGoatRound"

describe("teamGoatCompetitors", () => {
  it("includes the hover code and reversed initials", () => {
    expect(teamGoatCompetitors({ label: "Northwestern MV" })).toEqual([
      "Northwestern MV",
      "Northwestern VM",
    ])
  })

  it("adds ranking search names when a row is present", () => {
    const names = teamGoatCompetitors({
      ranking: { school: "Northwestern", name: "Miles & Vail" },
    })
    expect(names[0]).toBe("Northwestern MV")
    expect(names).toContain("Northwestern VM")
    expect(names.some((n) => /northwestern/i.test(n))).toBe(true)
  })

  it("is empty with nothing to search", () => {
    expect(teamGoatCompetitors({ school: "Harker" })).toEqual([])
  })
})

describe("loadTeamGoatRound", () => {
  it("returns the newest GOAT round href from the videos API", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({
        videos: [["abc123", "TOC Finals", "2024-01-01", "Ch", 1, "", 1, "TOC", "Finals", "A", "B", true, null, null, null, true, null, 2024]],
        total: 1,
      }),
    )
    const round = await loadTeamGoatRound({ label: "Iowa LR" }, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl).toHaveBeenCalled()
    const url = String(fetchImpl.mock.calls[0]?.[0])
    expect(url).toContain("topPicks=1")
    expect(url).toContain("competitors=")
    expect(round).toEqual({
      videoId: "abc123",
      href: "/videos/watch/abc123",
      title: "TOC Finals",
    })
  })

  it("settles null when the API has no match", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ videos: [], total: 0 }))
    expect(await loadTeamGoatRound({ label: "Iowa LR" }, fetchImpl as unknown as typeof fetch)).toBeNull()
  })

  it("settles null when fetch throws", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline")
    })
    expect(await loadTeamGoatRound({ label: "Iowa LR" }, fetchImpl as unknown as typeof fetch)).toBeNull()
  })
})
