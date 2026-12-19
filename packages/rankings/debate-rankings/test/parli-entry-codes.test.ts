import { describe, expect, it } from "vite-plus/test"
import { matchEntryCodes, parliTeamId, splitEntryCode } from "../src/leaderboard/network/parliEntryCodes"
import type { NpdlRankingRow } from "../src/sync/sync-npdl-rankings"

const row = (rank: number, school: string, debater1: string, debater2: string): NpdlRankingRow => ({
  rank,
  school,
  region: null,
  debater1,
  debater2,
  points: 60 - rank,
})

const ROWS = [
  row(1, "Carlmont", "Chien", "Suto"),
  row(2, "Nueva", "Asudani", "Wee"),
  row(3, "Independent", "Ordukhanyan", "Ratchman"),
  row(4, "Menlo-Atherton", "T. Greenleaf", "Kassayan"),
  row(5, "Albany", "Bollin-Small", "Brizzi"),
  row(6, "Nueva", "Wong", "Aguilar"),
  row(7, "Piedmont", "Nobody", "Played"),
]

describe("entry codes", () => {
  it("splits school and initials, or school and spelled-out last names", () => {
    expect(splitEntryCode("Nueva AW")).toEqual({ school: "Nueva", initials: "AW" })
    expect(splitEntryCode("Palo Alto Greenberg & Cai")).toEqual({ school: "Palo Alto", initials: "GC", lastNames: ["Greenberg", "Cai"] })
    expect(splitEntryCode("Berkeley/Menlo SD")).toEqual({ school: "Berkeley/Menlo", initials: "SD" })
    expect(splitEntryCode("Just a name")).toBeNull()
  })

  it("matches by school and last-name initials, either order, hyphens and first initials handled", () => {
    const m = matchEntryCodes(ROWS, ["Carlmont SC", "Carlmont CS", "Menlo GK", "Menlo-Atherton KG", "Albany BB", "Albany SB", "Nueva AW", "Nueva XX"])
    expect(m.get("Carlmont SC")).toBe(ROWS[0])
    expect(m.get("Carlmont CS")).toBe(ROWS[0])
    expect(m.get("Menlo GK")).toBe(ROWS[3])
    expect(m.get("Menlo-Atherton KG")).toBe(ROWS[3])
    expect(m.get("Albany BB")).toBe(ROWS[4])
    expect(m.get("Albany SB")).toBe(ROWS[4])
    expect(m.get("Nueva AW")).toBe(ROWS[1])
    expect(m.has("Nueva XX")).toBe(false)
  })

  it("matches a code that spells out both last names whatever school it lists", () => {
    const m = matchEntryCodes(ROWS, ["Madison Ordukhanyan & Ratchman"])
    expect(m.get("Madison Ordukhanyan & Ratchman")).toBe(ROWS[2])
  })

  it("leaves a code unmatched when two ranked teams could own it and the order does not settle it", () => {
    const clash = [row(1, "Nueva", "Alpha", "Wee"), row(2, "Nueva", "Wee", "Alpha")]
    const m = matchEntryCodes(clash, ["Nueva AW", "Nueva WA"])
    expect(m.get("Nueva AW")).toBe(clash[0])
    expect(m.get("Nueva WA")).toBe(clash[1])
    const ambiguous = [row(1, "Nueva", "Alpha", "Wee"), row(2, "Nueva", "Alpha", "Wu")]
    expect(matchEntryCodes(ambiguous, ["Nueva AW"]).size).toBe(0)
  })
})

describe("team ids", () => {
  it("ids teams by rank, school and debaters", () => {
    expect(parliTeamId(ROWS[3])).toBe("parli-team-4-menlo-atherton-t-greenleaf-kassayan")
  })
})
