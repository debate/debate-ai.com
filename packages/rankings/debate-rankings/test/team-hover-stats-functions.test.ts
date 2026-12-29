import { describe, expect, it } from "vite-plus/test"
import type { HsAllTimeEvent, HsAllTimeTeam } from "../src/leaderboard/profile/hsAllTimeTeams"
import { tocSchoolKey } from "../src/sync/toc-champions"
import {
  GOAT_ALL_TIME_RANK,
  HOVER_RADAR_BIDS_FULL,
  findHsAllTimeTeam,
  teamHoverBadges,
  teamHoverCode,
  teamHoverRadarData,
  teamHoverYear,
} from "../src/leaderboard/team-label/teamHoverStats"

function hsTeam(overrides: Partial<HsAllTimeTeam> & Pick<HsAllTimeTeam, "school" | "lastNames">): HsAllTimeTeam {
  return {
    rank: 10,
    event: "Public Forum",
    sourceSchool: overrides.school,
    schoolKey: tocSchoolKey(overrides.school),
    debaters: overrides.lastNames,
    firstYear: 2015,
    lastYear: 2018,
    total: 10,
    nationals: 10,
    collegeCredit: 0,
    titles: 0,
    finishes: [],
    college: [],
    notes: [],
    ...overrides,
  }
}

const lists = (teams: HsAllTimeTeam[]): Record<HsAllTimeEvent, HsAllTimeTeam[]> => ({
  Policy: teams.filter((t) => t.event === "Policy"),
  "Lincoln-Douglas": teams.filter((t) => t.event === "Lincoln-Douglas"),
  "Public Forum": teams.filter((t) => t.event === "Public Forum"),
})

describe("teamHoverCode", () => {
  it("uses a label that already carries a code", () => {
    expect(teamHoverCode({ label: " Harker LL " })).toBe("Harker LL")
  })

  it("builds the code from the ranking row's school and names, then the query's", () => {
    expect(teamHoverCode({ label: "Harker", ranking: { school: " Harker School ", name: "Le & Luo" } })).toBe("Harker School LL")
    expect(teamHoverCode({ school: "Gunn", debaters: "Falk & Sabnani" })).toBe("Gunn FS")
    expect(teamHoverCode({ label: "Gunn", debaters: "Falk & Sabnani" })).toBe("Gunn FS")
  })

  it("takes initials as given, and is null when the school, names or initials are missing", () => {
    expect(teamHoverCode({ school: "Gunn", debaters: "FS" })).toBe("Gunn FS")
    expect(teamHoverCode({ school: "Gunn" })).toBeNull()
    expect(teamHoverCode({ debaters: "Le & Luo" })).toBeNull()
    expect(teamHoverCode({})).toBeNull()
    expect(teamHoverCode({ school: "Gunn", debaters: "!!!" })).toBeNull()
  })
})

describe("teamHoverYear", () => {
  it("prefers the round year, then the ranking's season, else none", () => {
    expect(teamHoverYear({ year: 2020, ranking: { school: "A", name: "B", season: 2019 } })).toBe(2020)
    expect(teamHoverYear({ ranking: { school: "A", name: "B", season: 2019 } })).toBe(2019)
    expect(teamHoverYear({ year: null, ranking: { school: "A", name: "B" } })).toBeNull()
    expect(teamHoverYear({})).toBeNull()
  })
})

