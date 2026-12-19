import { describe, expect, it } from "vite-plus/test"

import { teamLookupKey } from "../team-caselist-sync"
import { planRankedCaselistScrape } from "../ranked-caselist-scrape"

describe("planRankedCaselistScrape", () => {
  const groups = [
    {
      dataset: "hscx",
      entries: [
        { rank: 4, school: "New Trier", name: "Huang & Lee" },
        { rank: 1, school: "Walter Payton", name: "Bernstein & Rosen" },
      ],
    },
    {
      dataset: "hspf",
      entries: [
        { rank: 1, school: "Harker", name: "Kim & Lee" },
        { rank: 2, school: "", name: "Nobody" },
        { rank: 2, school: "Strake", name: "  " },
      ],
    },
    {
      dataset: "hsld_sepoct",
      entries: [{ rank: 1, school: "Greenhill", name: "Zhou" }],
    },
  ]

  it("puts the highest rank of every circuit first and drops the sep–oct duplicate", () => {
    const plan = planRankedCaselistScrape(groups, new Set())
    expect(plan.teams.map((team) => [team.rank, team.dataset, team.school])).toEqual([
      [1, "hscx", "Walter Payton"],
      [1, "hspf", "Harker"],
      [4, "hscx", "New Trier"],
    ])
    expect(plan.skipped).toBe(0)
  })

  it("skips a team whose current season is already saved, under the same lookup key the sync stores", () => {
    const saved = teamLookupKey("hscx", "Walter Payton", "Bernstein & Rosen")
    const plan = planRankedCaselistScrape(groups, new Set([saved]))
    expect(plan.teams.map((team) => team.school)).toEqual(["Harker", "New Trier"])
    expect(plan.skipped).toBe(1)
  })
})
