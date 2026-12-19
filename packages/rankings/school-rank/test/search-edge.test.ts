import { describe, expect, it } from "vite-plus/test"
import { SCHOOLS, divisionRank, nameKey, schoolsInDivision, slugify, topSchools } from "../src/schools"
import { parseSchoolSearchParams, searchSchools, searchSchoolsFromParams } from "../src/search"

describe("slugify / nameKey", () => {
  it("strips accents, apostrophes and punctuation", () => {
    expect(slugify("St. Mark’s School & Co.")).toBe("st-marks-school-and-co")
    expect(slugify("Café Été")).toBe("cafe-ete")
    expect(slugify("  --Hello__World--  ")).toBe("hello-world")
  })

  it("returns an empty string for empty or symbol-only input", () => {
    expect(slugify("")).toBe("")
    expect(slugify("***")).toBe("")
  })

  it("nameKey drops only a leading 'the'", () => {
    expect(nameKey("The Ohio State University")).toBe("ohio-state-university")
    expect(nameKey("Bathe the School")).toBe("bathe-the-school")
    expect(nameKey("Theodore High")).toBe("theodore-high")
  })

  it("treats curly and straight apostrophes the same", () => {
    expect(nameKey("St. Mark's")).toBe(nameKey("St. Mark’s"))
  })
})

describe("divisionRank / topSchools / schoolsInDivision", () => {
  it("uses U.S. News for colleges and public schools, Niche for private", () => {
    const college = SCHOOLS.find((s) => s.division === "college")!
    const priv = SCHOOLS.find((s) => s.division === "private-high-school" && s.nicheRank !== null)!
    expect(divisionRank(college)).toBe(college.usNewsRank)
    expect(divisionRank(priv)).toBe(priv.nicheRank)
    expect(divisionRank(priv, "usNews")).toBeNull()
  })

  it("returns [] for count 0 and no more than exist for a huge count", () => {
    expect(topSchools("college", 0)).toEqual([])
    const all = topSchools("college", 1e6)
    expect(all.length).toBeGreaterThan(0)
    expect(all.length).toBeLessThanOrEqual(schoolsInDivision("college").length)
  })

  it("never returns unranked schools and sorts ascending", () => {
    for (const division of ["college", "public-high-school", "private-high-school"] as const) {
      const ranks = topSchools(division, 50).map((s) => divisionRank(s))
      expect(ranks.every((r) => r !== null)).toBe(true)
      expect([...ranks].sort((a, b) => (a as number) - (b as number))).toEqual(ranks)
    }
  })

  it("can order a division by the other ranking", () => {
    const byNiche = topSchools("public-high-school", 5, "niche")
    expect(byNiche.map((s) => s.nicheRank)).toEqual([...byNiche.map((s) => s.nicheRank)].sort((a, b) => a! - b!))
  })

  it("schoolsInDivision only returns that division", () => {
    expect(schoolsInDivision("private-high-school").every((s) => s.type === "private")).toBe(true)
    expect(schoolsInDivision("college").every((s) => s.level === "college")).toBe(true)
  })
})

