import { describe, expect, it } from "vite-plus/test"
import {
  canonicalSchoolHandle,
  findNdtSchoolHistory,
  findSchoolEntries,
  findTeamEntries,
  findVideoTeamProfile,
  findVideoTeamRanking,
  formatNationalTopPercent,
  profileSlug,
  schoolAliases,
  schoolDivisionRadarData,
  videoStyleDatasetId,
  withoutUniversity,
  type ProfileEntry,
} from "../src/leaderboard/profile/rankingProfileHelpers"
import type { RankingDataset, RankingEntry } from "../src/types"

function entry(rank: number, school: string, name: string, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 10,
    rating: 100 - rank,
    hash: `${school}${name}`,
    affWinRate: 50,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: null,
    ...extra,
  }
}

const dataset = (id: RankingDataset["id"], label: string, entries: RankingEntry[]) => ({ id, label, entries }) as unknown as RankingDataset

describe("slugs and handles with missing input", () => {
  it("treats a missing name as empty", () => {
    expect(profileSlug(undefined as unknown as string)).toBe("")
    expect(withoutUniversity(undefined as unknown as string)).toBe("")
  })

  it("finds nothing for an empty or all-punctuation slug", () => {
    const sets = [dataset("hspf", "HS Public Forum", [entry(1, "Harker", "Le & Luo")])]
    expect(findTeamEntries(sets, "")).toEqual([])
    expect(findSchoolEntries(sets, "---")).toEqual([])
  })

  it("uses a slug whose percent-encoding is malformed as written", () => {
    const sets = [dataset("hspf", "HS Public Forum", [entry(1, "Harker", "Le & Luo")])]
    expect(findSchoolEntries(sets, "harker%E0%A4%A")).toEqual([])
    expect(findSchoolEntries(sets, "harker")).toHaveLength(1)
    expect(canonicalSchoolHandle("100%")).toBe("100")
  })

  it("lists no aliases for a school without college names", () => {
    expect(schoolAliases("harker")).toEqual([])
    expect(schoolAliases("not-a-school")).toEqual([])
  })
})

describe("video team lookups", () => {
  const pf = dataset("hspf", "HS Public Forum", [entry(1, "Harker", "Le & Luo", { matches: 30 }), entry(2, "Gunn", "Falk & Sabnani", { matches: 12 })])
  const cx = dataset("hscx", "HS Policy", [entry(1, "Harker", "Le & Luo")])

  it("maps a video style to its full-season dataset", () => {
    expect(videoStyleDatasetId(2)).toBe("hspf")
    expect(videoStyleDatasetId(1)).toBe("hscx")
    expect(videoStyleDatasetId(3)).toBe("hsld")
    expect(videoStyleDatasetId(4)).toBe("cpd")
    expect(videoStyleDatasetId(9)).toBeNull()
    expect(videoStyleDatasetId("2")).toBeNull()
    expect(videoStyleDatasetId(undefined)).toBeNull()
  })

  it("finds the ranking row in the dataset of the round's style", () => {
    expect(findVideoTeamRanking([pf, cx], 2, "Harker LL")?.name).toBe("Le & Luo")
    expect(findVideoTeamRanking([pf, cx], 2, "Gunn FS")?.rank).toBe(2)
    expect(findVideoTeamRanking([pf, cx], 1, "Gunn FS")).toBeNull()
  })

  it("is null for an unknown style, a dataset that is not loaded, or a blank label", () => {
    expect(findVideoTeamRanking([pf], 9, "Harker LL")).toBeNull()
    expect(findVideoTeamRanking([pf], 1, "Harker LL")).toBeNull()
    expect(findVideoTeamRanking([pf], 2, "   ")).toBeNull()
    expect(findVideoTeamRanking([pf], 2, null)).toBeNull()
    expect(findVideoTeamRanking([pf], 2, undefined)).toBeNull()
    expect(findVideoTeamRanking([pf], 2, "Nobody ZZ")).toBeNull()
  })

  it("tags the profile row with its dataset, field size and busiest entry", () => {
    expect(findVideoTeamProfile([pf], 2, "Harker LL")).toMatchObject({ datasetId: "hspf", datasetLabel: "HS Public Forum", fieldSize: 2, maxMatches: 30 })
    expect(findVideoTeamProfile([pf], 1, "Harker LL")).toBeNull()
    expect(findVideoTeamProfile([pf], 2, " ")).toBeNull()
  })
})

