import { describe, expect, it } from "vite-plus/test"
import {
  entryInitials,
  entryLastNames,
  findTeamRanking,
  normalizeSchool,
  parseTeamLabel,
  schoolLevel,
  schoolMatchScore,
  schoolSearchNames,
  teamSearchNames,
} from "../src/team-lookup"
import type { RankingEntry } from "../src/types"

function team(rank: number, school: string, name: string, teamCode?: string): RankingEntry {
  return {
    rank,
    school,
    name,
    teamCode,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 0,
    rating: 100 - rank,
    hash: `${school}-${name}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

describe("normalizeSchool", () => {
  it("drops filler, accents, ampersands and the city after a dash, and expands shorthand", () => {
    expect(normalizeSchool("Bellarmine College Prep")).toBe("bellarmine")
    expect(normalizeSchool("Russellville HS - Russellville, AR")).toBe("russellville")
    expect(normalizeSchool("Université Évry")).toBe("universite evry")
    expect(normalizeSchool("Cal State Long Beach")).toBe("csu long beach")
    expect(normalizeSchool("Berkeley")).toBe("uc berkeley")
    expect(normalizeSchool("Barnes & Noble Academy")).toBe("barnes and noble")
  })

  it("keeps a name made only of filler and is empty for nothing", () => {
    expect(normalizeSchool("High School")).toBe("high school")
    expect(normalizeSchool("")).toBe("")
    expect(normalizeSchool(undefined as unknown as string)).toBe("")
  })
})

describe("schoolLevel", () => {
  it("reads high school and college markers, with high school winning", () => {
    expect(schoolLevel("Harvard University")).toBe("college")
    expect(schoolLevel("Boston College")).toBe("college")
    expect(schoolLevel("University High School")).toBe("high-school")
    expect(schoolLevel("Strake Jesuit College Prep")).toBe("high-school")
    expect(schoolLevel("Harker")).toBeNull()
    expect(schoolLevel("Naval Academy")).toBeNull()
  })

  it("ignores parenthesized notes and tolerates a missing name", () => {
    expect(schoolLevel("Emory (University)")).toBeNull()
    expect(schoolLevel(undefined as unknown as string)).toBeNull()
  })
})

describe("schoolMatchScore", () => {
  it("scores identical, compact, acronym and contained names", () => {
    expect(schoolMatchScore("Harker", "The Harker School")).toBe(3)
    expect(schoolMatchScore("Mission San Jose", "MissionSanJose")).toBe(3)
    expect(schoolMatchScore("MBA", "Montgomery Bell Academy")).toBe(2)
    expect(schoolMatchScore("Montgomery Bell Academy", "MBA")).toBe(2)
    expect(schoolMatchScore("Fremd", "William Fremd")).toBe(1)
    expect(schoolMatchScore("William Fremd", "Fremd")).toBe(1)
  })

  it("rejects empty names, a college against a high school, weak single words and non-contained names", () => {
    expect(schoolMatchScore("", "Harker")).toBe(0)
    expect(schoolMatchScore("Harker", "")).toBe(0)
    expect(schoolMatchScore("Bellarmine University", "Bellarmine College Prep")).toBe(0)
    expect(schoolMatchScore("St", "St Marks")).toBe(0)
    expect(schoolMatchScore("Lexington", "Lincoln Park")).toBe(0)
  })

  it("does not let a shorter name stand for a hyphenated or listed compound", () => {
    expect(schoolMatchScore("Harvard", "Harvard-Westlake")).toBe(0)
    expect(schoolMatchScore("Harvard-Westlake", "Harvard")).toBe(0)
    expect(schoolMatchScore("Harvard", "Harvard Westlake")).toBe(0)
    expect(schoolMatchScore("Harvard-Westlake", "Harvard-Westlake School")).toBe(3)
    expect(schoolMatchScore("Park", "Lee-Park Academy Park")).toBe(0)
  })
})

describe("parseTeamLabel", () => {
  it("splits school and trailing capital code and collapses whitespace", () => {
    expect(parseTeamLabel("  William   Fremd  IB ")).toEqual({ school: "William Fremd", code: "IB" })
    expect(parseTeamLabel("Harker LL")).toEqual({ school: "Harker", code: "LL" })
  })

  it("is null for labels without a code, too long a code, or nothing", () => {
    expect(parseTeamLabel("SMU")).toBeNull()
    expect(parseTeamLabel("Boston College")).toBeNull()
    expect(parseTeamLabel("Harker ABCDE")).toBeNull()
    expect(parseTeamLabel(null)).toBeNull()
    expect(parseTeamLabel(undefined)).toBeNull()
    expect(parseTeamLabel("")).toBeNull()
  })
})

describe("entryInitials and entryLastNames", () => {
  it("takes last-name initials for teams in any separator and first-last initials for singles", () => {
    expect(entryInitials("Falk & Sabnani")).toBe("FS")
    expect(entryInitials("Amy Yang / Ben Smith")).toBe("YS")
    expect(entryInitials("Yang, Smith")).toBe("YS")
    expect(entryInitials("Yang and Smith")).toBe("YS")
    expect(entryInitials("Siddhartha Daswani")).toBe("SD")
    expect(entryInitials("Daswani")).toBe("D")
    expect(entryInitials("")).toBe("")
    expect(entryInitials("!!! & ???")).toBe("")
  })

  it("lists lowercase url-safe last names, keeping hyphenated and accented surnames", () => {
    expect(entryLastNames("Amy Yang & Ben Smith")).toEqual(["yang", "smith"])
    expect(entryLastNames("Lee-Park (Jr.) / Núñez")).toEqual(["lee-park", "nunez"])
    expect(entryLastNames("Siddhartha Daswani")).toEqual(["daswani"])
    expect(entryLastNames("")).toEqual([])
    expect(entryLastNames(undefined as unknown as string)).toEqual([])
  })
})

describe("findTeamRanking", () => {
  const entries = [
    team(5, "Harker", "Lee & Lin"),
    team(9, "Harker", "Lin & Lee"),
    team(7, "Strake Jesuit College Prep", "Foo & Sub", "FS"),
    team(3, "Anderson High", "Anderson McElligott & Zed", "MZ"),
    team(2, "Harker School Independent", "Lee & Liu"),
  ]

  it("is null for labels that do not parse and when nothing matches", () => {
    expect(findTeamRanking(entries, "Harker")).toBeNull()
    expect(findTeamRanking(entries, null)).toBeNull()
    expect(findTeamRanking(entries, "Gunn LL")).toBeNull()
    expect(findTeamRanking(entries, "Harker XY")).toBeNull()
    expect(findTeamRanking([], "Harker LL")).toBeNull()
  })

  it("prefers an exact initials order, and the better rank among equals", () => {
    expect(findTeamRanking(entries, "Harker LL")?.rank).toBe(2)
    expect(findTeamRanking(entries.slice(0, 2), "Harker LL")?.rank).toBe(5)
    expect(findTeamRanking(entries.slice(0, 2), "Harker LL")?.name).toBe("Lee & Lin")
    expect(findTeamRanking([entries[1]!, entries[0]!], "Harker LL")?.rank).toBe(5)
  })

  it("matches initials in either order and short school names", () => {
    expect(findTeamRanking(entries, "SJ SF")?.rank).toBe(7)
    expect(findTeamRanking(entries, "Strake Jesuit FS")?.rank).toBe(7)
  })

  it("trusts the source's own team code, including a two-word surname", () => {
    expect(findTeamRanking(entries, "Anderson MZ")?.rank).toBe(3)
    expect(findTeamRanking([team(1, "Anderson High", "Anderson McElligott & Zed", "bad code!")], "Anderson AZ")).toBeNull()
  })

  it("does not cross a college and a high school", () => {
    expect(findTeamRanking([team(1, "Harker University", "Lee & Lin")], "Harker High School LL")).toBeNull()
  })
})

describe("schoolSearchNames", () => {
  it("lists the full name, trimmed fillers and circuit shorthand, longest first", () => {
    expect(schoolSearchNames("Gunn HS Independent")).toEqual(["gunn hs independent", "gunn"])
    expect(schoolSearchNames("Carrollton School of the Sacred Heart")).toEqual([
      "carrollton school of the sacred heart",
      "carrollton sacred heart",
      "carrollton",
    ])
    expect(schoolSearchNames("Glenbrook North")).toEqual(["glenbrook north", "gbn"])
    expect(schoolSearchNames("Strake Jesuit College Prep")).toEqual(["strake jesuit college prep", "strake jesuit", "sj"])
  })

  it("keeps a filler-only name whole, and is empty for nothing", () => {
    expect(schoolSearchNames("College Prep")).toEqual(["college prep"])
    expect(schoolSearchNames("")).toEqual([])
    expect(schoolSearchNames(undefined as unknown as string)).toEqual([])
    expect(schoolSearchNames("(Notes only)")).toEqual([])
  })

  it("skips leading filler and drops one-letter phrases", () => {
    expect(schoolSearchNames("The Academy of Lexington")).toEqual(["lexington"])
    expect(schoolSearchNames("X")).toEqual([])
  })
})

describe("teamSearchNames", () => {
  it("pairs each school phrase with the initials in both orders, capped", () => {
    const names = teamSearchNames({ school: "Strake Jesuit College Prep", name: "Foo & Sub" })
    expect(names).toEqual(expect.arrayContaining(["strake jesuit fs", "strake jesuit sf", "sj fs", "sj sf"]))
    expect(names.length).toBeLessThanOrEqual(12)
  })

  it("adds a single debater's full name first", () => {
    expect(teamSearchNames({ school: "Harker", name: "Siddhartha Daswani" })[0]).toBe("siddhartha daswani")
    expect(teamSearchNames({ school: "Harker", name: "Daswani" })).not.toContain("daswani")
  })

  it("falls back to the school phrases when the name has no initials", () => {
    expect(teamSearchNames({ school: "Harker", name: "" })).toEqual(schoolSearchNames("Harker"))
  })
})
