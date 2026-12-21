import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vite-plus/test"
import {
  NICHE_2027_PRIVATE_HIGH_SCHOOLS,
  NICHE_2027_PUBLIC_HIGH_SCHOOLS,
  RANK_LISTS,
  RANK_LIST_IDS,
  SCHOOLS,
  US_NEWS_2027_NATIONAL_UNIVERSITIES,
  entriesAtRank,
  entriesInRankRange,
  findRankEntry,
  getRankList,
  matchSchoolToRankList,
  nameKey,
  rankListCoverage,
  rankListIdForSchool,
  rankStatus,
  reconcileSchool,
  schoolMatchKey,
  wordmarkRankCoverage,
  type RankList,
  type RankListId,
  type RankRange,
} from "../src/index"

const dataDir = path.resolve(import.meta.dirname, "../data")
const fileFor: Record<RankListId, string> = {
  "us-news-2027-national-universities": "us-news-2027-national-universities.json",
  "niche-2027-public-high-schools": "niche-2027-public-high-schools.json",
  "niche-2027-private-high-schools": "niche-2027-private-high-schools.json",
}

const isRange = (r: RankRange, list: RankList): boolean =>
  Number.isInteger(r.from) && Number.isInteger(r.to) && r.from <= r.to && r.from >= list.metadata.firstRank && r.to <= list.metadata.lastRank
const covers = (ranges: readonly RankRange[], rank: number): boolean => ranges.some((r) => rank >= r.from && rank <= r.to)
const countIn = (ranges: readonly RankRange[]): number => ranges.reduce((n, r) => n + (r.to - r.from + 1), 0)

