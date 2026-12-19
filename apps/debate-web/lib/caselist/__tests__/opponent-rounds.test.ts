import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("@/lib/database/context", () => ({ getCloudflareContext: () => undefined , getDBFromContext: async () => { throw new Error("getDBFromContext unused in this test"); },
  getCorpusDBFromContext: async () => { throw new Error("getCorpusDBFromContext unused in this test"); },}))

import type {
  CaselistClient,
  CaselistSchool,
  CaselistTeam,
} from "@debate-ai/research-evidence/src/caselist/caselist-api"
import {
  normalizeOpponentText,
  opponentNamesPage,
  opponentSplits,
  sameTournament,
  teamTextMatches,
} from "../opponent-match"
import { matchOpponentSchool, planOpponentSync, resolveOpponentPage, syncOpponentRounds } from "../opponent-sync"
import { readStoredTeamCaselist, resetCaselistTeamTables, syncTeamPages } from "../team-caselist-sync"

const OUR_FILE = "hspf26/Emory/GaYo/Emory-GaYo-Pro-Glenbrooks-Round-3.docx"
const THEIR_FILE = "hspf26/Carrollton/MaGu/Carrollton-MaGu-Con-Glenbrooks-Round-3.docx"

const school = (id: number, name: string, display: string): CaselistSchool => ({
  school_id: id,
  caselist_id: 1,
  name,
  display_name: display,
  state: "TX",
})

const SCHOOLS = [school(1, "Emory", "Emory"), school(2, "Carrollton", "Carrollton")]

const TEAMS: Record<string, CaselistTeam[]> = {
  Emory: [
    { team_id: 1, school_id: 1, name: "GaYo", display_name: "Emory GaYo", debater1_last: "Gannon", debater2_last: "Young" },
  ],
  Carrollton: [
    { team_id: 2, school_id: 2, name: "MaGu", display_name: "Carrollton MaGu", debater1_last: "Mathur", debater2_last: "Gupta" },
  ],
}