describe("searchSchools edge cases", () => {
  it("returns [] for empty, whitespace and no-match queries", () => {
    expect(searchSchools("")).toEqual([])
    expect(searchSchools("\t\n")).toEqual([])
    expect(searchSchools("zzqxjvkw")).toEqual([])
  })

  it("is case- and punctuation-insensitive for exact matches", () => {
    expect(searchSchools("MiT")[0].school.name).toBe("Massachusetts Institute of Technology")
    expect(searchSchools("HARVARD UNIVERSITY")[0].school.name).toBe("Harvard University")
    expect(searchSchools("the harvard university")[0].school.name).toBe("Harvard University")
  })

  it("gives exact matches score 0 and fuzzy matches a higher score", () => {
    const results = searchSchools("harvard", { limit: 20 })
    expect(results[0].score).toBe(0)
    expect(results.some((r) => r.score > 0)).toBe(true)
  })

  it("never returns the same school twice", () => {
    const results = searchSchools("high school", { limit: 100 })
    const ids = results.map((r) => r.school.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("honours limit values of 1 and defaults to 10", () => {
    expect(searchSchools("school", { limit: 1 })).toHaveLength(1)
    expect(searchSchools("school").length).toBeLessThanOrEqual(10)
  })

  it("returns [] when filters exclude everything", () => {
    expect(searchSchools("harvard", { level: "college", type: "private", state: "ZZ" })).toEqual([])
    expect(searchSchools("harvard", { division: "private-high-school", level: "college" })).toEqual([])
  })

  it("accepts a lowercase state filter", () => {
    const r = searchSchools("university", { state: "ma", level: "college", limit: 50 })
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((x) => x.school.state === "MA")).toBe(true)
  })

  it("hasWordmark: false only returns schools without a wordmark", () => {
    const r = searchSchools("school", { hasWordmark: false, limit: 30 })
    expect(r.length).toBeGreaterThan(0)
    expect(r.every((x) => !x.wordmark)).toBe(true)
  })

  it("mirrors each result's wordmark from its school", () => {
    for (const r of searchSchools("university", { limit: 30 })) expect(r.wordmark).toBe(r.school.wordmark)
  })
})

describe("parseSchoolSearchParams edge cases", () => {
  it("returns an empty query and options for no params", () => {
    expect(parseSchoolSearchParams("")).toEqual({ query: "", options: {} })
  })

  it("accepts URLSearchParams, strings and records", () => {
    const expected = { query: "yale", options: { level: "college" } }
    expect(parseSchoolSearchParams(new URLSearchParams("q=yale&level=college"))).toEqual(expected)
    expect(parseSchoolSearchParams("?q=yale&level=college".slice(1))).toEqual(expected)
    expect(parseSchoolSearchParams({ q: "yale", level: "college" })).toEqual(expected)
  })

  it("prefers q over query", () => {
    expect(parseSchoolSearchParams("q=a&query=b").query).toBe("a")
    expect(parseSchoolSearchParams("query=b").query).toBe("b")
  })

  it.each(["college", "colleges", "University", "UNIVERSITIES"])("maps level %s to college", (level) => {
    expect(parseSchoolSearchParams({ level }).options.level).toBe("college")
  })

  it.each(["hs", "HS", "high school", "high_school", "High-Schools", "highschool"])("maps level %s to high-school", (level) => {
    expect(parseSchoolSearchParams({ level }).options.level).toBe("high-school")
  })

  it("ignores unknown level, type and division values", () => {
    expect(parseSchoolSearchParams({ level: "middle", type: "charter", division: "nope" }).options).toEqual({})
  })

  it("lowercases type and division", () => {
    expect(parseSchoolSearchParams({ type: "PUBLIC" }).options.type).toBe("public")
    expect(parseSchoolSearchParams({ division: "Public-High-School" }).options.division).toBe("public-high-school")
  })

  it("only accepts two-letter states and uppercases them", () => {
    expect(parseSchoolSearchParams({ state: " tx " }).options.state).toBe("TX")
    expect(parseSchoolSearchParams({ state: "Texas" }).options.state).toBeUndefined()
    expect(parseSchoolSearchParams({ state: "1a" }).options.state).toBeUndefined()
    expect(parseSchoolSearchParams({ state: "" }).options.state).toBeUndefined()
  })

  it.each(["0", "false", "FALSE", "no", "No"])("reads wordmark=%s as false", (v) => {
    expect(parseSchoolSearchParams({ wordmark: v }).options.hasWordmark).toBe(false)
  })

  it.each(["1", "true", "yes", ""])("reads wordmark=%j as true", (v) => {
    expect(parseSchoolSearchParams({ wordmark: v }).options.hasWordmark).toBe(true)
  })

  it.each(["0", "-3", "2.5", "abc", "", "Infinity"])("drops invalid limit %j", (v) => {
    expect(parseSchoolSearchParams({ limit: v }).options.limit).toBeUndefined()
  })

  it("keeps a valid positive integer limit", () => {
    expect(parseSchoolSearchParams({ limit: "25" }).options.limit).toBe(25)
  })

  it("searchSchoolsFromParams with no query returns []", () => {
    expect(searchSchoolsFromParams("level=college")).toEqual([])
  })
})
