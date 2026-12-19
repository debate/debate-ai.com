import { describe, expect, it } from "vite-plus/test"
import {
  HARVARD_RESULTS,
  HARVARD_YEARS,
  findHarvardSchoolResults,
  isHarvardTitle,
  type HarvardResult,
} from "../../src/sync/harvard-champions"

describe("HARVARD_RESULTS", () => {
  it("only lists years on record, in order, with every field filled", () => {
    const years = HARVARD_RESULTS.map((r) => r.year)
    expect(years).toEqual([...years].sort((a, b) => a - b))
    for (const r of HARVARD_RESULTS) {
      expect(HARVARD_YEARS).toContain(r.year)
      expect(["Lincoln-Douglas", "Public Forum"]).toContain(r.event)
      expect(["Champion", "Co-champion", "Finalist", "Top speaker"]).toContain(r.place)
      expect(r.school.trim()).not.toBe("")
      expect(r.competitors.trim()).not.toBe("")
    }
    expect(new Set(HARVARD_RESULTS.map((r) => r.year))).toEqual(new Set(HARVARD_YEARS))
  })

  it("covers LD and PF champions across the recent decades", () => {
    expect(new Set(HARVARD_RESULTS.map((r) => r.event))).toEqual(new Set(["Lincoln-Douglas", "Public Forum"]))
    const champions = HARVARD_RESULTS.filter(isHarvardTitle).map((r) => `${r.year} ${r.event}`)
    expect(champions).toEqual(
      expect.arrayContaining([
        "2014 Lincoln-Douglas",
        "2014 Public Forum",
        "2022 Lincoln-Douglas",
        "2024 Public Forum",
        "2025 Public Forum",
      ]),
    )
    expect(HARVARD_RESULTS.some((r) => r.year === 2026)).toBe(false)
  })

  it("counts co-champions as titles", () => {
    expect(isHarvardTitle({ place: "Champion" })).toBe(true)
    expect(isHarvardTitle({ place: "Co-champion" })).toBe(true)
    expect(isHarvardTitle({ place: "Finalist" })).toBe(false)
    const co = HARVARD_RESULTS.filter((r) => r.place === "Co-champion")
    expect(co.map((r) => `${r.year} ${r.competitors}`)).toEqual(
      expect.arrayContaining(["2017 Jack Wareham", "2017 Nina Potischman", "2018 Ishan Bhatt", "2018 Sekou Cisse"]),
    )
  })
})

describe("findHarvardSchoolResults", () => {
  const results: HarvardResult[] = [
    { year: 2018, event: "Public Forum", place: "Champion", school: "Plano West Senior High School (TX)", competitors: "A & B" },
    { year: 2020, event: "Public Forum", place: "Champion", school: "Plano West", competitors: "C & D" },
    { year: 2022, event: "Lincoln-Douglas", place: "Champion", school: "Strake Jesuit College Preparatory (TX)", competitors: "E" },
  ]

  it("groups spellings of the same school together", () => {
    const found = findHarvardSchoolResults("Plano West", results)
    expect(found.map((r) => r.year)).toEqual([2018, 2020])
  })

  it("returns nothing for an unknown school", () => {
    expect(findHarvardSchoolResults("Nowhere Academy", results)).toEqual([])
    expect(findHarvardSchoolResults("", results)).toEqual([])
  })

  it("looks in the bundled results by default", () => {
    expect(findHarvardSchoolResults("Plano West Senior High School").some((r) => r.place === "Champion")).toBe(true)
    expect(findHarvardSchoolResults("Harrison High School").map((r) => r.year)).toEqual(
      expect.arrayContaining([2014, 2021]),
    )
  })
})
