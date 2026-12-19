/**
 * @fileoverview Team-page tournament records: major-tournament filters, record
 * formatting, College Debate Results matching, Tabroom ballot counting, and
 * source errors that must not throw.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  formatTeamRecord,
  isCollegeMajorTournament,
  isHsMajorTournament,
  lookupCollegeTeamRecords,
  lookupTabroomTeamRecords,
  lookupTeamRecords,
} from "../src/team-records"
import { COLLEGE_RESULTS_API } from "../src/sync/college-participants"
import { TABROOM_API } from "../src/sync/parli-tabroom-rounds"

afterEach(() => {
  vi.unstubAllGlobals()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

describe("major tournament filters", () => {
  it("keeps HS majors and drops district and speech-only copies", () => {
    expect(isHsMajorTournament("Glenbrooks Speech and Debate Tournament")).toBe(true)
    expect(isHsMajorTournament("Heart of Texas Invitational")).toBe(true)
    expect(isHsMajorTournament("Heart Of Texas District Tournament")).toBe(false)
    expect(isHsMajorTournament("54th Annual Tournament of Champions")).toBe(true)
    expect(isHsMajorTournament("GKC Tournament of Champions")).toBe(false)
    expect(isHsMajorTournament("Harvard National Speech and Debate Tournament")).toBe(true)
    expect(isHsMajorTournament("Harvard Westlake")).toBe(true)
    expect(isHsMajorTournament("Barkley Forum for High Schools")).toBe(true)
    expect(isHsMajorTournament("Niles Township Invitational hosted by Glenbrook North")).toBe(false)
  })

  it("keeps college majors and drops NDT district qualifiers", () => {
    expect(isCollegeMajorTournament("FR Shirley and ADA Champs at Wake Forest")).toBe(true)
    expect(isCollegeMajorTournament("80th National Debate Tournament")).toBe(true)
    expect(isCollegeMajorTournament("Owen L Coon Memorial Debates at Northwestern")).toBe(true)
    expect(isCollegeMajorTournament("D8 NDT Qualifier 2026", "qualifier")).toBe(false)
    expect(isCollegeMajorTournament("University of Houston College Debate Tournament")).toBe(false)
  })
})

describe("formatTeamRecord", () => {
  it("adds the elim split only when the team broke", () => {
    expect(formatTeamRecord(5, 1)).toBe("5-1")
    expect(formatTeamRecord(12, 1, 4, 1)).toBe("12-1 · elims 4-1")
  })
})

describe("lookupCollegeTeamRecords", () => {
  it("matches the team by school and code and lists majors newest first", async () => {
    const fetcher = vi.fn(async (url: string) => {
      const href = String(url)
      if (href.startsWith(`${COLLEGE_RESULTS_API}/teams?`)) {
        const year = new URL(href).searchParams.get("year")
        if (year === "2026") {
          return jsonResponse([
            {
              team_name: "Michigan BS",
              tournament_name: "Harvard College Tournament",
              tournament_year: 2026,
              prelim_record: "7-1",
              elim_wins: 3,
              elim_losses: 0,
            },
            {
              team_name: "Michigan BS",
              tournament_name: "University of Houston College Debate Tournament",
              tournament_year: 2026,
              prelim_record: "4-2",
              elim_wins: 0,
              elim_losses: 0,
            },
            {
              team_name: "Michigan State LM",
              tournament_name: "Harvard College Tournament",
              tournament_year: 2026,
              prelim_record: "6-2",
              elim_wins: 0,
              elim_losses: 0,
            },
          ])
        }
        if (year === "2025") {
          return jsonResponse([
            {
              team_name: "Michigan BS",
              tournament_name: "Kentucky College Tournament",
              tournament_year: 2025,
              prelim_record: "6-0",
              elim_wins: 4,
              elim_losses: 0,
            },
          ])
        }
        return jsonResponse([])
      }
      if (href.includes("/tournaments?season=2026-2027")) {
        return jsonResponse({
          results: [
            { id: 2011, name: "Harvard College Tournament", display_name: null, tournament_type: "bracket", season: "2026-2027", start_date: "2026-10-31" },
            { id: 2005, name: "Kentucky College Tournament", display_name: null, tournament_type: "bracket", season: "2026-2027", start_date: "2026-09-26" },
          ],
          total_pages: 1,
        })
      }
      if (href.includes("/tournaments?season=2025-2026")) {
        return jsonResponse({
          results: [{ id: 1800, name: "Kentucky College Tournament", display_name: null, tournament_type: "bracket", season: "2025-2026", start_date: "2025-09-27" }],
          total_pages: 1,
        })
      }
      return jsonResponse({ results: [], total_pages: 1 })
    })

    const result = await lookupCollegeTeamRecords(
      { school: "Michigan", team: "Barrett & Song", dataset: "cpd", teamCode: "BS", seasonYear: 2027 },
      fetcher,
    )
    expect(result.status).toMatchObject({ status: "matched", matchedAs: "Michigan BS" })
    expect(result.tournaments.map((row) => `${row.name} ${row.record}`)).toEqual([
      "Harvard College Tournament 10-1 · elims 3-0",
      "Kentucky College Tournament 10-0 · elims 4-0",
    ])
    expect(result.tournaments[0].date).toBe("2026-10-31")
    expect(result.tournaments[1].date).toBe("2025-09-27")
  })

  it("reports unmatched when College Debate Results has no such team", async () => {
    const fetcher = vi.fn(async () => jsonResponse([]))
    const result = await lookupCollegeTeamRecords(
      { school: "Harker", team: "Kim & Lee", dataset: "hspf", seasonYear: 2027 },
      fetcher,
    )
    expect(result.status.status).toBe("unmatched")
    expect(result.tournaments).toEqual([])
  })

  it("records a source error instead of throwing", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ error: "nope" }, 502))
    const result = await lookupCollegeTeamRecords(
      { school: "Michigan", team: "Barrett & Song", dataset: "cpd", teamCode: "BS", seasonYear: 2027 },
      fetcher,
    )
    expect(result.status.status).toBe("error")
    expect(result.status.error).toMatch(/HTTP 502/)
  })
})

describe("lookupTabroomTeamRecords", () => {
  it("counts ballots for the matched entry at a major", async () => {
    const fetcher = vi.fn(async (url: string) => {
      const href = String(url)
      if (href.includes("/rest/tourns?")) {
        const after = new URL(href).searchParams.get("startAfter") ?? ""
        if (after.startsWith("2026-08-01")) {
          return jsonResponse([
            { id: 39301, name: "Glenbrooks Speech and Debate Tournament", start: "2026-11-21T12:00:00.000Z" },
            { id: 1, name: "Local Novice Swing", start: "2026-10-01T12:00:00.000Z" },
          ])
        }
        return jsonResponse([])
      }
      if (href.endsWith("/rest/tourns/39301/invite")) {
        return jsonResponse({ Events: [{ id: 9, abbr: "VPF", name: "Varsity Public Forum", type: "debate" }] })
      }
      if (href.endsWith("/rest/tourns/39301/rounds")) {
        return jsonResponse([{ id: 1, name: 1, label: "Round 1", type: "prelim", Event: { abbr: "VPF" } }])
      }
      if (href.includes("/pages/invite/39301/VPF/1/results")) {
        return jsonResponse({
          Sections: {
            a: {
              Entries: {
                aff: {
                  code: "Harker KL",
                  schoolName: "Harker",
                  side: 1,
                  Speakers: { 1: { first: "Ann", last: "Kim" }, 2: { first: "Bo", last: "Lee" } },
                  Ballots: { j1: { winloss: "W" } },
                },
                neg: {
                  code: "Other AB",
                  schoolName: "Other",
                  side: 2,
                  Speakers: { 3: { first: "A", last: "Bee" } },
                  Ballots: { j1: { winloss: "L" } },
                },
              },
            },
          },
        })
      }
      return jsonResponse([])
    })

    const result = await lookupTabroomTeamRecords(
      { school: "Harker", team: "Kim & Lee", dataset: "hspf", teamCode: "KL", seasonYear: 2027 },
      fetcher,
    )
    expect(result.status.status).toBe("matched")
    expect(result.tournaments).toEqual([
      expect.objectContaining({ name: "Glenbrooks Speech and Debate Tournament", record: "1-0", source: "tabroom" }),
    ])
  })

  it("reports a Tabroom login error without throwing", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (String(url).includes("/rest/tourns?")) {
        return jsonResponse([{ id: 39301, name: "Glenbrooks Speech and Debate Tournament", start: "2026-11-21T12:00:00.000Z" }])
      }
      return jsonResponse({ title: "Invalid or Missing Credentials" }, 401)
    })
    const result = await lookupTabroomTeamRecords(
      { school: "Harker", team: "Kim & Lee", dataset: "hspf", seasonYear: 2027 },
      fetcher,
    )
    expect(result.status.status).toBe("error")
    expect(result.status.error).toMatch(/signed-in session/)
  })
})

describe("lookupTeamRecords", () => {
  it("skips the Tabroom walk on a college page College Debate Results already matched", async () => {
    const college = vi.fn(async (url: string) => {
      if (String(url).includes("/teams?")) {
        return jsonResponse([
          {
            team_name: "Michigan BS",
            tournament_name: "Harvard College Tournament",
            tournament_year: 2026,
            prelim_record: "7-1",
            elim_wins: 0,
            elim_losses: 0,
          },
        ])
      }
      return jsonResponse({ results: [], total_pages: 1 })
    })
    const tabroom = vi.fn(async () => jsonResponse([]))
    const result = await lookupTeamRecords(
      { school: "Michigan", team: "Barrett & Song", dataset: "cpd", teamCode: "BS", seasonYear: 2027 },
      { college, tabroom },
    )
    expect(result.tournaments).toHaveLength(1)
    expect(result.sources.find((s) => s.source === "tabroom")?.status).toBe("skipped")
    expect(tabroom).not.toHaveBeenCalled()
  })
})