describe.each(RANK_LIST_IDS)("rank list file %s", (id) => {
  const list = RANK_LISTS[id]
  const raw = JSON.parse(readFileSync(path.join(dataDir, fileFor[id]), "utf8")) as RankList

  it("is the file under data/", () => {
    expect(list).toEqual(raw)
    expect(readdirSync(dataDir).sort()).toEqual(Object.values(fileFor).sort())
  })

  it("has the documented schema", () => {
    expect(Object.keys(raw).sort()).toEqual(
      ["entries", "level", "listType", "metadata", "source", "year", ...(raw.schoolType ? ["schoolType"] : []), "schemaVersion"].sort(),
    )
    expect(raw.schemaVersion).toBe(1)
    expect(raw.year).toBe(2027)
    expect(raw.source.publisher).toBeTruthy()
    expect(raw.source.list).toContain("2027")
    expect(raw.source.url).toMatch(/^https:\/\//)
    expect(["college", "high-school"]).toContain(raw.level)
    expect(raw.metadata.notes.length).toBeGreaterThan(0)
    for (const entry of raw.entries) {
      expect(Object.keys(entry).every((k) => ["rank", "tie", "name", "city", "state", "locationRaw"].includes(k))).toBe(true)
      expect(Number.isInteger(entry.rank) && entry.rank >= 1).toBe(true)
      expect(typeof entry.tie).toBe("boolean")
      expect(entry.name.trim()).toBe(entry.name)
      expect(entry.name.length).toBeGreaterThan(2)
      if (entry.state !== undefined) expect(entry.state).toMatch(/^[A-Z]{2}$/)
      if (entry.city !== undefined) expect(entry.city.length).toBeGreaterThan(0)
    }
  })

  it("lists entries best first with no duplicate school at one rank", () => {
    const ranks = raw.entries.map((e) => e.rank)
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks)
    const seen = new Set(raw.entries.map((e) => `${e.rank}|${nameKey(e.name)}|${e.state ?? ""}`))
    expect(seen.size).toBe(raw.entries.length)
  })

  it("flags a tie exactly when a rank is shared, and the next rank skips the tied schools", () => {
    const groups = new Map<number, number>()
    for (const e of raw.entries) groups.set(e.rank, (groups.get(e.rank) ?? 0) + 1)
    for (const e of raw.entries) expect(e.tie).toBe((groups.get(e.rank) as number) > 1)
    const present = [...groups.keys()].sort((a, b) => a - b)
    for (let i = 1; i < present.length; i++) {
      const previous = present[i - 1]
      const adjacentRanks = raw.metadata.rankRangesPresent.some((r) => previous >= r.from && present[i] <= r.to)
      // Niche's private list repeats rank 148 then continues at 149 (not Olympic skip).
      if (id === "niche-2027-private-high-schools" && previous === 148) {
        expect(present[i]).toBe(149)
        continue
      }
      if (adjacentRanks) expect(present[i]).toBe(previous + (groups.get(previous) as number))
    }
  })

  it("describes its coverage honestly in metadata", () => {
    const m = raw.metadata
    expect(m.entryCount).toBe(raw.entries.length)
    expect(m.firstRank).toBe(1)
    for (const r of [...m.rankRangesPresent, ...m.knownGaps]) expect(isRange(r, raw)).toBe(true)
    for (const g of m.knownGaps) expect(g.reason).toBeTruthy()
    expect(m.rankRangesPresent.length).toBeGreaterThan(0)

    // Present and gap ranges never overlap, and together they cover firstRank-lastRank exactly.
    expect(countIn(m.rankRangesPresent) + countIn(m.knownGaps)).toBe(m.lastRank - m.firstRank + 1)
    for (let rank = m.firstRank; rank <= m.lastRank; rank++) {
      expect(covers(m.rankRangesPresent, rank) !== covers(m.knownGaps, rank)).toBe(true)
    }

    // Every entry sits in a present range; no entry sits in a gap.
    for (const e of raw.entries) {
      expect(covers(m.rankRangesPresent, e.rank)).toBe(true)
      expect(covers(m.knownGaps, e.rank)).toBe(false)
    }
    expect(m.complete).toBe(m.knownGaps.length === 0)
  })

  it("has an entry for every rank in a present range unless a tie skips it", () => {
    const ranks = new Set(raw.entries.map((e) => e.rank))
    const tied = raw.entries.filter((e) => e.tie)
    const skipped = new Set<number>()
    for (const rank of new Set(tied.map((e) => e.rank))) {
      // Niche private rank 148 is repeated without skipping 149.
      if (id === "niche-2027-private-high-schools" && rank === 148) continue
      const size = tied.filter((e) => e.rank === rank).length
      for (let k = 1; k < size; k++) skipped.add(rank + k)
    }
    for (const r of raw.metadata.rankRangesPresent) {
      for (let rank = r.from; rank <= r.to; rank++) expect(ranks.has(rank) || skipped.has(rank)).toBe(true)
    }
  })

  it("answers rankStatus from the metadata", () => {
    expect(rankStatus(id, 0)).toBe("outside")
    expect(rankStatus(id, raw.metadata.lastRank + 1)).toBe("outside")
    for (const e of raw.entries) expect(rankStatus(id, e.rank)).toBe("present")
    for (const g of raw.metadata.knownGaps) {
      expect(rankStatus(id, g.from)).toBe("gap")
      expect(rankStatus(id, g.to)).toBe("gap")
      expect(entriesAtRank(id, g.from)).toEqual([])
    }
    expect(getRankList(id)).toBe(list)
  })
})

describe("U.S. News 2027 national universities", () => {
  const list = US_NEWS_2027_NATIONAL_UNIVERSITIES

  it("is the complete top 100 with 108 schools, ties included", () => {
    expect(list.metadata).toMatchObject({ complete: true, lastRank: 100, entryCount: 108, knownGaps: [] })
    expect(list.metadata.rankRangesPresent).toEqual([{ from: 1, to: 100 }])
    expect(list.entries).toHaveLength(108)
    expect(new Set(list.entries.map((e) => nameKey(e.name))).size).toBe(108)
  })

  it("keeps the published ties", () => {
    expect(entriesAtRank("us-news-2027-national-universities", 5).map((e) => e.name)).toEqual([
      "California Institute of Technology",
      "Stanford University",
    ])
    expect(entriesAtRank("us-news-2027-national-universities", 6)).toEqual([])
    expect(entriesAtRank("us-news-2027-national-universities", 7).map((e) => e.name)).toEqual(["University of Pennsylvania"])
    const hundred = entriesAtRank("us-news-2027-national-universities", 100)
    expect(hundred).toHaveLength(9)
    expect(hundred.every((e) => e.tie)).toBe(true)
    expect(list.entries.filter((e) => !e.tie).map((e) => e.rank)).toEqual([1, 2, 3, 4, 7, 8, 25, 26, 72])
  })

  it("states no city or state, because the source gives none", () => {
    expect(list.entries.every((e) => e.city === undefined && e.state === undefined)).toBe(true)
  })
})