describe("findHsAllTimeTeam", () => {
  const harker = (overrides: Partial<HsAllTimeTeam> = {}) => hsTeam({ school: "Harker", lastNames: "Le & Luo", ...overrides })

  it("finds the pair by initials in either order", () => {
    const all = lists([harker()])
    expect(findHsAllTimeTeam(all, { label: "Harker LL" })).toBe(all["Public Forum"][0])
    expect(findHsAllTimeTeam(all, { school: "Harker", debaters: "Luo & Le" })).toBe(all["Public Forum"][0])
  })

  it("is null for a label without a code, a college school, an unknown school and other initials", () => {
    const all = lists([harker()])
    expect(findHsAllTimeTeam(all, {})).toBeNull()
    expect(findHsAllTimeTeam(all, { label: "Harker University LL" })).toBeNull()
    expect(findHsAllTimeTeam(all, { school: "Boston College", debaters: "Le & Luo" })).toBeNull()
    expect(findHsAllTimeTeam(all, { label: "Nowhere LL" })).toBeNull()
    expect(findHsAllTimeTeam(all, { label: "Harker XY" })).toBeNull()
  })

  it("skips teams of another school", () => {
    const all = lists([hsTeam({ school: "Lexington", lastNames: "Le & Luo" })])
    expect(findHsAllTimeTeam(all, { label: "Harker LL" })).toBeNull()
  })

  it("with a year, skips pairs more than four years away and picks the nearest", () => {
    const early = harker({ firstYear: 2000, lastYear: 2002, rank: 1, debaters: "early" })
    const late = harker({ firstYear: 2016, lastYear: 2019, rank: 50, debaters: "late" })
    const all = lists([early, late])
    expect(findHsAllTimeTeam(all, { label: "Harker LL", year: 2018 })).toBe(late)
    expect(findHsAllTimeTeam(all, { label: "Harker LL", year: 2001 })).toBe(early)
    expect(findHsAllTimeTeam(all, { label: "Harker LL", year: 2010 })).toBeNull()
    expect(findHsAllTimeTeam(all, { label: "Harker LL", year: 2022 })).toBe(late)
    expect(findHsAllTimeTeam(all, { label: "Harker LL", year: 1990 })).toBeNull()
  })

  it("without a year, takes the best rank across events", () => {
    const pf = harker({ rank: 8, event: "Public Forum" })
    const ld = harker({ rank: 3, event: "Lincoln-Douglas" })
    const worse = harker({ rank: 12, event: "Policy" })
    expect(findHsAllTimeTeam(lists([pf, worse, ld]), { label: "Harker LL" })).toBe(ld)
  })

  it("breaks an equal gap by rank and keeps the first of equal ranks", () => {
    const a = harker({ rank: 4, firstYear: 2010, lastYear: 2012 })
    const b = harker({ rank: 2, firstYear: 2010, lastYear: 2012 })
    const c = harker({ rank: 2, firstYear: 2010, lastYear: 2012, debaters: "dup" })
    expect(findHsAllTimeTeam(lists([a, b, c]), { label: "Harker LL", year: 2011 })).toBe(b)
  })

  it("uses the ranking row's school over the label's", () => {
    const all = lists([harker()])
    expect(findHsAllTimeTeam(all, { label: "Hkr LL", ranking: { school: "Harker", name: "Le & Luo" } })).toBe(all["Public Forum"][0])
  })
})

