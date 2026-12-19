import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const csv = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock("../src/rating-offset", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/rating-offset")>()
  csv.load.mockImplementation(actual.loadCsvRankingDataset)
  return { ...actual, loadCsvRankingDataset: csv.load }
})

import {
  EXTINCTION_ELO_SHIFT,
  clearExtinctionCache,
  combineDebateData,
  currentRankingSeasonYear,
  extinctionEntries,
  extinctionSeasonCode,
  getDebateData,
  getDebateDataCached,
  hasExtinctionSeason,
  loadRankingDataset,
  mergeSideWinRates,
  parseSchoolTeamCode,
  type CombinedDebateData,
  type CombinedTeam,
} from "../src/extinction"
import type { RankingEntry } from "../src/types"

const team = (code: string, elo: number | null, extra: Partial<CombinedTeam> = {}): CombinedTeam => ({
  SchoolTeamCode: code,
  FullName1: null,
  FullName2: null,
  OverallELO: elo,
  tocBidCount: 0,
  tocBidTournamentCodes: [],
  ...extra,
})

const combined = (teams: CombinedTeam[], format: CombinedDebateData["format"] = "hspf"): CombinedDebateData => ({
  format,
  season: "25-26",
  attribution: "",
  generated: "",
  teams,
  tournaments: [],
  pending: [],
})

const entry = (school: string, name: string, extra: Partial<RankingEntry> = {}): RankingEntry => ({
  rank: 1,
  school,
  name,
  adjustedRating: 100,
  deviation: 0,
  matches: 0,
  rating: 100,
  hash: `${school}${name}`,
  affWinRate: null,
  negWinRate: null,
  affElimWinRate: null,
  negElimWinRate: null,
  ...extra,
})

beforeEach(() => {
  clearExtinctionCache()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("combineDebateData", () => {
  it("rejects a teams field that is not an array", () => {
    expect(() => combineDebateData("hspf", "25-26", { attribution: "", teams: '{"a":1}' }, null)).toThrow("Expected the ratings teams field to contain an array.")
    expect(() => combineDebateData("hspf", "25-26", { attribution: "", teams: "null" }, null)).toThrow("Expected the ratings teams field")
  })

  it("reads blank and non-numeric Elo as unknown, and missing Elo too", () => {
    const data = combineDebateData(
      "hspf",
      "25-26",
      {
        attribution: "x",
        teams: [
          { FullName1: "A", OverallELO: "", SchoolTeamCode: "One AA: A" },
          { FullName1: "B", OverallELO: "n/a", SchoolTeamCode: "Two BB: B" },
          { FullName1: "C", OverallELO: undefined as unknown as string, SchoolTeamCode: "Three CC: C" },
          { FullName1: "D", FullName2: "", OverallELO: " 1500 ", SchoolTeamCode: "Four DD: D" },
        ],
      },
      null,
    )
    expect(data.teams.map((t) => [t.SchoolTeamCode, t.OverallELO, t.FullName2])).toEqual([
      ["Four DD: D", 1500, null],
      ["One AA: A", null, null],
      ["Three CC: C", null, null],
      ["Two BB: B", null, null],
    ])
    expect(data.generated).toBe("")
    expect(data.tournaments).toEqual([])
  })

  it("tolerates a bid list without teams, tournaments or pending, and orders ties by bids, Elo then code", () => {
    const data = combineDebateData(
      "hspf",
      "25-26",
      {
        attribution: "",
        teams: [
          { FullName1: "A", OverallELO: "1500", SchoolTeamCode: "B School BB: A" },
          { FullName1: "B", OverallELO: "1500", SchoolTeamCode: "A School AA: B" },
          { FullName1: "C", OverallELO: "1600", SchoolTeamCode: "C School CC: C" },
        ],
      },
      { generated: "g" } as never,
    )
    expect(data.teams.map((t) => t.SchoolTeamCode)).toEqual(["C School CC: C", "A School AA: B", "B School BB: A"])
    expect(data.generated).toBe("g")
    expect(data.pending).toEqual([])
  })

  it("puts teams with bids first, bid-only teams after rated ones with equal bids", () => {
    const data = combineDebateData(
      "hspf",
      "25-26",
      { attribution: "", teams: [{ FullName1: "A", OverallELO: "1000", SchoolTeamCode: "Rated AA: A" }] },
      { generated: "", tournaments: [], pending: [], teams: [{ team: "Bid Only BB: B", bids: ["T1"] }, { team: "Rated AA: A", bids: ["T1"] }] },
    )
    expect(data.teams.map((t) => t.SchoolTeamCode)).toEqual(["Rated AA: A", "Bid Only BB: B"])
  })
})

describe("getDebateData failures", () => {
  it("rethrows a bids failure other than a missing file", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => (url.includes("/teams/") ? new Response(JSON.stringify({ attribution: "", teams: [] })) : new Response("boom", { status: 500, statusText: "Server Error" }))),
    )
    await expect(getDebateData("hspf", "25-26")).rejects.toThrow(/Failed to fetch .*bids.*: 500 Server Error/)
  })

  it("treats a forbidden or missing bids file as no bids", async () => {
    for (const status of [403, 404]) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => (url.includes("/teams/") ? new Response(JSON.stringify({ attribution: "", teams: [] })) : new Response("", { status }))),
      )
      expect((await getDebateData("hspf", "25-26")).generated).toBe("")
    }
  })

  it("passes the abort signal to both requests", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ attribution: "", teams: [], generated: "", tournaments: [], pending: [] })))
    vi.stubGlobal("fetch", fetchMock)
    const controller = new AbortController()
    await getDebateData("hspf", "25-26", controller.signal)
    expect(fetchMock.mock.calls.map((c) => c[1]?.signal)).toEqual([controller.signal, controller.signal])
  })
})

