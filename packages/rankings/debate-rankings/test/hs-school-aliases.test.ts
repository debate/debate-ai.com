/**
 * @fileoverview High schools that sources spell more than one way — Bellarmine
 * College Preparatory (San Jose, CA) and Strake Jesuit College Preparatory
 * (Houston, TX) — fold into one program each: one handle, one set of program
 * points, no double counting on the Top 20 chart or all-time Schools list.
 */

import { describe, expect, it } from "vite-plus/test"
import {
  buildHsAllTimeSchools,
  buildHsEliteSchools,
  canonicalHsSchoolKey,
  hsSchoolStoredKeys,
  mergeSchoolSeasonRows,
  schoolStrengthTable,
  tocSeasonPoints,
  type RankingDataset,
  type SchoolSeasonPoints,
  type SchoolSeasonTeam,
} from "../src/index"
import {
  canonicalSchoolHandle,
  findSchoolEntries,
  rawSchoolHandle,
  schoolHandle,
  teamHandle,
} from "../src/leaderboard/profile/rankingProfileHelpers"
import { schoolMatchScore } from "../src/team-lookup"
import { bundledHsProgramRecords } from "../src/sync/hs-program-records"
import { matchTocSchool } from "../src/sync/toc-champions"

const CANONICAL = "bellarmine-college-preparatory-ca"
const STRAKE = "strake-jesuit-college-preparatory-tx"

describe("Bellarmine College Preparatory handles", () => {
  it("sends every spelling to the fuller handle with the state", () => {
    for (const name of [
      "Bellarmine",
      "Bellarmine (CA)",
      "Bellarmine College Prep",
      "Bellarmine College Preparatory",
      "Bellarmine College Preparatory (CA)",
    ]) {
      expect(schoolHandle(name), name).toBe(CANONICAL)
    }
  })

  it("redirects the old handles to the canonical one", () => {
    for (const handle of ["bellarmine", "bellarmine-college-prep", "bellarmine-college-preparatory", CANONICAL]) {
      expect(canonicalSchoolHandle(handle), handle).toBe(CANONICAL)
    }
  })

  it("keeps a college named Bellarmine apart", () => {
    expect(schoolMatchScore("Bellarmine University", "Bellarmine College Prep")).toBe(0)
    expect(schoolHandle("Bellarmine University (KY)")).not.toBe(CANONICAL)
    expect(rawSchoolHandle("Bellarmine University")).toBe("bellarmine-university")
    expect(canonicalSchoolHandle("bellarmine-university")).toBe("bellarmine-university")
  })

  it("puts its teams under the one school handle and still finds the old team handles", () => {
    const entry = (name: string, school: string) =>
      ({ rank: 1, school, name, adjustedRating: 1, matches: 1 }) as unknown as RankingDataset["entries"][number]
    const dataset = {
      id: "hscx",
      label: "HS Policy",
      entries: [entry("Chang & Sontakke", "Bellarmine College Prep"), entry("Hiremath & Midha", "Bellarmine")],
    } as RankingDataset
    expect(teamHandle({ school: "Bellarmine College Prep", name: "Chang & Sontakke" })).toBe(`${CANONICAL}-chang-sontakke`)
    expect(findSchoolEntries([dataset], "bellarmine")).toHaveLength(2)
    expect(findSchoolEntries([dataset], CANONICAL)).toHaveLength(2)
    expect(findSchoolEntries([dataset], "bellarmine-college-prep")).toHaveLength(2)
  })

  it("lists the stored spellings of the program", () => {
    expect(canonicalHsSchoolKey("bellarmine")).toBe(CANONICAL)
    expect(hsSchoolStoredKeys("bellarmine")).toEqual(expect.arrayContaining([CANONICAL, "bellarmine", "bellarmine-college-prep"]))
    expect(hsSchoolStoredKeys("harker")).toEqual(["harker"])
  })
})

