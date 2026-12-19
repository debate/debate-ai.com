/**
 * @fileoverview Pins the weekly Elo snapshots' shape: one point per team,
 * keyed by its season-independent slug, ISO week keys, and the sparkline
 * that shows nothing until a team has a saved week.
 */

import { describe, expect, it } from "vite-plus/test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildEloSnapshot,
  eloHistoryFor,
  eloPeriodLabel,
  eloPeriodOrder,
  eloSnapshotMonth,
  eloSnapshotWeek,
  eloTeamKey,
  eloWeekStart,
  isEloHistoryDataset,
  isEloHistoryPeriod,
} from "../src/leaderboard/eloHistory"
import { EloSparkline, eloSparklineLabel } from "../src/leaderboard/profile/EloSparkline"
import type { RankingEntry } from "../src/types"

const entry = (school: string, name: string, rank: number, adjustedRating: number) =>
  ({ school, name, rank, adjustedRating }) as RankingEntry

describe("weekly Elo snapshots", () => {
  it("files a snapshot under its UTC month for rank baselines", () => {
    expect(eloSnapshotMonth(Date.UTC(2026, 11, 1, 6) / 1000)).toBe("2026-12")
    expect(eloSnapshotMonth(Date.UTC(2026, 10, 30, 23, 59) / 1000)).toBe("2026-11")
  })

  it("files a snapshot under its ISO week", () => {
    expect(eloSnapshotWeek(Date.UTC(2026, 11, 19, 6) / 1000)).toBe("2026-W51")
    expect(eloSnapshotWeek(Date.UTC(2026, 11, 14, 6) / 1000)).toBe("2026-W51")
    expect(eloSnapshotWeek(Date.UTC(2026, 11, 13, 6) / 1000)).toBe("2026-W50")
    expect(eloSnapshotWeek(Date.UTC(2025, 11, 29, 6) / 1000)).toBe("2026-W01")
    expect(eloSnapshotWeek(Date.UTC(2027, 0, 3, 6) / 1000)).toBe("2026-W53")
    expect(eloWeekStart("2026-W51")?.toISOString().slice(0, 10)).toBe("2026-12-14")
    expect(eloPeriodLabel("2026-W51")).toBe("Week of Dec 14, 2026")
    expect(eloPeriodLabel("2026-11")).toBe("Nov 2026")
    expect(isEloHistoryPeriod("2026-W51")).toBe(true)
    expect(isEloHistoryPeriod("2026-11")).toBe(true)
    expect(isEloHistoryPeriod("nope")).toBe(false)
    expect(eloPeriodOrder("2026-11") < eloPeriodOrder("2026-W51")).toBe(true)
  })

  it("keeps each team's rating (two decimals) and rank, its better rank when listed twice", () => {
    const teams = buildEloSnapshot([
      entry("Harker", "Lee & Kim", 3, 9.4567),
      entry("Harker", "Lee & Kim", 1, 9.9),
      entry("Strake Jesuit", "AB", 2, 9.123),
      entry("", "Nobody", 4, 1),
    ])
    expect(teams).toEqual({ "harker-lee-kim": [9.9, 1], "strake-jesuit-ab": [9.12, 2] })
    expect(eloTeamKey({ school: "Harker", name: "Lee & Kim" })).toBe("harker-lee-kim")
  })

  it("gives each asked-for team its saved weeks, oldest first, and leaves out teams with none", () => {
    const history = eloHistoryFor(
      [
        { month: "2026-W52", teams: { a: [9.5, 2], b: [8, 10] } },
        { month: "2026-11", teams: { a: [9, 4] } },
        { month: "2026-W51", teams: { a: [9.2, 3] } },
      ],
      ["a", "c"],
    )
    expect(history).toEqual({
      a: [
        { month: "2026-11", rating: 9, rank: 4 },
        { month: "2026-W51", rating: 9.2, rank: 3 },
        { month: "2026-W52", rating: 9.5, rank: 2 },
      ],
    })
  })

  it("knows the datasets it snapshots", () => {
    expect(isEloHistoryDataset("hspf")).toBe(true)
    expect(isEloHistoryDataset("npdl")).toBe(false)
  })
})

describe("EloSparkline", () => {
  it("renders nothing without saved weeks", () => {
    expect(renderToStaticMarkup(createElement(EloSparkline, { points: undefined }))).toBe("")
    expect(renderToStaticMarkup(createElement(EloSparkline, { points: [] }))).toBe("")
  })

  it("draws a rising line in green with a summary label", () => {
    const points = [
      { month: "2026-10", rating: 9, rank: 4 },
      { month: "2026-11", rating: 9.5, rank: 2 },
    ]
    const html = renderToStaticMarkup(createElement(EloSparkline, { points }))
    expect(html).toContain("<path")
    expect(html).toContain("text-emerald-600")
    expect(eloSparklineLabel(points)).toBe("Rating 9.0 (#4) in Oct 2026 to 9.5 (#2) in Nov 2026, +0.5 over 2 months")
  })

  it("labels a weekly line by the week of each save", () => {
    const points = [
      { month: "2026-W50", rating: 9, rank: 4 },
      { month: "2026-W51", rating: 9.5, rank: 2 },
    ]
    expect(eloSparklineLabel(points)).toBe(
      "Rating 9.0 (#4) in Week of Dec 7, 2026 to 9.5 (#2) in Week of Dec 14, 2026, +0.5 over 2 weeks",
    )
  })

  it("shows a single saved week as a dot", () => {
    const html = renderToStaticMarkup(createElement(EloSparkline, { points: [{ month: "2026-W51", rating: 9, rank: 4 }] }))
    expect(html).toContain("<circle")
    expect(html).not.toContain("<path")
  })
})
