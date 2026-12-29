import { describe, expect, it } from "vite-plus/test"
import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildHsAllTimeTeams,
  collegeLookupFromNdt,
  hsAllTimeSchoolKey,
  hsAllTimeTeams,
  participationLookupFromResults,
  type HsAllTimeTeam,
} from "../src/leaderboard/profile/hsAllTimeTeams"
import { collegeNote, HsAllTimeTeamsRankings } from "../src/leaderboard/profile/ProfileHsAllTimeTeams"
import { teamHref } from "../src/leaderboard/profile/rankingProfileHelpers"
import { findBarkleySchoolResults } from "../src/sync/barkley-champions"
import type { TocEvent, TocResult } from "../src/sync/toc-champions"
import type { CollegeParticipant } from "../src/sync/college-participants"
import { buildNdtAllSeasons, type NdtPointsRow } from "../src/leaderboard/profile/ndtAllSeasons"

describe("greatest high school teams of all time", () => {
  it("scores TOC and NDCA finishes per team, with top speakers joining their pair", () => {
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      toc: [
        { year: 2021, event: "Policy", place: "Champion", school: "Bellarmine College Preparatory (CA)", competitors: "Adarsh Hiremath & Surya Midha" },
        { year: 2021, event: "Policy", place: "Top speaker", school: "Bellarmine College Preparatory (CA)", competitors: "Surya Midha" },
        { year: 2020, event: "Public Forum", place: "Top speaker", school: "Somewhere", competitors: "Solo Speaker" },
      ],
      ndca: [{ year: 2021, place: "Champion", school: "Bellarmine College Preparatory", competitors: "Surya Midha & Adarsh Hiremath" }],
    })
    expect(lists.Policy).toHaveLength(1)
    // GOAT high school points (TOC title 10, top speaker 4, NDCA title 10) at 3×.
    expect(lists.Policy[0]).toMatchObject({ rank: 1, total: 72, titles: 2, lastNames: "Hiremath & Midha", school: "Bellarmine College Preparatory" })
    // A pair event's speaker with no recorded pair isn't credited.
    expect(lists["Public Forum"]).toHaveLength(0)
  })

  it("merges a team whose debater a source names without a first name", () => {
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      toc: [
        { year: 2007, event: "Policy", place: "Runner-up", school: "The Westminster Schools (GA)", competitors: "Stephen Weil & Sanjena Anshu Sathian" },
        { year: 2007, event: "Policy", place: "Top speaker", school: "The Westminster Schools (GA)", competitors: "Stephen Weil" },
      ],
      ndca: [
        { year: 2007, place: "Champion", school: "Westminster Schools", competitors: "Anshu Sathian & Stephen Weil" },
        { year: 2007, place: "Top speaker", school: "Westminster Schools", competitors: "Anshu Sathian" },
      ],
    })
    expect(lists.Policy).toHaveLength(1)
    expect(lists.Policy[0]).toMatchObject({ debaters: "Stephen Weil & Sanjena Anshu Sathian", school: "The Westminster Schools", titles: 1 })
    expect(lists.Policy[0].finishes.map((f) => `${f.tournament} ${f.place}`).sort()).toEqual([
      "NDCA Champion",
      "NDCA Top speaker",
      "TOC Runner-up",
      "TOC Top speaker",
    ])
  })

  it("keeps different debaters apart: other first names, other schools", () => {
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      ndca: [],
      toc: [
        { year: 2010, event: "Policy", place: "Champion", school: "Harvard-Westlake (CA)", competitors: "Ann Lee & Bo Park" },
        { year: 2011, event: "Policy", place: "Champion", school: "Harvard-Westlake (CA)", competitors: "Cy Lee & Bo Park" },
        { year: 2012, event: "Policy", place: "Champion", school: "Harvard (MA)", competitors: "Ann Lee & Bo Park" },
      ],
    })
    expect(lists.Policy).toHaveLength(3)
  })

  it("ranks the 2007 Westminster team once in the bundled history", () => {
    const westminster = hsAllTimeTeams().Policy.filter((t) => t.schoolKey === "westminster" && /Weil/.test(t.debaters) && /Sathian/.test(t.debaters))
    expect(westminster).toHaveLength(1)
    expect(westminster[0].debaters).toBe("Stephen Weil & Sanjena Anshu Sathian")
  })

  it("ranks every event from the bundled history", () => {
    const lists = hsAllTimeTeams()
    for (const list of Object.values(lists)) {
      expect(list.length).toBeGreaterThan(10)
      expect(list[0].rank).toBe(1)
      for (let i = 1; i < list.length; i++) expect(list[i].total).toBeLessThanOrEqual(list[i - 1].total)
    }
    expect(lists["Lincoln-Douglas"].slice(0, 3).map((t) => t.debaters)).toContain("Zion Dixon")
  })

  it("matches a school page and highlights its teams", () => {
    const lists = hsAllTimeTeams()
    const key = hsAllTimeSchoolKey("Harker", lists)
    expect(key).toBe("harker")
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings lists={lists} schoolKey={key} collegeLoaded={false} initialEvent="Lincoln-Douglas" />,
    )
    expect(html).toContain("Greatest of all time")
    expect(html).toContain('aria-label="About Greatest of all time · high school"')
    expect(html).toContain("Greatest Lincoln-Douglas teams of all time")
    expect(html).toContain("data-own-team")
    expect(html).toContain("Sheth")
  })

  it("links every listed team name to its team page, without partnership footnotes", () => {
    const lists = hsAllTimeTeams()
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings lists={lists} schoolKey={null} collegeLoaded={false} event="Policy" />,
    )
    const shown = lists.Policy.slice(0, 100)
    expect(shown).toHaveLength(100)
    const rows = html.split("<li ").slice(1)
    expect(rows).toHaveLength(100)
    shown.forEach((team, i) => {
      const href = teamHref({ school: team.school, name: team.debaters })
      expect(rows[i]).toContain(`href="${href}"`)
      expect(rows[i]).toMatch(new RegExp(`<a [^>]*href="${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>${team.debaters.replace(/&/g, "&amp;").replace(/'/g, "&#x27;")}</a>`))
      expect(team.notes).toEqual([])
    })
    expect(html).not.toMatch(/\d{4} \w+ .+ — with /)
    expect(html).not.toContain("with Josh McLaurin")
  })

  it("links the pinned best-of-school row too", () => {
    const lists = hsAllTimeTeams()
    const best = lists.Policy.find((team) => team.rank > 3 && lists.Policy.find((t) => t.schoolKey === team.schoolKey) === team)!
    expect(best).toBeDefined()
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings lists={lists} schoolKey={best.schoolKey} collegeLoaded={false} event="Policy" limit={3} />,
    )
    expect(html).toContain("This school&#x27;s best in Policy")
    const pinned = html.split("This school&#x27;s best in Policy")[1]
    expect(pinned).toContain(`href="${teamHref({ school: best.school, name: best.debaters })}"`)
  })

  it("shows a school's wordmark logo when it has one", () => {
    const team = (school: string, schoolKey: string): HsAllTimeTeam => ({
      rank: 1,
      event: "Policy",
      school,
      schoolKey,
      sourceSchool: school,
      debaters: "Ada & Grace",
      lastNames: "Ada & Grace",
      firstYear: 2020,
      lastYear: 2020,
      total: 30,
      nationals: 30,
      collegeCredit: 0,
      titles: 1,
      finishes: [],
      college: [],
      notes: [],
    })
    const lists = { Policy: [team("Harker", "harker"), team("Nowhere High", "nowhere")], "Lincoln-Douglas": [], "Public Forum": [] }
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings lists={lists} schoolKey={null} collegeLoaded={false} />,
    )
    const logos = html.match(/<img\b/g) ?? []
    expect(logos.length).toBe(1)
  })

  it("renders nothing without teams", () => {
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings
        lists={{ Policy: [], "Lincoln-Douglas": [], "Public Forum": [] }}
        schoolKey={null}
        collegeLoaded={false}
      />,
    )
    expect(html).toBe("")
  })

  it("counts Barkley Forum titles", () => {
    const lists = buildHsAllTimeTeams({ toc: [], ndca: [], harvard: [], glenbrooks: [], nsda: [] })
    const krishnan = lists["Lincoln-Douglas"].find((t) => t.debaters === "Shruthi Krishnan")
    expect(krishnan?.finishes.map((f) => f.tournament)).toEqual(["Barkley"])
    expect(lists.Policy.find((t) => t.lastNames === "Howard & Li")?.total).toBe(30)
    const stMarks = hsAllTimeTeams().Policy.find((t) => t.lastNames === "Gulakov & Miles")
    expect(stMarks?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(
      expect.arrayContaining(["2009 Barkley Finalist", "2009 NDCA Semifinalist"]),
    )
  })

  it("counts Glenbrooks Policy, LD and PF finals, merging name variants with the TOC", () => {
    const lists = buildHsAllTimeTeams({ ndca: [], barkley: [], cal: [], harvard: [], nsda: [] })
    // "Anshu Sathian" at the Glenbrooks is "Sanjena Anshu Sathian" at the TOC: one team.
    const westminster = lists.Policy.filter((t) => t.lastNames === "Jegadeesh & Sathian" || t.lastNames === "Sathian & Jegadeesh")
    expect(westminster).toHaveLength(1)
    expect(westminster[0].finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(
      expect.arrayContaining(["2008 Glenbrooks Champion", "2009 TOC Champion"]),
    )
    const nebel = lists["Lincoln-Douglas"].find((t) => t.debaters === "Jake Nebel")
    expect(nebel?.finishes.filter((f) => f.tournament === "Glenbrooks").map((f) => f.year)).toEqual([2007, 2008])
    expect(lists["Public Forum"].some((t) => t.lastNames === "Oestericher & Silver")).toBe(true)
    // Team codes and surname-only rows credit no one.
    expect(lists.Policy.some((t) => t.lastNames === "Andrew & Balakrishnan")).toBe(false)
  })

  it("counts Cal Invitational (UC Berkeley) LD and PF finals", () => {
    const lists = buildHsAllTimeTeams({ toc: [], ndca: [], barkley: [], harvard: [], glenbrooks: [], nsda: [] })
    const wang = lists["Lincoln-Douglas"].find((t) => t.debaters === "Chris Wang")
    expect(wang?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(["2017 Cal Champion"])
    const cisse = lists["Lincoln-Douglas"].find((t) => t.debaters === "Sekou Cisse")
    expect(cisse?.finishes.map((f) => f.place).sort()).toEqual(["Finalist", "Top speaker"])
    expect(lists["Public Forum"].some((t) => t.lastNames === "Zhu & Chen")).toBe(true)
    expect(lists.Policy).toHaveLength(0)
  })

  it("counts NSDA National Tournament Policy, LD and PF titles, keeping early teams of 3 or 4", () => {
    const lists = buildHsAllTimeTeams({ toc: [], ndca: [], barkley: [], cal: [], harvard: [], glenbrooks: [] })
    const reymann = lists.Policy.find((t) => t.lastNames === "Reymann & Reymann")
    expect(reymann?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(["1992 NSDA Champion"])
    const miami = lists.Policy.find((t) => t.schoolKey === "miami" && t.debaters.includes("Yancey"))
    expect(miami?.debaters.split(" & ")).toHaveLength(4)
    expect(miami?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(["1931 NSDA Champion"])
    expect(lists["Lincoln-Douglas"].some((t) => t.debaters === "Benjamin Sprung-Keyser")).toBe(true)
    expect(lists["Public Forum"].some((t) => t.lastNames === "Sharma & Chona")).toBe(true)
    const mba = lists.Policy.filter((t) => t.schoolKey.includes("montgomery") || /Montgomery Bell/.test(t.school))
    expect(mba.some((t) => t.finishes.some((f) => f.year === 2005 && f.place === "Co-champion"))).toBe(true)
  })

  it("counts Harvard National LD and PF finals", () => {
    const lists = buildHsAllTimeTeams({ toc: [], ndca: [], barkley: [], cal: [], glenbrooks: [], nsda: [] })
    const dixon = lists["Lincoln-Douglas"].find((t) => t.debaters === "Zion Dixon")
    expect(dixon?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(
      expect.arrayContaining(["2022 Harvard Champion", "2022 Harvard Top speaker", "2021 Harvard Top speaker"]),
    )
    const cisse = lists["Lincoln-Douglas"].find((t) => t.debaters === "Sekou Cisse")
    expect(cisse?.finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`)).toEqual(
      expect.arrayContaining(["2018 Harvard Co-champion", "2018 Harvard Top speaker"]),
    )
    expect(lists["Public Forum"].some((t) => t.lastNames === "Appan & Bai")).toBe(true)
    expect(lists.Policy).toHaveLength(0)
  })

  it("adds each debater's own college NDT finish points in full, high school part left out", () => {
    const row = (team: string, total: number, highSchool: number) =>
      ({ key: team, school: "Northwestern University (IL)", team, total, parts: { highSchool } }) as unknown as NdtPointsRow
    const college = collegeLookupFromNdt({
      debaters: [row("Matt Fisher", 120, 20), row("Stephanie Spies", 50, 10), row("Nobody Here", 40, 40)],
    })
    const lists = buildHsAllTimeTeams({
      toc: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      ndca: [{ year: 2006, place: "Quarterfinalist", school: "Glenbrook North High School (IL)", competitors: "Matt Fisher & Stephanie Spies" }],
      college,
    })
    // An NDCA quarterfinal is 2.5 × 3; college is each debater's own NDT (100 + 40) in full.
    expect(lists.Policy[0]).toMatchObject({ nationals: 7.5, collegeCredit: 140, total: 147.5 })
    expect(lists.Policy[0].college.map((c) => c.debater)).toEqual(["Matt Fisher", "Stephanie Spies"])
    expect(lists.Policy[0].college[0]).toMatchObject({ collegePoints: 100, participationPoints: 0, participation: "ndt", credit: 100 })
    expect(college("Nobody Here")).toBeNull()
  })

  it("counts results before 2000 at the college list's era multiplier", () => {
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      ndca: [],
      toc: [{ year: 1997, event: "Policy", place: "Champion", school: "Caddo Magnet (LA)", competitors: "Andy Ryan & Kamal Ghali" }],
    })
    // Champion 10 × 3 × 0.6 era.
    expect(lists.Policy[0].total).toBe(18)
  })

  it("keeps a TOC title and speaker ahead of a modest personal NDT career under the balanced weights", () => {
    const row = (team: string, total: number) =>
      ({ key: team, school: "University of Michigan", team, total, parts: { highSchool: 0 } }) as unknown as NdtPointsRow
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      ndca: [],
      toc: [
        { year: 2021, event: "Policy", place: "Champion", school: "Alpha (CA)", competitors: "Ann One & Bea Two" },
        { year: 2021, event: "Policy", place: "Top speaker", school: "Alpha (CA)", competitors: "Ann One" },
        { year: 2019, event: "Policy", place: "Runner-up", school: "Beta (FL)", competitors: "Cal Three & Dee Four" },
      ],
      college: collegeLookupFromNdt({ debaters: [row("Cal Three", 14)] }),
    })
    // TOC title+speaker 42 vs runner-up 18 + Cal's own 14 NDT — Alpha stays ahead; Dee gets nothing from Cal.
    expect(lists.Policy.map((t) => t.lastNames)).toEqual(["One & Two", "Three & Four"])
    expect(lists.Policy[0]).toMatchObject({ nationals: 42, collegeCredit: 0, total: 42 })
    expect(lists.Policy[1]).toMatchObject({ nationals: 18, collegeCredit: 14, total: 32 })
    expect(lists.Policy[1].college.map((c) => c.debater)).toEqual(["Cal Three"])
  })

  it("lets a large personal NDT career outweigh a high school runner-up", () => {
    const row = (team: string, total: number) =>
      ({ key: team, school: "University of Michigan", team, total, parts: { highSchool: 0 } }) as unknown as NdtPointsRow
    const lists = buildHsAllTimeTeams({
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      ndca: [],
      toc: [
        { year: 2021, event: "Policy", place: "Champion", school: "Alpha (CA)", competitors: "Ann One & Bea Two" },
        { year: 2019, event: "Policy", place: "Runner-up", school: "Beta (FL)", competitors: "Cal Three & Dee Four" },
      ],
      college: collegeLookupFromNdt({ debaters: [row("Cal Three", 40)] }),
    })
    // Runner-up 18 + Cal's own 40 NDT = 58 over champion 30; partner Dee is not credited.
    expect(lists.Policy.map((t) => t.lastNames)).toEqual(["Three & Four", "One & Two"])
    expect(lists.Policy[0]).toMatchObject({ nationals: 18, collegeCredit: 40, total: 58 })
    expect(lists.Policy[0].college).toHaveLength(1)
  })

  it("merges Deshpande/Desphande and reversed Batra/Miles spellings", () => {
    const lists = hsAllTimeTeams()
    const deshpande = lists.Policy.filter((t) => /Deshpande|Desphande/i.test(t.debaters) && /Weil/.test(t.debaters))
    expect(deshpande).toHaveLength(1)
    expect(deshpande[0].debaters).toMatch(/Deshpande/)
    expect(deshpande[0].finishes.some((f) => f.year === 2004)).toBe(true)
    expect(deshpande[0].finishes.some((f) => f.year === 2005)).toBe(true)
    const batraMiles = lists.Policy.filter((t) => /Batra/i.test(t.debaters) && /Miles/i.test(t.debaters))
    expect(batraMiles).toHaveLength(1)
    expect(batraMiles[0].finishes.map((f) => `${f.year} ${f.tournament} ${f.place}`).sort()).toEqual([
      "2010 Glenbrooks Champion",
      "2010 TOC Runner-up",
    ])
  })

  it("puts Alex Miles (St. Mark's) Policy pairs in the top 10 from Miles's own NDT points only", () => {
    const row = (team: string, total: number, highSchool: number) =>
      ({ key: team, school: "Northwestern University (IL)", team, total, parts: { highSchool } }) as unknown as NdtPointsRow
    const lists = buildHsAllTimeTeams({
      college: collegeLookupFromNdt({
        debaters: [row("Alex Miles", 105, 7)],
      }),
    })
    const miles = lists.Policy.filter((t) => /Miles/i.test(t.debaters) && /st mark/i.test(t.schoolKey))
    expect(miles.length).toBe(2)
    for (const team of miles) {
      expect(team.rank).toBeLessThanOrEqual(10)
      // 98 NDT for Miles alone — partners do not inherit his points.
      expect(team.collegeCredit).toBe(98)
      expect(team.college).toHaveLength(1)
      expect(team.college[0]).toMatchObject({
        debater: "Alex Miles",
        participation: "ndt",
        collegePoints: 98,
        credit: 98,
      })
    }
  })

  it("credits ~90+ NDT points from bundled history onto St. Mark's Miles only, not Batra", () => {
    const history = JSON.parse(
      readFileSync(new URL("../data/ndt-school-history.json", import.meta.url), "utf8"),
    ) as Parameters<typeof buildNdtAllSeasons>[0]
    const college = collegeLookupFromNdt(buildNdtAllSeasons(history))
    const milesNdt = college("Alex Miles")
    expect(milesNdt).not.toBeNull()
    expect(milesNdt!.points).toBeGreaterThanOrEqual(90)
    expect(milesNdt!.school).toMatch(/Northwestern/i)

    const lists = buildHsAllTimeTeams({ college })
    const batraMiles = lists.Policy.find(
      (t) => /st mark/i.test(t.schoolKey) && /Miles/i.test(t.debaters) && /Batra/i.test(t.debaters),
    )
    expect(batraMiles).toBeDefined()
    const milesCredit = batraMiles!.college.find((c) => c.debater === "Alex Miles")
    expect(milesCredit).toMatchObject({
      school: milesNdt!.school,
      collegePoints: milesNdt!.points,
      participationPoints: 0,
      participation: "ndt",
      credit: milesNdt!.points,
    })
    expect(batraMiles!.collegeCredit).toBe(
      batraMiles!.college.reduce((sum, c) => sum + c.credit, 0),
    )
    expect(milesCredit!.credit).toBe(milesNdt!.points)
    expect(batraMiles!.college.some((c) => /Batra/i.test(c.debater) && c.collegePoints === milesNdt!.points)).toBe(false)
  })

  it("folds a debater's 3rd+ partnership into the top two without partner footnotes", () => {
    const lists = hsAllTimeTeams()
    const weil = lists.Policy.filter((t) => t.schoolKey === "westminster" && /Weil/.test(t.debaters))
    expect(weil.length).toBe(2)
    expect(weil.some((t) => /McLaurin/.test(t.debaters))).toBe(false)
    expect(weil.every((t) => t.notes.length === 0)).toBe(true)
  })

  it("finds a school's Barkley Forum results by its circuit name", () => {
    const woodward = findBarkleySchoolResults("Woodward Academy (GA)")
    expect(woodward.filter((r) => r.place === "Champion").map((r) => r.year)).toEqual([2002, 2003])
    expect(findBarkleySchoolResults("Durham Academy").map((r) => r.place)).toEqual(["Finalist"])
    expect(findBarkleySchoolResults("Nowhere High")).toEqual([])
  })
})

describe("college NDT points on high school teams", () => {
  const person = (name: string, firstYear: number, lastYear: number, extra: Partial<CollegeParticipant> = {}): CollegeParticipant => ({
    code: name.replace(/\W/g, "").toUpperCase(),
    name,
    school: "Emory",
    firstYear,
    lastYear,
    ...extra,
  })
  const hs = (competitors: string, year = 2015) => ({
    toc: [{ year, event: "Policy", place: "Champion", school: "Alpha (CA)", competitors }] satisfies TocResult[],
    ndca: [],
    barkley: [],
    cal: [],
    harvard: [],
    glenbrooks: [],
    nsda: [],
  })
  const years = { firstYear: 2015, lastYear: 2015 }
  const row = (team: string, total: number) =>
    ({ key: team, school: "Northwestern University (IL)", team, total, parts: { highSchool: 0 } }) as unknown as NdtPointsRow

  it("gives about 1 pt for College Debate Results participation with no NDT finish points", () => {
    const lists = buildHsAllTimeTeams({
      ...hs("Ann One & Bea Two"),
      participation: participationLookupFromResults([person("Ann One", 2016, 2018)]),
    })
    expect(lists.Policy[0]).toMatchObject({ nationals: 30, collegeCredit: 1, total: 31 })
    expect(lists.Policy[0].college).toEqual([
      {
        debater: "Ann One",
        school: "Emory",
        collegePoints: 0,
        participationPoints: 1,
        participation: "results",
        credit: 1,
      },
    ])
    // Bea did not debate in college — 0, not a copy of Ann's 1 pt.
    expect(lists.Policy[0].college.some((c) => c.debater === "Bea Two")).toBe(false)
  })

  it("credits Alex Gulakov 1 pt at University of Texas at Austin (same-year CDR season end)", () => {
    const gulakov: CollegeParticipant = {
      code: "AGULAKOV",
      name: "Alex Gulakov",
      school: "Texas",
      firstYear: 2009,
      lastYear: 2010,
    }
    const lists = buildHsAllTimeTeams({
      participation: participationLookupFromResults([gulakov]),
    })
    const team = lists.Policy.find((t) => t.lastNames === "Gulakov & Miles")
    expect(team).toBeDefined()
    expect(team!.lastYear).toBe(2009)
    expect(team!.college).toEqual([
      {
        debater: "Alex Gulakov",
        school: "University of Texas at Austin",
        collegePoints: 0,
        participationPoints: 1,
        participation: "results",
        credit: 1,
      },
    ])
    expect(team!.collegeCredit).toBe(1)
  })

  it("credits both partners' own NDT points when each has a record, without copying", () => {
    const lists = buildHsAllTimeTeams({
      ...hs("Ann One & Bea Two"),
      college: collegeLookupFromNdt({ debaters: [row("Ann One", 20), row("Bea Two", 10)] }),
    })
    expect(lists.Policy[0]).toMatchObject({ collegeCredit: 30, total: 60 })
    expect(lists.Policy[0].college.map((c) => c.debater).sort()).toEqual(["Ann One", "Bea Two"])
    expect(lists.Policy[0].college.every((c) => c.participation === "ndt" && c.participationPoints === 0)).toBe(true)
  })

  it("credits only the partner who earned NDT points on a Policy pair", () => {
    const lists = buildHsAllTimeTeams({
      ...hs("Matt Fisher & Stephanie Spies"),
      college: collegeLookupFromNdt({ debaters: [row("Matt Fisher", 114)] }),
    })
    expect(lists.Policy[0].college).toEqual([
      {
        debater: "Matt Fisher",
        school: "Northwestern University (IL)",
        collegePoints: 114,
        participationPoints: 0,
        participation: "ndt",
        credit: 114,
      },
    ])
    expect(lists.Policy[0].collegeCredit).toBe(114)
  })

  it("credits only the partner who earned NDT points on a Public Forum pair", () => {
    const lists = buildHsAllTimeTeams({
      toc: [{ year: 2015, event: "Public Forum", place: "Champion", school: "Alpha (CA)", competitors: "Ann One & Bea Two" }],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      college: collegeLookupFromNdt({ debaters: [row("Ann One", 12)] }),
    })
    expect(lists["Public Forum"][0].collegeCredit).toBe(12)
    expect(lists["Public Forum"][0].college.map((c) => c.participation)).toEqual(["ndt"])
    expect(lists["Public Forum"][0].college.map((c) => c.debater)).toEqual(["Ann One"])
  })

  it("credits Lincoln-Douglas NDT points to that debater alone", () => {
    const lists = buildHsAllTimeTeams({
      toc: [{ year: 2015, event: "Lincoln-Douglas", place: "Champion", school: "Alpha (CA)", competitors: "Ann One" }],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      college: collegeLookupFromNdt({ debaters: [row("Ann One", 20)] }),
    })
    expect(lists["Lincoln-Douglas"][0].college).toEqual([
      {
        debater: "Ann One",
        school: "Northwestern University (IL)",
        collegePoints: 20,
        participationPoints: 0,
        participation: "ndt",
        credit: 20,
      },
    ])
    expect(lists["Lincoln-Douglas"][0].collegeCredit).toBe(20)
  })

  it("leaves a team without NDT college points untouched, and ties list the older team first", () => {
    const lists = buildHsAllTimeTeams({ ...hs("Ann One & Bea Two"), college: collegeLookupFromNdt({ debaters: [] }) })
    expect(lists.Policy[0]).toMatchObject({ collegeCredit: 0, total: 30, college: [] })

    const tied = buildHsAllTimeTeams({
      toc: [
        { year: 2015, event: "Policy", place: "Champion", school: "Alpha (CA)", competitors: "Ann One & Bea Two" },
        { year: 2018, event: "Policy", place: "Champion", school: "Beta (FL)", competitors: "Cal Three & Dee Four" },
      ],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
    })
    expect(tied.Policy.map((t) => [t.lastNames, t.total, t.rank])).toEqual([
      ["One & Two", 30, 1],
      ["Three & Four", 30, 1],
    ])
  })

  it("lists the older season first on equal points in every event, whatever the source order", () => {
    const finish = (event: TocEvent, year: number, school: string, competitors: string): TocResult => ({
      year,
      event,
      place: "Champion",
      school,
      competitors,
    })
    const lists = buildHsAllTimeTeams({
      toc: [
        finish("Policy", 2023, "Newer (CA)", "Ann One & Bea Two"),
        finish("Policy", 2016, "Older (FL)", "Cal Three & Dee Four"),
        finish("Public Forum", 2023, "Newer (CA)", "Eve Five & Fay Six"),
        finish("Public Forum", 2016, "Older (FL)", "Gus Seven & Hal Eight"),
        finish("Lincoln-Douglas", 2023, "Newer (CA)", "Ida Nine"),
        finish("Lincoln-Douglas", 2016, "Older (FL)", "Jon Ten"),
      ],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
    })
    for (const event of ["Policy", "Public Forum", "Lincoln-Douglas"] as const) {
      const [first, second] = lists[event]
      expect(first.total).toBe(second.total)
      expect([first.firstYear, second.firstYear]).toEqual([2016, 2023])
      expect([first.rank, second.rank]).toEqual([1, 1])
    }
  })

  it("lets personal college NDT points reorder close teams past a title gap when large enough", () => {
    const lists = buildHsAllTimeTeams({
      toc: [
        { year: 2018, event: "Policy", place: "Runner-up", school: "Alpha (CA)", competitors: "Ann One & Bea Two" },
        { year: 2018, event: "Policy", place: "Champion", school: "Beta (FL)", competitors: "Cal Three & Dee Four" },
      ],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      college: collegeLookupFromNdt({ debaters: [row("Ann One", 1)] }),
    })
    // Runner-up 18 + Ann's own 1 NDT stays behind the champion's 30.
    expect(lists.Policy.map((t) => t.lastNames)).toEqual(["Three & Four", "One & Two"])

    const promoted = buildHsAllTimeTeams({
      toc: [
        { year: 2018, event: "Policy", place: "Runner-up", school: "Alpha (CA)", competitors: "Ann One & Bea Two" },
        { year: 2018, event: "Policy", place: "Champion", school: "Beta (FL)", competitors: "Cal Three & Dee Four" },
      ],
      ndca: [],
      barkley: [],
      cal: [],
      harvard: [],
      glenbrooks: [],
    nsda: [],
      college: collegeLookupFromNdt({ debaters: [row("Ann One", 13)] }),
    })
    // Runner-up 18 + Ann's own 13 = 31 over champion 30.
    expect(promoted.Policy.map((t) => t.lastNames)).toEqual(["One & Two", "Three & Four"])
  })

  describe("participationLookupFromResults", () => {
    it("requires the college record to end in or after the last high school nationals and soon after", () => {
      const find = (p: CollegeParticipant) => participationLookupFromResults([p])("Ann One", years)
      expect(find(person("Ann One", 2016, 2016))?.code).toBe("ANNONE")
      expect(find(person("Ann One", 2018, 2018))?.code).toBe("ANNONE")
      // Same calendar year is allowed: College Debate Results years are season ends.
      expect(find(person("Ann One", 2015, 2017))?.code).toBe("ANNONE")
      expect(find(person("Ann One", 2010, 2012))).toBeNull()
      expect(find(person("Ann One", 2019, 2020))).toBeNull()
    })

    it("rejects a record spanning decades, a coach or judge with the same name", () => {
      const find = (last: number) => participationLookupFromResults([person("Ann One", 2016, last)])("Ann One", years)
      expect(find(2022)).not.toBeNull()
      expect(find(2027)).toBeNull()
    })

    it("matches spellings that drop a given name but not different first names or a bare surname", () => {
      const lookup = participationLookupFromResults([person("Anshu Sathian", 2016, 2019)])
      expect(lookup("Sanjena Anshu Sathian", years)?.code).toBe("ANSHUSATHIAN")
      expect(lookup("Anshu Sathian", years)?.code).toBe("ANSHUSATHIAN")
      expect(lookup("Priya Sathian", years)).toBeNull()
      expect(lookup("Sathian", years)).toBeNull()
    })

    it("credits nobody when two same-named college debaters fit", () => {
      const lookup = participationLookupFromResults([
        person("Ann One", 2016, 2018, { code: "ANNONE1" }),
        person("Ann One", 2017, 2019, { code: "ANNONE2" }),
      ])
      expect(lookup("Ann One", years)).toBeNull()
      const oneFits = participationLookupFromResults([
        person("Ann One", 2005, 2008, { code: "ANNONE1" }),
        person("Ann One", 2017, 2019, { code: "ANNONE2" }),
      ])
      expect(oneFits("Ann One", years)?.code).toBe("ANNONE2")
    })
  })

  it("renders college lines as NDT pts or 1 pt, and copy says credit is personal only", () => {
    const team = (college: HsAllTimeTeam["college"]): HsAllTimeTeam => ({
      rank: 1,
      event: "Policy",
      school: "Alpha",
      schoolKey: "alpha",
      sourceSchool: "Alpha (CA)",
      debaters: "Ann One & Bea Two",
      lastNames: "One & Two",
      firstYear: 2015,
      lastYear: 2015,
      total: 55,
      nationals: 15,
      collegeCredit: 40,
      titles: 1,
      finishes: [],
      college,
      notes: [],
    })
    const college = [
      { debater: "Ann One", school: "Northwestern University (IL)", collegePoints: 20, participationPoints: 0, participation: "ndt" as const, credit: 20 },
      { debater: "Bea Two", school: "Emory", collegePoints: 0, participationPoints: 1, participation: "results" as const, credit: 1 },
    ]
    const html = renderToStaticMarkup(
      <HsAllTimeTeamsRankings lists={{ Policy: [team(college)], "Lincoln-Douglas": [], "Public Forum": [] }} schoolKey={null} collegeLoaded />,
    )
    expect(html).toContain("(20 NDT pts)")
    expect(html).toContain("(1 pt)")
    expect(html).toContain('aria-label="About Greatest of all time · high school"')
    expect(html).not.toContain("both partners get those points")
    expect(html).not.toContain("never a partner")
    expect(collegeNote(college[0])).toBe("20 NDT pts")
    expect(collegeNote(college[1])).toBe("1 pt")
  })
})