describe("Bellarmine College Preparatory program points", () => {
  const records = bundledHsProgramRecords()
  const record = matchTocSchool("Bellarmine College Preparatory (CA)", records)!
  const tocPolicy = [...tocSeasonPoints(record, "Policy").values()].reduce((a, b) => a + b, 0)
  const tocLd = [...tocSeasonPoints(record, "Lincoln-Douglas").values()].reduce((a, b) => a + b, 0)
  const rows: SchoolSeasonPoints[] = [
    { school: "bellarmine", year: 2021, points: 50, event: "Policy" },
    { school: "bellarmine", year: 2022, points: 68.4, event: "Policy" },
    { school: "bellarmine-college-prep", year: 2021, points: 20, event: "Lincoln-Douglas" },
    { school: "bellarmine-college-prep", year: 2022, points: 6.2, event: "Lincoln-Douglas" },
  ]

  it("finds the Tournament of Champions record by every spelling of the handle", () => {
    expect(record.titles).toBeGreaterThan(0)
    for (const key of ["bellarmine", "bellarmine college prep", "bellarmine college preparatory ca"]) {
      expect(matchTocSchool(key, records)).toBe(record)
    }
  })

  it("adds the spellings' ranked points and the TOC record into one program per event", () => {
    const policy = schoolStrengthTable(rows, records, "Policy")
    expect(policy.has("bellarmine")).toBe(false)
    expect(policy.has(`toc:${record.school}`)).toBe(false)
    const total = [...policy.get(CANONICAL)!.values()].reduce((a, b) => a + b, 0)
    expect(total).toBeCloseTo(118.4 + tocPolicy, 5)

    const ld = schoolStrengthTable(rows, records, "Lincoln-Douglas")
    expect([...ld.get(CANONICAL)!.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(26.2 + tocLd, 5)
  })

  it("is one entry on the all-time list and the Top 20 chart, not two", () => {
    const list = buildHsAllTimeSchools(rows, "Policy", 2025, { records, count: 500 })
    const bellarmine = list.filter((row) => /bellarmine/i.test(row.school))
    expect(bellarmine).toHaveLength(1)
    expect(bellarmine[0]).toMatchObject({ handle: CANONICAL, school: record.school, titles: record.results.filter((r) => r.event === "Policy" && (r.place === "Champion" || r.place === "Co-champion")).length })
    expect(bellarmine[0]!.score).toBeCloseTo(118.4 + tocPolicy, 1)

    const chart = buildHsEliteSchools(rows, "Policy", 2025, new Map(), { records, count: 500 })
    expect(chart.schools.filter((row) => /bellarmine/i.test(row.school))).toHaveLength(1)
  })

  it("counts each spelling's points once when a variant row is passed", () => {
    const twice = [...rows, { school: CANONICAL, year: 2023, points: 1, event: "Policy" as const }]
    const policy = schoolStrengthTable(twice, records, "Policy")
    expect([...policy.get(CANONICAL)!.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(119.4 + tocPolicy, 5)
  })
})

describe("mergeSchoolSeasonRows", () => {
  const team = (rank: number, name: string): SchoolSeasonTeam => ({ rank, fieldSize: 500, name, bids: 0 })

  it("keeps the program's best two entries of all its spellings in a season", () => {
    const merged = mergeSchoolSeasonRows([
      { school: "bellarmine", format: "hsld", year: 2019, teams: [team(295, "Yeddula"), team(677, "Saoji")] },
      { school: "bellarmine-college-prep", format: "hsld", year: 2019, teams: [team(382, "Gottlieb"), team(689, "Pillai")] },
      { school: "bellarmine", format: "hspolicy", year: 2019, teams: [team(9, "Rengarajan & Vergho")] },
      { school: "harker", format: "hsld", year: 2019, teams: [team(1, "Daswani")] },
    ])
    expect(merged).toHaveLength(3)
    const ld = merged.find((row) => row.school === CANONICAL && row.format === "hsld")!
    expect(ld.teams.map((t) => t.name)).toEqual(["Yeddula", "Gottlieb"])
    expect(merged.find((row) => row.school === CANONICAL && row.format === "hspolicy")!.teams).toHaveLength(1)
    expect(merged.find((row) => row.school === "harker")!.teams).toHaveLength(1)
  })
})

describe("Strake Jesuit College Preparatory handles", () => {
  it("sends every spelling to the fuller handle with the state", () => {
    for (const name of [
      "Strake Jesuit",
      "Strake Jesuit (TX)",
      "Strake Jesuit College Prep",
      "Strake Jesuit College Preparatory",
      "Strake Jesuit College Preparatory (TX)",
    ]) {
      expect(schoolHandle(name), name).toBe(STRAKE)
    }
  })

  it("redirects the old handles to the canonical one", () => {
    for (const handle of [
      "strake-jesuit",
      "strake-jesuit-college-prep",
      "strake-jesuit-college-preparatory",
      STRAKE,
    ]) {
      expect(canonicalSchoolHandle(handle), handle).toBe(STRAKE)
    }
  })

  it("lists the stored spellings of the program", () => {
    expect(canonicalHsSchoolKey("strake-jesuit-college-prep")).toBe(STRAKE)
    expect(hsSchoolStoredKeys("strake-jesuit")).toEqual(
      expect.arrayContaining([STRAKE, "strake-jesuit", "strake-jesuit-college-prep", "strake-jesuit-college-preparatory"]),
    )
  })
})

describe("Strake Jesuit College Preparatory program points", () => {
  const records = bundledHsProgramRecords()
  const record = matchTocSchool("Strake Jesuit College Preparatory (TX)", records)!
  const tocLd = [...tocSeasonPoints(record, "Lincoln-Douglas").values()].reduce((a, b) => a + b, 0)
  const rows: SchoolSeasonPoints[] = [
    { school: "strake-jesuit-college-prep", year: 2021, points: 40, event: "Lincoln-Douglas" },
    { school: "strake-jesuit-college-prep", year: 2022, points: 25, event: "Lincoln-Douglas" },
    { school: "strake-jesuit-college-preparatory", year: 2023, points: 18, event: "Lincoln-Douglas" },
    { school: "strake-jesuit", year: 2024, points: 12, event: "Lincoln-Douglas" },
  ]

  it("finds the Tournament of Champions record by every spelling of the handle", () => {
    expect(record.titles).toBeGreaterThan(0)
    for (const key of ["strake jesuit", "strake jesuit college prep", "strake jesuit college preparatory tx"]) {
      expect(matchTocSchool(key, records)).toBe(record)
    }
  })

  it("adds Prep and Preparatory ranked points and the TOC record into one LD program", () => {
    const ld = schoolStrengthTable(rows, records, "Lincoln-Douglas")
    expect(ld.has("strake-jesuit")).toBe(false)
    expect(ld.has("strake-jesuit-college-prep")).toBe(false)
    expect(ld.has("strake-jesuit-college-preparatory")).toBe(false)
    expect(ld.has(`toc:${record.school}`)).toBe(false)
    const total = [...ld.get(STRAKE)!.values()].reduce((a, b) => a + b, 0)
    expect(total).toBeCloseTo(95 + tocLd, 5)
  })

  it("is one entry on the all-time list and the Top 20 chart, not two", () => {
    const list = buildHsAllTimeSchools(rows, "Lincoln-Douglas", 2025, { records, count: 500 })
    const strake = list.filter((row) => /strake/i.test(row.school))
    expect(strake).toHaveLength(1)
    expect(strake[0]).toMatchObject({
      handle: STRAKE,
      school: record.school,
      titles: record.results.filter(
        (r) =>
          r.event === "Lincoln-Douglas" &&
          r.year <= 2025 &&
          (r.place === "Champion" || r.place === "Co-champion"),
      ).length,
    })
    expect(strake[0]!.score).toBeCloseTo(95 + tocLd, 1)

    const chart = buildHsEliteSchools(rows, "Lincoln-Douglas", 2025, new Map(), { records, count: 500 })
    expect(chart.schools.filter((row) => /strake/i.test(row.school))).toHaveLength(1)
  })
})