describe("teamHoverBadges", () => {
  const row = (rank: number | undefined, extra: Record<string, unknown> = {}) => ({ school: "A", name: "B", ...(rank === undefined ? {} : { rank }), ...extra })

  it("badges first place, top ten and top 25 and nothing below", () => {
    expect(teamHoverBadges({ ranking: row(1) })).toEqual([{ label: "👑 #1 team", title: "Ranked first this season", tone: "gold" }])
    expect(teamHoverBadges({ ranking: row(10) })).toEqual([{ label: "Top 10", title: "Ranked #10 this season", tone: "side" }])
    expect(teamHoverBadges({ ranking: row(25) })).toEqual([{ label: "Top 25", title: "Ranked #25 this season", tone: "muted" }])
    expect(teamHoverBadges({ ranking: row(26) })).toEqual([])
    expect(teamHoverBadges({ ranking: row(undefined) })).toEqual([])
    expect(teamHoverBadges({})).toEqual([])
  })

  it("names a past season in the rank titles", () => {
    expect(teamHoverBadges({ ranking: row(1, { season: 2009 }) })[0]!.title).toBe("Ranked first in 2008-09")
    expect(teamHoverBadges({ ranking: row(5, { season: 2024 }) })[0]!.title).toBe("Ranked #5 in 2023-24")
    expect(teamHoverBadges({ ranking: row(20, { season: 2024 }) })[0]!.title).toBe("Ranked #20 in 2023-24")
  })

  it("awards the NDT GOAT badge to a top team, else to the best top debater", () => {
    const debaters = [
      { name: "A", rank: 40, of: 900, total: 1 },
      { name: "B", rank: 7, of: 900, total: 2 },
      { name: "C", rank: 9, of: 900, total: 3 },
    ]
    const team = { name: "A & B", rank: 12, of: 300, total: 5, mode: "teams" as const }
    expect(teamHoverBadges({ ndt: { school: "X", team, debaters } })).toEqual([
      { label: "🎖️ GOAT #12", title: "#12 of 300 NDT teams of all time", tone: "gold" },
    ])
    expect(teamHoverBadges({ ndt: { school: "X", team: { ...team, rank: GOAT_ALL_TIME_RANK + 1 }, debaters } })).toEqual([
      { label: "🎖️ GOAT debater #7", title: "B: #7 of 900 NDT debaters of all time", tone: "gold" },
    ])
    expect(teamHoverBadges({ ndt: { school: "X", team: null, debaters } })[0]!.label).toBe("🎖️ GOAT debater #7")
    expect(teamHoverBadges({ ndt: { school: "X", team: null, debaters: [{ name: "A", rank: 40, of: 900, total: 1 }] } })).toEqual([])
    expect(teamHoverBadges({ ndt: { school: "X", team: null, debaters: [] } })).toEqual([])
  })

  it("badges a high school all-time team and its titles, singular and plural", () => {
    const hs = hsTeam({ school: "Harker", lastNames: "Le & Luo", rank: 3, titles: 1, event: "Policy" })
    expect(teamHoverBadges({ hs })).toEqual([
      { label: "🎖️ GOAT #3 HS", title: "#3 all-time high school Policy team", tone: "gold" },
      { label: "🏆 1 title", title: "National titles (TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks, NSDA)", tone: "gold" },
    ])
    expect(teamHoverBadges({ hs: { ...hs, rank: 99, titles: 2 } })).toEqual([
      { label: "🏆 2 titles", title: "National titles (TOC, NDCA, Barkley, Cal, Harvard, Glenbrooks, NSDA)", tone: "gold" },
    ])
    expect(teamHoverBadges({ hs: { ...hs, rank: 99, titles: 0 } })).toEqual([])
  })

  it("badges TOC bids and a strong elim record on both sides", () => {
    expect(teamHoverBadges({ ranking: row(99, { tocBids: ["A"] }) })).toEqual([{ label: "1 TOC bid", tone: "side" }])
    expect(teamHoverBadges({ ranking: row(99, { tocBids: ["A", "B"] }) })).toEqual([{ label: "2 TOC bids", tone: "side" }])
    expect(teamHoverBadges({ ranking: row(99, { affElimWinRate: 70, negElimWinRate: 90 }) })).toEqual([
      { label: "Elim closer", title: "Wins at least 70% of elims on both sides", tone: "muted" },
    ])
    expect(teamHoverBadges({ ranking: row(99, { affElimWinRate: 70, negElimWinRate: 69 }) })).toEqual([])
    expect(teamHoverBadges({ ranking: row(99, { affElimWinRate: 80, negElimWinRate: null }) })).toHaveLength(1)
    expect(teamHoverBadges({ ranking: row(99, { affElimWinRate: null, negElimWinRate: null }) })).toEqual([])
  })
})

describe("teamHoverRadarData", () => {
  it("returns null without a current-season rank", () => {
    expect(teamHoverRadarData({ school: "A", name: "B" })).toBeNull()
    expect(teamHoverRadarData({ school: "A", name: "B", rank: 3, season: 2019 })).toBeNull()
  })

  it("plots win rates, rating and TOC bids on 0–100 spokes", () => {
    const data = teamHoverRadarData({
      school: "Harker",
      name: "Le & Luo",
      rank: 1,
      adjustedRating: 92,
      affWinRate: 80,
      negWinRate: 62.5,
      affElimWinRate: 100,
      negElimWinRate: null,
      tocBids: ["a", "b", "c"],
    })
    expect(data?.map((d) => d.metric)).toEqual(["Rating", "Elim neg", "Neg win", "Matches", "Aff win", "Elim aff"])
    expect(Object.fromEntries(data!.map((d) => [d.metric, d.score]))).toEqual({
      Rating: 92,
      "Elim neg": 0,
      "Neg win": 62.5,
      Matches: (3 / HOVER_RADAR_BIDS_FULL) * 100,
      "Aff win": 80,
      "Elim aff": 100,
    })
    expect(data!.find((d) => d.metric === "Elim neg")?.display).toBe("no rounds")
    expect(data!.find((d) => d.metric === "Rating")?.display).toBe("9.2")
    expect(data!.find((d) => d.metric === "Neg win")?.display).toBe("63%")
    expect(data!.find((d) => d.metric === "Matches")?.display).toBe("3")
  })

  it("caps bids at a full spoke and shows a dash when rating is missing", () => {
    const data = teamHoverRadarData({
      school: "A",
      name: "B",
      rank: 4,
      tocBids: ["a", "b", "c", "d", "e", "f"],
    })
    expect(data!.find((d) => d.metric === "Matches")?.score).toBe(100)
    expect(data!.find((d) => d.metric === "Matches")?.display).toBe("6")
    expect(data!.find((d) => d.metric === "Rating")).toEqual({ metric: "Rating", score: 0, display: "—" })
  })
})