function fakeClient(ourOpponent = "Carrollton MG"): CaselistClient & { calls: string[] } {
  const calls: string[] = []
  const log = <T>(name: string, value: T) => {
    calls.push(name)
    return Promise.resolve(value)
  }
  return {
    calls,
    token: () => Promise.resolve("t"),
    caselists: () =>
      log("caselists", [
        { caselist_id: 1, name: "hspf26", display_name: "HS PF 2026-27", year: 2026, event: "pf", level: "hs", team_size: 2, archived: false },
      ]),
    schools: (caselist) => log(`schools:${caselist}`, SCHOOLS),
    teams: (_caselist, name) => log(`teams:${name}`, TEAMS[name] ?? []),
    team: (_caselist, name, team) => log(`team:${name}/${team}`, TEAMS[name].find((entry) => entry.name === team)!),
    rounds: (_caselist, name) =>
      log(
        `rounds:${name}`,
        name === "Emory"
          ? [{ round_id: 1, team_id: 1, side: "A", tournament: "Glenbrooks", round: "3", opponent: ourOpponent, judge: "J", report: "Pro: Space", opensource: OUR_FILE, video: null, created_at: "2026-11-01" }]
          : [{ round_id: 2, team_id: 2, side: "N", tournament: "Glenbrooks 2026", round: "3", opponent: "Emory Gannon Young", judge: "J", report: "Con: Fiat", opensource: THEIR_FILE, video: null, created_at: "2026-11-01" }],
      ),
    cites: () => log("cites", []),
    downloads: () => Promise.reject(new Error("unused")),
    download: () => Promise.reject(new Error("unused")),
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const freshDb = () => drizzle(createClient({ url: ":memory:" })) as any

beforeEach(() => resetCaselistTeamTables())

describe("reading an opponent string", () => {
  it("strips vs/v. noise and parentheticals", () => {
    expect(normalizeOpponentText("vs. Carrollton MG")).toBe("Carrollton MG")
    expect(normalizeOpponentText("v Carrollton MG (Mathur/Gupta)")).toBe("Carrollton MG")
    expect(normalizeOpponentText("versus  Carrollton   MG")).toBe("Carrollton MG")
  })

  it("splits school from team, shortest team part first", () => {
    expect(opponentSplits("Carrollton MG")).toEqual([{ schoolText: "Carrollton", teamText: "MG" }])
    expect(opponentSplits("Strake Jesuit Ma Go").map((split) => split.schoolText)).toEqual([
      "Strake Jesuit Ma",
      "Strake Jesuit",
      "Strake",
    ])
    expect(opponentSplits("Kansas")).toEqual([])
  })

  it("also strips HS/prep filler from the school half", () => {
    const splits = opponentSplits("Carrollton HS MG")
    expect(splits.some((split) => split.schoolText === "Carrollton" && split.teamText === "MG")).toBe(true)
    expect(opponentSplits("vs Carrollton High School MaGu").some((split) => split.teamText === "MaGu")).toBe(true)
  })

  it("matches a team by code, initials or surnames", () => {
    const team = { teamName: "MaGu", teamDisplayName: "Carrollton MaGu", debaters: ["Mathur", "Gupta"] }
    for (const text of ["MaGu", "MG", "GM", "Mathur Gupta", "Gupta & Mathur", "Math Gup", "Carrollton MaGu"]) {
      expect(teamTextMatches(text, team)).toBe(true)
    }
    expect(teamTextMatches("XY", team)).toBe(false)
    expect(teamTextMatches("Mathur Smith", team)).toBe(false)
  })

  it("needs the school and the team to agree", () => {
    const page = { schoolName: "Carrollton", schoolDisplayName: "Carrollton", teamName: "MaGu", teamDisplayName: "MaGu", debaters: ["Mathur", "Gupta"] }
    expect(opponentNamesPage("Carrollton MG", page)).toBe(true)
    expect(opponentNamesPage("vs. Carrollton HS MaGu", page)).toBe(true)
    expect(opponentNamesPage("Carrollton MaGu", page)).toBe(true)
    expect(opponentNamesPage("Emory MG", page)).toBe(false)
    expect(opponentNamesPage("Carrollton XY", page)).toBe(false)
    expect(opponentNamesPage(null, page)).toBe(false)
  })

  it("treats spellings of one tournament as the same", () => {
    expect(sameTournament("Glenbrooks", "Glenbrooks 2026")).toBe(true)
    expect(sameTournament("The Glenbrooks Invitational", "glenbrooks")).toBe(true)
    expect(sameTournament("Glenbrooks", "Berkeley")).toBe(false)
  })

  it("matches an opponent school directly or through the rankings' spelling", () => {
    const schools = [school(1, "StrakeJesuitCollegePrep", "Strake Jesuit College Prep")]
    expect(matchOpponentSchool(schools, "Strake Jesuit")?.name).toBe("StrakeJesuitCollegePrep")
    expect(matchOpponentSchool(schools, "Strake Jesuit", ["Strake Jesuit College Preparatory"])?.name).toBe("StrakeJesuitCollegePrep")
    expect(matchOpponentSchool(schools, "Carrollton", ["Carrollton High School"])).toBeNull()
  })

  it("finds the opponent's page in the caselist", async () => {
    const client = fakeClient()
    const [caselist] = await client.caselists()
    const found = await resolveOpponentPage(client, caselist, "Carrollton MG")
    expect(found?.team.name).toBe("MaGu")
    expect((await resolveOpponentPage(client, caselist, "vs Carrollton HS Mathur & Gupta"))?.team.name).toBe("MaGu")
    expect(await resolveOpponentPage(client, caselist, "Carrollton ZZ")).toBeNull()
    expect(await resolveOpponentPage(client, caselist, "Nowhere HS AB")).toBeNull()
  })
})

describe("pairing a round with the opponent's side", () => {
  async function syncedUs(ourOpponent?: string) {
    const db = freshDb()
    const client = fakeClient(ourOpponent)
    const synced = await syncTeamPages(db, client, { dataset: "hspf", school: "Emory", team: "Gannon & Young" }, "admin@x", { now: 100 })
    return { db, client, ids: synced.pages.map((page) => page.id) }
  }

  it("plans the rounds that have no counterpart yet", async () => {
    const { db, ids } = await syncedUs()
    expect(await planOpponentSync(db, ids)).toEqual([1])
  })

  it("saves the opponent's page, links the round and lists both docs", async () => {
    const { db, client, ids } = await syncedUs()
    const result = await syncOpponentRounds(db, client, [1], "admin@x", { now: 200 })
    expect(result.results).toEqual([{ roundId: 1, opponent: "Carrollton MG", status: "saved", pageId: "hspf26/Carrollton/MaGu" }])
    expect(result.pendingFiles).toEqual([THEIR_FILE])
    expect(await planOpponentSync(db, ids)).toEqual([])

    const payload = await readStoredTeamCaselist(db, { dataset: "hspf", school: "Emory", team: "Gannon & Young" })
    const round = payload?.rounds[0]
    expect(round?.file?.path).toBe(OUR_FILE)
    expect(round?.opponentRound).toMatchObject({
      school: "Carrollton",
      team: "Carrollton MaGu",
      sideLabel: "Con",
      report: "Con: Fiat",
      file: { path: THEIR_FILE },
    })
  })

  it("does not save the opponent twice", async () => {
    const { db, client } = await syncedUs()
    await syncOpponentRounds(db, client, [1], "admin@x")
    const before = client.calls.length
    const again = await syncOpponentRounds(db, client, [1], "admin@x")
    expect(again.results[0].status).toBe("linked")
    expect(client.calls.length).toBe(before)
  })

  it("reports an opponent that is not on the caselist", async () => {
    const { db, client } = await syncedUs("Nowhere HS AB")
    const result = await syncOpponentRounds(db, client, [1], "admin@x")
    expect(result.results).toEqual([{ roundId: 1, opponent: "Nowhere HS AB", status: "no-team" }])
    expect(result.pendingFiles).toEqual([])
  })

  it("reports an opponent whose page has no matching round", async () => {
    const { db, client } = await syncedUs("Carrollton MG")
    const rounds = client.rounds
    client.rounds = (caselist, name, team) =>
      rounds(caselist, name, team).then((list) => (name === "Carrollton" ? list.map((round) => ({ ...round, tournament: "Berkeley" })) : list))
    const result = await syncOpponentRounds(db, client, [1], "admin@x")
    expect(result.results[0].status).toBe("no-round")
  })
})