describe("parseSchoolTeamCode", () => {
  it("keeps the head whole when it has no trailing initials, and trims inner whitespace", () => {
    expect(parseSchoolTeamCode("Whitney Young: Boss & Mohan")).toEqual({ school: "Whitney", code: "Young", names: "Boss & Mohan" })
    expect(parseSchoolTeamCode("No colon here")).toEqual({ school: "No colon here", code: "", names: "" })
    expect(parseSchoolTeamCode(" Greenhill   RS :  Reddy & Shah ")).toEqual({ school: "Greenhill", code: "RS", names: "Reddy & Shah" })
    expect(parseSchoolTeamCode("OnlyOne: Solo")).toEqual({ school: "OnlyOne", code: "", names: "Solo" })
    expect(parseSchoolTeamCode("Long TOOLONG: A & B")).toEqual({ school: "Long TOOLONG", code: "", names: "A & B" })
  })
})

describe("extinctionEntries", () => {
  it("names LD entries by the debater's full name and falls back to the listed names", () => {
    const ld = extinctionEntries(
      combined(
        [
          team("Harker AB: Brown", 1800, { FullName1: "Alice Brown" }),
          team("Gunn CD: Doe & Roe", 1700, { FullName1: "Cy Doe", FullName2: "Di Roe" }),
          team("Lexington EF", 1600, { FullName1: "Ed Fox", FullName2: " " }),
          team("Lexington GH", 1500, { FullName1: "Gil Hart", FullName2: "Hal Ito" }),
        ],
        "hsld",
      ),
    )
    expect(ld.map((e) => [e.school, e.name])).toEqual([
      ["Harker", "Alice Brown"],
      ["Gunn", "Doe & Roe"],
      ["Lexington EF", "Ed Fox"],
      ["Lexington GH", "Gil Hart & Hal Ito"],
    ])
    expect(ld[2]!.debaters).toEqual(["Ed Fox"])
  })

  it("ranks bid-only teams last at the floor and sorts ties by bids then school", () => {
    const entries = extinctionEntries(
      combined([
        team("Zed ZZ: Z & Z", null, { tocBidTournamentCodes: ["a"] }),
        team("Alpha AA: A & A", null),
        team("Beta BB: B & B", null, { tocBidTournamentCodes: ["a", "b"] }),
        team("Top TT: T & T", 1900),
      ]),
    )
    expect(entries.map((e) => e.school)).toEqual(["Top", "Beta", "Zed", "Alpha"])
    expect(entries.map((e) => e.rank)).toEqual([1, 2, 3, 4])
    expect(entries[1]!.rating).toBe(0 - EXTINCTION_ELO_SHIFT)
    expect(entries[0]!.rating).toBe(1900 - EXTINCTION_ELO_SHIFT)
  })

  it("keeps the code undefined when the team code has no initials and gives every entry a distinct stable hash", () => {
    const entries = extinctionEntries(combined([team("Solo School: A & B", 1500), team("Other School: C & D", 1400)]))
    expect(entries.every((e) => e.teamCode === undefined)).toBe(true)
    expect(new Set(entries.map((e) => e.hash)).size).toBe(2)
    expect(extinctionEntries(combined([team("Solo School: A & B", 1500)]))[0]!.hash).toBe(entries[0]!.hash)
  })
})