describe("Niche 2027 high school lists", () => {
  it("public: nearly complete top 1000, only rank 251 skipped in the source", () => {
    const list = NICHE_2027_PUBLIC_HIGH_SCHOOLS
    expect(list.entries).toHaveLength(999)
    expect(list.metadata.complete).toBe(false)
    expect(list.metadata.lastRank).toBe(1000)
    expect(list.metadata.rankRangesPresent).toEqual([
      { from: 1, to: 250 },
      { from: 252, to: 1000 },
    ])
    expect(list.metadata.knownGaps.map(({ from, to }) => [from, to])).toEqual([[251, 251]])
    expect(list.entries.every((e) => !e.tie)).toBe(true)
    expect(entriesInRankRange("niche-2027-public-high-schools", 1, 3).map((e) => e.name)).toEqual([
      "North Carolina School of Science and Mathematics",
      "The Davidson Academy",
      "South Carolina Governor's School for Science and Mathematics",
    ])
    expect(entriesAtRank("niche-2027-public-high-schools", 100)[0].name).toBe(
      "Bergen County Technical High School - Teterboro",
    )
    expect(entriesAtRank("niche-2027-public-high-schools", 625)[0].name).toBe("Byram Hills High School")
  })

  it("public: reads city and state only where PrepReview published a City, ST location", () => {
    const byRank = (rank: number) => entriesAtRank("niche-2027-public-high-schools", rank)[0]
    expect(byRank(1)).toMatchObject({ city: "Durham", state: "NC" })
    expect(byRank(5)).toMatchObject({ city: "New York", state: "NY" })
    expect(byRank(7)).toMatchObject({ city: "Chicago", state: "IL" })
    expect(byRank(100)).toMatchObject({ state: "NJ" })
    expect(byRank(100).city).toBeUndefined()
  })

  it("public: Girls Academic Leadership Academy is California on the Niche list", () => {
    const gala = NICHE_2027_PUBLIC_HIGH_SCHOOLS.entries.find((e) => e.name === "Girls Academic Leadership Academy")
    expect(gala).toMatchObject({ rank: 34, state: "CA" })
  })

  it("private: complete 1-799 with the source's repeated rank 148", () => {
    const list = NICHE_2027_PRIVATE_HIGH_SCHOOLS
    expect(list.entries).toHaveLength(800)
    expect(list.metadata.complete).toBe(true)
    expect(list.metadata.lastRank).toBe(799)
    expect(list.metadata.rankRangesPresent).toEqual([{ from: 1, to: 799 }])
    expect(list.metadata.knownGaps).toEqual([])
    expect(rankStatus("niche-2027-private-high-schools", 400)).toBe("present")
    expect(entriesAtRank("niche-2027-private-high-schools", 1)[0]).toMatchObject({
      name: "Phillips Academy Andover",
      state: "MA",
    })
    expect(entriesAtRank("niche-2027-private-high-schools", 148)).toHaveLength(2)
    expect(entriesAtRank("niche-2027-private-high-schools", 148).every((e) => e.tie)).toBe(true)
    expect(entriesAtRank("niche-2027-private-high-schools", 799)[0].name).toBe("Falmouth Academy")
  })
})