describe("formatNationalTopPercent", () => {
  it("keeps one decimal at or below 1%, floored at 0.1%", () => {
    expect(formatNationalTopPercent(0)).toBe("0.1%")
    expect(formatNationalTopPercent(0.05)).toBe("0.1%")
    expect(formatNationalTopPercent(0.5)).toBe("0.5%")
    expect(formatNationalTopPercent(1)).toBe("1.0%")
  })

  it("rounds to a whole percent above 1%", () => {
    expect(formatNationalTopPercent(1.4)).toBe("1%")
    expect(formatNationalTopPercent(2)).toBe("2%")
    expect(formatNationalTopPercent(33.333)).toBe("33%")
  })
})

describe("schoolDivisionRadarData averages", () => {
  const row = (rank: number, matches: number, extra: Partial<RankingEntry> = {}): ProfileEntry => ({
    datasetId: "hspf",
    datasetLabel: "HS Public Forum",
    fieldSize: 11,
    maxMatches: 0,
    entry: entry(rank, "Harker", `Team ${rank}`, { matches, ...extra }),
  })

  it("scores matches 0 when nobody played and rounds the average match count", () => {
    const radar = schoolDivisionRadarData([row(2, 0), row(3, 1)])
    const matches = radar.find((p) => p.metric === "Matches")!
    expect(matches).toEqual({ metric: "Matches", score: 0, display: "1 of 0 max" })
    expect(radar.find((p) => p.metric === "Ranking")!.display).toBe("#2 of 11")
  })

  it("shows rounded averages for matches and win rates", () => {
    const radar = schoolDivisionRadarData([
      { ...row(1, 4), maxMatches: 8, entry: entry(1, "Harker", "A", { matches: 4, affWinRate: 60 }) },
      { ...row(2, 6), maxMatches: 8, entry: entry(2, "Harker", "B", { matches: 6, affWinRate: 65 }) },
    ])
    expect(radar.find((p) => p.metric === "Matches")!.display).toBe("5 of 8 max")
    expect(radar.find((p) => p.metric === "Aff win")!.display).toBe("63%")
    expect(radar.find((p) => p.metric === "Neg win")!.display).toBe("50%")
  })

  it("scores a one-entry field at the top of the ranking spoke", () => {
    const solo: ProfileEntry = { ...row(1, 3), fieldSize: 1, maxMatches: 3 }
    expect(schoolDivisionRadarData([solo]).find((p) => p.metric === "Ranking")).toEqual({ metric: "Ranking", score: 100, display: "#1 of 1" })
  })
})

describe("findNdtSchoolHistory edge cases", () => {
  const schools = [{ school: "Georgetown College (KY)" }, { school: "Georgetown University (DC)" }, { school: "Boston College (MA)" }, { school: "Michigan State University (MI)" }, { school: "University of Texas - Austin (TX)" }, { school: "University of Texas - Arlington (TX)" }]

  it("returns an exact match first and never matches a high school", () => {
    expect(findNdtSchoolHistory(schools, "Georgetown College (KY)")).toBe(schools[0])
    expect(findNdtSchoolHistory(schools, "Harvard-Westlake School")).toBeNull()
  })

  it("lets College in the name pick between a college and a university of the same name", () => {
    expect(findNdtSchoolHistory(schools, "Georgetown")).toBe(schools[1])
    expect(findNdtSchoolHistory(schools, "Georgetown College")).toBe(schools[0])
    expect(findNdtSchoolHistory(schools, "Boston College")).toBe(schools[2])
  })

  it("does not land a bare name on a longer one, and keeps a system's name on its main campus", () => {
    expect(findNdtSchoolHistory(schools, "Michigan")).toBe(schools[3])
    expect(findNdtSchoolHistory(schools, "Texas")).toBe(schools[4])
    expect(findNdtSchoolHistory(schools, "UT Arlington")).toBe(schools[5])
    expect(findNdtSchoolHistory(schools, "Nowhere State")).toBeNull()
    expect(findNdtSchoolHistory([], "Michigan")).toBeNull()
  })
})