describe("mergeSideWinRates edge cases", () => {
  it("ignores CSV rows without debater names and entries it cannot match", () => {
    const merged = mergeSideWinRates([entry("Harker", "Le & Luo")], [entry("Harker", "", { affWinRate: 90 }), entry("Gunn", "Falk & Sabnani", { affWinRate: 80 })])
    expect(merged[0]!.affWinRate).toBeNull()
  })

  it("uses the lone same-pair row when the schools do not look alike, once", () => {
    const csv = entry("Totally Different", "Le & Luo", { matches: 12, affWinRate: 70, negWinRate: 60, affElimWinRate: 50, negElimWinRate: 40 })
    const merged = mergeSideWinRates([entry("Harker", "Luo & Le"), entry("Harker", "Le & Luo")], [csv])
    expect(merged[0]).toMatchObject({ matches: 12, affWinRate: 70, negWinRate: 60, affElimWinRate: 50, negElimWinRate: 40 })
    expect(merged[1]!.affWinRate).toBeNull()
  })

  it("does not guess among several same-pair rows from other schools", () => {
    const merged = mergeSideWinRates([entry("Harker", "Le & Luo")], [entry("Alpha", "Le & Luo", { affWinRate: 1 }), entry("Beta", "Le & Luo", { affWinRate: 2 })])
    expect(merged[0]!.affWinRate).toBeNull()
  })

  it("prefers the better-matching school among same-pair rows", () => {
    const merged = mergeSideWinRates(
      [entry("Harker School Independent", "Le & Luo")],
      [entry("Harker Academy East", "Le & Luo", { affWinRate: 10 }), entry("Harker", "Le & Luo", { affWinRate: 20 })],
    )
    expect(merged[0]!.affWinRate).toBe(20)
  })
})

describe("seasons", () => {
  it("rolls the season over on July 1", () => {
    expect(currentRankingSeasonYear(new Date(2026, 5, 30))).toBe(2026)
    expect(currentRankingSeasonYear(new Date(2026, 6, 1))).toBe(2027)
    expect(currentRankingSeasonYear(new Date(2026, 11, 31))).toBe(2027)
    expect(currentRankingSeasonYear(new Date(2026, 0, 1))).toBe(2026)
    expect(extinctionSeasonCode(2000)).toBe("99-00")
    expect(extinctionSeasonCode(2010)).toBe("09-10")
  })
})

describe("getDebateDataCached", () => {
  it("shares one request per format and season, and retries after a failure", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (fetchMock.mock.calls.length <= 2) return new Response("down", { status: 500, statusText: "Server Error" })
      return new Response(JSON.stringify(url.includes("/teams/") ? { attribution: "a", teams: [] } : { generated: "g", tournaments: [], pending: [], teams: [] }))
    })
    vi.stubGlobal("fetch", fetchMock)
    const first = getDebateDataCached("hspf", "25-26")
    expect(getDebateDataCached("hspf", "25-26")).toBe(first)
    await expect(first).rejects.toThrow(/500/)
    await Promise.resolve()
    const second = getDebateDataCached("hspf", "25-26")
    expect(second).not.toBe(first)
    expect((await second).generated).toBe("g")
    expect(getDebateDataCached("hspf", "25-26")).toBe(second)
    expect(getDebateDataCached("hspf", "24-25")).not.toBe(second)
  })
})

describe("loadRankingDataset failures", () => {
  const down = () => vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 500, statusText: "Server Error" })))

  it("rejects an unknown dataset", async () => {
    await expect(loadRankingDataset("nope" as never)).rejects.toThrow("Unknown rankings dataset: nope")
  })

  it("fails for the current season when Extinction.GG is down and the CSVs cannot load either", async () => {
    down()
    csv.load.mockRejectedValueOnce(new Error("csv missing"))
    await expect(loadRankingDataset("hspf")).rejects.toThrow("Failed to load HS Public Forum rankings.")
  })

  it("surfaces an Extinction.GG failure for a past season without trying the CSVs", async () => {
    down()
    csv.load.mockClear()
    await expect(loadRankingDataset("hspf", 2020)).rejects.toThrow(/500/)
    expect(csv.load).not.toHaveBeenCalled()
  })

  it("has no Extinction.GG season for a dataset it does not rate", () => {
    expect(hasExtinctionSeason("hsld_sepoct", 2020)).toBe(false)
  })
})
