import { describe, expect, it } from "vite-plus/test"
import {
  NSDA_NO_CHAMPION_YEARS,
  NSDA_RESULTS,
  NSDA_YEARS,
  findNsdaSchoolResults,
  isNsdaTitle,
  type NsdaResult,
} from "../../src/sync/nsda-champions"

const names = (competitors: string) => competitors.split(/\s*(?:&|\/|,| and )\s*/i).filter(Boolean)

describe("NSDA_RESULTS", () => {
  it("only lists years on record, in order, with every field filled", () => {
    const years = NSDA_RESULTS.map((r) => r.year)
    expect(years).toEqual([...years].sort((a, b) => a - b))
    for (const r of NSDA_RESULTS) {
      expect(NSDA_YEARS).toContain(r.year)
      expect(["Policy", "Lincoln-Douglas", "Public Forum"]).toContain(r.event)
      expect(["Champion", "Co-champion"]).toContain(r.place)
      expect(r.school.trim()).not.toBe("")
      expect(r.competitors.trim()).not.toBe("")
    }
    expect(new Set(NSDA_RESULTS.map((r) => r.year))).toEqual(new Set(NSDA_YEARS))
  })

  it("covers Policy 1931–1941 and 1950–2026, LD 1980–2026 and PF 2003–2026", () => {
    const policy = NSDA_RESULTS.filter((r) => r.event === "Policy")
    const ld = NSDA_RESULTS.filter((r) => r.event === "Lincoln-Douglas")
    const pf = NSDA_RESULTS.filter((r) => r.event === "Public Forum")
    expect(policy.some((r) => r.year === 1931)).toBe(true)
    expect(policy.some((r) => r.year === 2026)).toBe(true)
    for (const year of NSDA_NO_CHAMPION_YEARS) {
      expect(NSDA_RESULTS.some((r) => r.year === year)).toBe(false)
      expect(NSDA_YEARS).not.toContain(year)
    }
    expect(new Set(ld.map((r) => r.year))).toEqual(new Set(Array.from({ length: 47 }, (_, i) => 1980 + i)))
    expect(new Set(pf.map((r) => r.year))).toEqual(new Set(Array.from({ length: 24 }, (_, i) => 2003 + i)))
    expect(ld).toHaveLength(47)
    expect(pf).toHaveLength(24)
  })

  it("keeps early Policy teams of 3 or 4 and the 2005, 2019 and 2024 ties", () => {
    const sizes = Object.fromEntries(
      NSDA_RESULTS.filter((r) => r.event === "Policy" && r.year <= 1941).map((r) => [r.year, names(r.competitors).length]),
    )
    expect(sizes).toEqual({
      1931: 4,
      1932: 3,
      1933: 3,
      1934: 2,
      1935: 2,
      1936: 4,
      1937: 3,
      1938: 2,
      1939: 3,
      1940: 3,
      1941: 4,
    })
    const ties = NSDA_RESULTS.filter((r) => r.place === "Co-champion").map((r) => `${r.year} ${r.competitors}`)
    expect(ties).toEqual([
      "2005 Alex Lamballe & Tripp Rebrovick",
      "2005 Matt Bodnar & Kevin Wieck",
      "2019 Jake Berry & Jimin Park",
      "2019 Raina Peter & Grace Kessler",
      "2024 Andrew Huang & Shae McInnis",
      "2024 Surya Krishnapillai & Rohan Lingam",
    ])
    expect(isNsdaTitle({ place: "Champion" })).toBe(true)
    expect(isNsdaTitle({ place: "Co-champion" })).toBe(true)
  })

  it("records the paste's Policy, PF and LD champions, including filled omitted years", () => {
    const row = (year: number, event: NsdaResult["event"]) =>
      NSDA_RESULTS.filter((r) => r.year === year && r.event === event).map((r) => r.competitors)
    expect(row(2026, "Policy")).toEqual(["Jordan Yao & Ethan Huang"])
    expect(row(1992, "Policy")).toEqual(["David Reymann & Jonathon Reymann"])
    expect(row(2012, "Public Forum")).toEqual(["Anuj Sharma & Aneesh Chona"])
    expect(row(2003, "Public Forum")).toEqual(["Francis Hatch & Meredith Price"])
    expect(row(2015, "Public Forum")).toEqual(["Will Arnesen & Sam Arnesen"])
    expect(row(1980, "Lincoln-Douglas")).toEqual(["Mary Ambrose"])
    expect(row(2018, "Lincoln-Douglas")).toEqual(["Ishan Bhatt"])
    expect(NSDA_RESULTS.find((r) => r.year === 2018 && r.event === "Lincoln-Douglas")?.school).toBe(
      "St. Andrew's Episcopal (MS)",
    )
    expect(NSDA_RESULTS.find((r) => r.year === 2008 && r.event === "Lincoln-Douglas")?.school).toBe(
      "Strake Jesuit College Preparatory (TX)",
    )
  })
})

describe("findNsdaSchoolResults", () => {
  it("finds a school's titles by the rankings spelling", () => {
    expect(findNsdaSchoolResults("Greenhill School (TX)").map((r) => `${r.year} ${r.event}`)).toEqual([
      "1996 Policy",
      "1997 Lincoln-Douglas",
      "1998 Policy",
      "2016 Lincoln-Douglas",
    ])
    expect(findNsdaSchoolResults("Bellarmine").some((r) => r.year === 2024 && r.place === "Co-champion")).toBe(true)
  })

  it("keeps same-named schools apart by state", () => {
    expect(findNsdaSchoolResults("Mountain View High School (CA)").map((r) => r.year)).toEqual([2024])
    expect(findNsdaSchoolResults("Mountain View High School (AZ)").map((r) => r.year)).toEqual([2003])
    expect(findNsdaSchoolResults("Miami (OK)").map((r) => r.year)).toEqual([1931])
    expect(findNsdaSchoolResults("Miami Senior (FL)").map((r) => r.year)).toEqual([1955])
  })

  it("returns nothing for an unknown school", () => {
    expect(findNsdaSchoolResults("Nowhere Imaginary High School")).toEqual([])
    expect(findNsdaSchoolResults("")).toEqual([])
  })
})