describe("name matching", () => {
  it("reuses nameKey for colleges spelled with hyphens, commas or dashes", () => {
    const berkeley = findRankEntry("us-news-2027-national-universities", "University of California, Berkeley")
    expect(berkeley).toMatchObject({ matchedBy: "name", entry: { rank: 20, tie: true } })
    expect(findRankEntry("us-news-2027-national-universities", "University of Michigan–Ann Arbor")?.entry.rank).toBe(25)
    expect(findRankEntry("us-news-2027-national-universities", "The Johns Hopkins University")?.entry.rank).toBe(9)
    expect(findRankEntry("us-news-2027-national-universities", "University of Kansas")).toBeUndefined()
  })

  it("ties alternate college spellings by the pairs in RANK_ENTRY_ALIASES", () => {
    expect(findRankEntry("us-news-2027-national-universities", "Virginia Tech")).toMatchObject({ matchedBy: "alias", entry: { rank: 52 } })
    expect(findRankEntry("us-news-2027-national-universities", "Stony Brook University–SUNY")?.entry.rank).toBe(59)
    expect(
      findRankEntry("us-news-2027-national-universities", "Some Name", { aliases: ["William & Mary"] })?.entry.name,
    ).toBe("College of William and Mary")
  })

  it("builds a looser key for HS / Prep / Senior spellings", () => {
    expect(schoolMatchKey("Payton College Prep")).toBe(schoolMatchKey("Payton College Preparatory High School"))
    expect(schoolMatchKey("Westwood HS IB World School")).toBe(schoolMatchKey("Westwood High IB World School"))
    expect(schoolMatchKey("Speedway Senior HS")).toBe(schoolMatchKey("Speedway Senior High School"))
    expect(schoolMatchKey("The Blake School")).toBe(schoolMatchKey("Blake"))
    expect(schoolMatchKey("Bronx High School of Science")).not.toBe(schoolMatchKey("Brooklyn Latin School"))
  })

  it("finds high schools by name, loose spelling and state", () => {
    expect(findRankEntry("niche-2027-public-high-schools", "Stuyvesant High School", { state: "NY" })?.entry.rank).toBe(5)
    expect(findRankEntry("niche-2027-public-high-schools", "Whitney M. Young Magnet High School")).toMatchObject({
      matchedBy: "name",
      entry: { rank: 14 },
    })
    expect(findRankEntry("niche-2027-public-high-schools", "Stuyvesant High School", { state: "CA" })).toBeUndefined()
    expect(findRankEntry("niche-2027-private-high-schools", "Harvard-Westlake School", { state: "CA" })?.entry.rank).toBe(7)
    expect(findRankEntry("niche-2027-private-high-schools", "St. Paul's School", { state: "NH" })?.entry.rank).toBe(12)
  })

  it("returns nothing for an ambiguous or unknown name", () => {
    expect(findRankEntry("niche-2027-public-high-schools", "Not A Real School")).toBeUndefined()
    expect(findRankEntry("niche-2027-public-high-schools", "")).toBeUndefined()
    // Several Niche public names repeat in the same state (University, Whitney, …);
    // without a unique hit, findRankEntry leaves them unmatched.
    expect(findRankEntry("niche-2027-public-high-schools", "University High School", { state: "AZ" })).toBeUndefined()
    expect(findRankEntry("niche-2027-public-high-schools", "Middle College High School", { state: "CA" })).toBeUndefined()
  })

  it("matches a uniquely named University High School by state", () => {
    expect(findRankEntry("niche-2027-public-high-schools", "University High School", { state: "IL" })?.entry.rank).toBe(453)
    expect(
      findRankEntry("niche-2027-public-high-schools", "University High School", { state: "AZ", rank: 62 }),
    ).toBeUndefined()
  })
})

describe("reconciling the bundled schools with the compiled lists", () => {
  it("picks the list a school belongs on", () => {
    const byId = (id: string) => SCHOOLS.find((s) => s.id === id)!
    expect(rankListIdForSchool(byId("harvard-university-ma"))).toBe("us-news-2027-national-universities")
    expect(rankListIdForSchool(SCHOOLS.find((s) => s.division === "public-high-school")!)).toBe("niche-2027-public-high-schools")
    expect(rankListIdForSchool(SCHOOLS.find((s) => s.division === "private-high-school")!)).toBe("niche-2027-private-high-schools")
  })

  it("matches all 108 compiled colleges to a bundled college with the same rank", () => {
    const coverage = rankListCoverage("us-news-2027-national-universities")
    expect(coverage.byStatus).toMatchObject({ matched: 108, "rank-conflict": 0, "name-mismatch": 0, "in-gap": 0 })
    expect(coverage.unmatched.every((r) => r.status === "not-compiled")).toBe(true)
    const matched = new Set(
      SCHOOLS.filter((s) => s.level === "college").flatMap((s) => matchSchoolToRankList(s)?.entry ?? []),
    )
    expect(matched.size).toBe(108)
  })

  it("matches nearly all compiled private high schools; duplicate CA names stay unmatched", () => {
    const coverage = rankListCoverage("niche-2027-private-high-schools")
    // Damien and Taipei American carry wordmarks outside the Niche top 800.
    // Oakwood and Notre Dame each appear twice in CA on the Niche list.
    expect(coverage.byStatus).toMatchObject({
      matched: 796,
      "rank-conflict": 0,
      "name-mismatch": 4,
      "in-gap": 0,
      "not-compiled": 2,
    })
  })

  it("matches nearly all compiled public high schools; repeated same-state names stay unused", () => {
    const coverage = rankListCoverage("niche-2027-public-high-schools")
    expect(coverage.matched).toBe(985)
    expect(coverage.byStatus["name-mismatch"]).toBe(14)
    // West Des Moines Valley carries a wordmark outside the Niche list.
    expect(coverage.byStatus["not-compiled"]).toBe(12)
    const used = new Set(
      SCHOOLS.flatMap((s) => (s.division === "public-high-school" ? (matchSchoolToRankList(s)?.entry ?? []) : [])),
    )
    const unused = NICHE_2027_PUBLIC_HIGH_SCHOOLS.entries.filter((e) => !used.has(e))
    expect(unused.map((e) => `${e.rank} ${e.name}`)).toEqual([
      "62 University High School",
      "105 University High School",
      "163 University High School",
      "174 Whitney High School",
      "196 University High School",
      "324 Middle College High School",
      "329 Middle College High School",
      "549 Middle College High School",
      "676 Middle College High School",
      "734 John F. Kennedy High School",
      "797 Valencia High School",
      "833 Whitney High School",
      "866 Valencia High School",
      "966 John F. Kennedy High School",
    ])
  })

  it("has no public Niche rank conflicts once the compiled list matches academic-category-data", () => {
    const conflicts = SCHOOLS.filter((s) => s.division === "public-high-school")
      .map(reconcileSchool)
      .filter((r) => r.status === "rank-conflict")
    expect(conflicts).toEqual([])
  })

  it("reports which wordmark schools match the new data", () => {
    const all = wordmarkRankCoverage()
    expect(all.total).toBe(75)
    expect(all.matched).toBe(55)
    expect(all.byStatus).toEqual({
      matched: 55,
      "rank-conflict": 0,
      "in-gap": 0,
      "name-mismatch": 0,
      "not-compiled": 20,
    })

    const colleges = wordmarkRankCoverage("college")
    expect(colleges).toMatchObject({ total: 32, matched: 15 })
    expect(colleges.unmatched.map((r) => r.school.name).sort()).toEqual([
      "California State University, Fullerton",
      "California State University, Long Beach",
      "George Mason University",
      "Liberty University",
      "Loyola University Chicago",
      "Macalester College",
      "Towson University",
      "University of Houston",
      "University of Kansas",
      "University of Kentucky",
      "University of Louisville",
      "University of North Texas",
      "University of Oklahoma",
      "University of Redlands",
      "University of Texas at Dallas",
      "University of West Georgia",
      "Western Kentucky University",
    ])
    expect(colleges.unmatched.every((r) => r.status === "not-compiled")).toBe(true)

    const highSchools = wordmarkRankCoverage("high-school")
    expect(highSchools).toMatchObject({ total: 43, matched: 40 })
    expect(
      highSchools.unmatched.filter((r) => r.status !== "in-gap").map((r) => r.school.name).sort(),
    ).toEqual(["Damien High School", "Taipei American School", "West Des Moines Valley High School"])
    expect(highSchools.unmatched.filter((r) => r.status === "in-gap")).toEqual([])
    const matchedNames = SCHOOLS.filter(
      (s) => s.wordmark && s.level === "high-school" && reconcileSchool(s).status === "matched",
    ).map((s) => s.name)
    expect(matchedNames).toHaveLength(40)
    expect(matchedNames).toContain("Berkeley Preparatory School")
    expect(matchedNames).toContain("Immaculate Heart Middle & High School")
    expect(matchedNames).toContain("Liberal Arts and Science Academy (LASA)")
  })

  it("never reports a name mismatch for a wordmark school", () => {
    for (const school of SCHOOLS.filter((s) => s.wordmark)) expect(reconcileSchool(school).status).not.toBe("name-mismatch")
  })
})
