/**
 * @fileoverview The "Who debated whom" history sync against fixtures: event
 * picking, the polite cached client and its login-wall detection, a
 * tournament read from public pages (elims inferred) and from the signed-in
 * API (ballots), the upstream CSVs, team matching, and the season file.
 */

import { describe, expect, it, vi } from "vite-plus/test"
import { matchEntryCodes, parliTeamId } from "../../src/leaderboard/network/parliEntryCodes"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import {
  buildSeasonFile,
  championshipRef,
  extinctionMatcher,
  extinctionSeasonFile,
  isLoginWall,
  locationState,
  npdlMatcher,
  pairingsFromResults,
  pickFormatEvents,
  readTournament,
  seasonTournaments,
  TabroomClient,
  TabroomSessionError,
  upstreamTournamentName,
  upstreamTournamentRead,
  type CachedResponse,
  type InviteEvent,
  type ResponseCache,
  type TournamentRead,
} from "../../src/sync/head-to-head-history"
import type { RankingEntry } from "../../src/types"

const LOGIN = "https://www.tabroom.com/user/login/login.mhtml?err=You+must+log+in+to+access+this+area"

const EVENTS: InviteEvent[] = [
  { id: 11, name: "Varsity Public Forum", abbr: "VPF", type: "debate" },
  { id: 12, name: "Novice Public Forum", abbr: "NPF", type: "debate" },
  { id: 13, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
  { id: 14, name: "Policy (In-Person)", abbr: "CX-INP", type: "debate" },
  { id: 15, name: "JV Policy", abbr: "JVCX", type: "debate" },
  { id: 16, name: "Congress", abbr: "CON", type: "congress" },
  { id: 17, name: "Silver PF", abbr: "SPF", type: "debate" },
]

const POSTINGS = `<select id="eventSelector"><option value="11">Varsity Public Forum</option><option value="12">Novice Public Forum</option></select>
<div id="11">
  <a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001">VPF
    Round 1</a>
  <a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9002">VPF
    Semis</a>
  <a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9003">VPF
    Finals</a>
</div>
<div id="12"><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9100">NPF
    Round 1</a></div>`

const pairingTable = (rows: [string, string][]) =>
  `<table><tbody>${rows
    .map(([a, b], i) => `<tr><td>Room ${i}</td><td><a href="/x?entry_id=${i}a">${a}</a></td><td><a href="/x?entry_id=${i}b">${b}</a></td><td><a href="/x?judge_id=1">Berg, Zach</a></td></tr>`)
    .join("")}</tbody></table>`

/** A fetch that answers from a URL → [status, body, final URL] table and records the requests. */
function fakeFetch(routes: Record<string, [number, string, string?]>) {
  const calls: { url: string; cookie?: string }[] = []
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, cookie: (init?.headers as Record<string, string>)?.Cookie })
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix))
    if (!hit) return Object.assign(new Response("not found", { status: 404 }), { url } as never)
    const [status, body, finalUrl] = hit[1]
    const res = new Response(body, { status })
    Object.defineProperty(res, "url", { value: finalUrl ?? url })
    return res
  }) as unknown as typeof fetch
  return { impl, calls }
}

function memoryCache(): ResponseCache & { store: Map<string, CachedResponse> } {
  const store = new Map<string, CachedResponse>()
  return { store, get: async (k) => store.get(k) ?? null, set: async (k, v) => void store.set(k, v) }
}

describe("pickFormatEvents", () => {
  it("keeps each format's top division and drops novice, JV, silver and other formats", () => {
    expect(pickFormatEvents("pf", EVENTS).map((e) => e.id)).toEqual([11])
    expect(pickFormatEvents("ld", EVENTS).map((e) => e.id)).toEqual([13])
    expect(pickFormatEvents("policy", EVENTS).map((e) => e.id)).toEqual([14])
    expect(
      pickFormatEvents("college", [
        { id: 1, name: "Open", abbr: "OPEN", type: "debate" },
        { id: 2, name: "Junior Varsity", abbr: "JV", type: "debate" },
        { id: 3, name: "Novice", abbr: "NOV", type: "debate" },
        { id: 4, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
      ]).map((e) => e.id),
    ).toEqual([1])
    expect(pickFormatEvents("parli", [{ id: 1, name: "Open Parli", abbr: "OP" }, { id: 2, name: "Novice Parli", abbr: "NP" }]).map((e) => e.id)).toEqual([1])
  })
})

describe("TabroomClient", () => {
  it("pauses, caches responses, and keys signed-in reads apart", async () => {
    const { impl, calls } = fakeFetch({ "https://www.tabroom.com/a": [200, "hello"] })
    const cache = memoryCache()
    const anon = new TabroomClient({ fetchImpl: impl, delayMs: 0, cache })
    expect((await anon.get("https://www.tabroom.com/a")).body).toBe("hello")
    expect((await anon.get("https://www.tabroom.com/a")).body).toBe("hello")
    expect(calls).toHaveLength(1)
    expect(anon.networkRequests).toBe(1)
    const signed = new TabroomClient({ fetchImpl: impl, delayMs: 0, cache, cookie: "TabroomToken=abc" })
    await signed.get("https://www.tabroom.com/a")
    expect(calls).toHaveLength(2)
    expect(calls[1].cookie).toBe("TabroomToken=abc")
    expect([...cache.store.keys()]).toEqual(["anon https://www.tabroom.com/a", "auth https://www.tabroom.com/a"])
  })

  it("retries 5xx answers and spots the login wall", async () => {
    let n = 0
    const impl = vi.fn(async () => {
      n++
      if (n === 1) return new Response("busy", { status: 503 })
      const res = new Response("<title>Login</title>", { status: 200 })
      Object.defineProperty(res, "url", { value: LOGIN })
      return res
    }) as unknown as typeof fetch
    vi.useFakeTimers()
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    const pending = client.get("https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=1")
    await vi.runAllTimersAsync()
    const res = await pending
    vi.useRealTimers()
    expect(n).toBe(2)
    expect(isLoginWall(res)).toBe(true)
  })

  it("stops on an expired TABROOM_API_KEY", async () => {
    const { impl } = fakeFetch({ "https://api.tabroom.com/v1/rest/tourns/1/rounds": [401, "{}"] })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0, cookie: "TabroomToken=old" })
    await expect(client.get("https://api.tabroom.com/v1/rest/tourns/1/rounds")).rejects.toBeInstanceOf(TabroomSessionError)
  })
})

describe("seasonTournaments", () => {
  it("reads a high school format's TOC bid list and adds the TOC", async () => {
    const bids = { generated: "", teams: [], tournaments: [{ code: "MAC", name: "Mid America Cup", date: "2023-09-21", tabroomId: "28127" }], pending: [{ name: "Late", date: "2024-03-01", tabroomId: "x" }] }
    const { impl, calls } = fakeFetch({ "https://extinction.gg/live/bids/HSPF2324.json": [200, JSON.stringify(bids)] })
    const list = await seasonTournaments(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "pf", 2024)
    expect(calls[0].url).toBe(`https://extinction.gg/live/bids/${extinctionSeasonFile("hspf", 2024)}`)
    expect(list).toEqual([
      { id: "28127", name: "Mid America Cup", start: "2023-09-21" },
      { id: String(championshipRef("pf", 2024)!.id), name: "52nd Annual Tournament of Champions", start: null },
    ])
  })

  it("reads a circuit calendar for college policy and Parli, by the season's start year", async () => {
    const calendar = `<h4>2023-2024 Calendar</h4><table><tr><td><a href="/index/tourn/main.mhtml?tourn_id=31720">George Mason</a></td><td>Fairfax, VA</td><td>Fri Sep 13–15, 2023</td><td>JV, Nov, Open</td></tr>
<tr><td><a href="/index/tourn/main.mhtml?tourn_id=31721">CANCELLED Fall Swing</a></td><td></td><td></td><td></td></tr></table>`
    const { impl, calls } = fakeFetch({ "https://www.tabroom.com/index/circuit/calendar.mhtml": [200, calendar] })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    const college = await seasonTournaments(client, "college", 2024)
    expect(calls[0].url).toBe("https://www.tabroom.com/index/circuit/calendar.mhtml?circuit_id=43&year=2023")
    expect(college.map((t) => t.id)).toEqual(["31720", "30785"])
    const parli = await seasonTournaments(client, "parli", 2024)
    expect(calls[1].url).toContain("circuit_id=179&year=2023")
    expect(parli.map((t) => t.id)).toEqual(["31720"])
  })
})

describe("readTournament", () => {
  const ref = { id: "500", name: "Test Invitational", start: null }
  const invite: [number, string] = [200, JSON.stringify({ Events: EVENTS })]

  it("reads public pairings of the format's events and infers elim winners from advancement", async () => {
    const { impl, calls } = fakeFetch({
      "https://api.tabroom.com/v1/rest/tourns/500/invite": invite,
      "https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=500": [200, POSTINGS],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001": [200, pairingTable([["Greenhill MN", "Harker LW"], ["Lexington RP", "Unranked AB"]])],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9002": [200, pairingTable([["Greenhill MN", "Lexington RP"], ["Harker LW", "Unranked AB"]])],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9003": [200, pairingTable([["Lexington RP", "Harker LW"]])],
    })
    const read = await readTournament(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "pf", ref)
    expect(read.status).toBe("ok")
    expect(read.results).toBe("public")
    expect(read.rounds.map((r) => [r.label, r.elim, r.roundId])).toEqual([
      ["Round 1", false, "9001"],
      ["Semis", true, "9002"],
      ["Finals", true, "9003"],
    ])
    expect(read.rounds[0].pairings[0]).toEqual({ aff: "Greenhill MN", neg: "Harker LW", result: RESULT.unknown })
    expect(read.rounds[1].pairings.map((p) => p.result)).toEqual([RESULT.negInferred, RESULT.affInferred])
    expect(read.rounds[2].pairings[0].result).toBe(RESULT.unknown)
    // The novice event is never read.
    expect(calls.some((c) => c.url.includes("round_id=9100"))).toBe(false)
  })

  it("counts a tournament whose pages need a login, and one without the format", async () => {
    const { impl } = fakeFetch({
      "https://api.tabroom.com/v1/rest/tourns/500/invite": invite,
      "https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=500": [200, "<title>Login</title>", LOGIN],
      "https://api.tabroom.com/v1/rest/tourns/600/invite": [200, JSON.stringify({ Events: [EVENTS[5]] })],
    })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    expect((await readTournament(client, "pf", ref)).status).toBe("login")
    expect((await readTournament(client, "pf", { ...ref, id: "600" })).status).toBe("empty")
  })

  it("reads ballots from the API when signed in", async () => {
    const results = {
      Sections: {
        a: { Entries: { 1: { code: "Greenhill MN", side: 1, Ballots: { j1: { winloss: "W" }, j2: { winloss: "W" }, j3: { winloss: "L" } } }, 2: { code: "Harker LW", side: 2, Ballots: { j1: { winloss: "L" }, j2: { winloss: "L" }, j3: { winloss: "W" } } } } },
        b: { bye: 1, Entries: { 3: { code: "Lexington RP", side: 1 } } },
      },
    }
    const { impl, calls } = fakeFetch({
      "https://api.tabroom.com/v1/rest/tourns/500/invite": invite,
      "https://api.tabroom.com/v1/rest/tourns/500/rounds": [200, JSON.stringify([{ id: 9001, name: 1, label: "R1", type: "prelim", Event: { id: 11, abbr: "VPF" } }, { id: 9900, name: 1, Event: { id: 13, abbr: "LD" } }])],
      "https://api.tabroom.com/v1/pages/invite/500/VPF/1/results": [200, JSON.stringify(results)],
    })
    const read = await readTournament(new TabroomClient({ fetchImpl: impl, delayMs: 0, cookie: "TabroomToken=abc" }), "pf", ref)
    expect(read).toMatchObject({ status: "ok", results: "ballots" })
    expect(read.rounds).toEqual([{ label: "R1", elim: false, roundId: "9001", pairings: [{ aff: "Greenhill MN", neg: "Harker LW", result: RESULT.aff }] }])
    expect(calls.every((c) => !c.url.includes("/LD/"))).toBe(true)
  })

  it("leaves a split or missing ballot set unknown", () => {
    expect(
      pairingsFromResults({ Sections: { a: { Entries: { 1: { code: "A", side: 1, Ballots: { j: { winloss: "W" }, k: { winloss: "L" } } }, 2: { code: "B", side: 2 } } } } }),
    ).toEqual([{ aff: "A", neg: "B", result: RESULT.unknown }])
  })
})

describe("upstream history", () => {
  it("reads a tournament folder by entry code with ballots, states and debaters", () => {
    const read = upstreamTournamentRead(
      {
        slug: "asu",
        entries: "Institution,Location,Entry,Code\nGreenhill,TX/US,Ma & Ng,Greenhill MN\nHarker,CA,Lee & Wu,Harker LW\nToronto,ON/CA,Pat & Kim,Toronto PK\n",
        rounds: [
          { file: "Tabroom-1368072.csv", text: "Aff,Neg,Judge,Win\nGreenhill MN,Harker LW,Zach Berg,Neg\nToronto PK,Greenhill MN,Ann Li,Aff\n" },
          { file: "Tabroom-1368090.csv", text: "Aff,Neg,Judges,Votes,Win\nHarker LW,Greenhill MN,3,2-1,Aff\n" },
        ],
      },
      false,
    )
    expect(read.ref).toEqual({ id: "asu", name: "ASU", start: null })
    expect(read.results).toBe("ballots")
    expect(read.rounds).toEqual([
      { label: "Round 1", elim: false, roundId: "1368072", pairings: [{ aff: "Greenhill MN", neg: "Harker LW", result: RESULT.neg }, { aff: "Toronto PK", neg: "Greenhill MN", result: RESULT.aff }] },
      { label: "Finals", elim: true, roundId: "1368090", pairings: [{ aff: "Harker LW", neg: "Greenhill MN", result: RESULT.aff }] },
    ])
    expect(Object.fromEntries(read.states!)).toEqual({ "Greenhill MN": "TX", "Harker LW": "CA" })
    expect(read.names!.get("Harker LW")).toBe("Lee & Wu")
    expect(locationState("ON/CA")).toBeNull()
    expect(upstreamTournamentName("dsds-2")).toBe("DSDS 2")
  })
})

function entry(rank: number, school: string, code: string, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    teamCode: code,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 0,
    rating: 100 - rank,
    hash: `${school}-${code}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

describe("team matching and the season file", () => {
  const ranking = [
    entry(1, "Greenhill", "MN", "Ma & Ng"),
    entry(2, "Harker", "LW", "Lee & Wu"),
    entry(3, "Harker", "LW", "Lin & Wang"),
    entry(150, "Lexington", "RP", "Roe & Poe"),
  ]

  it("matches codes, splits a shared code by debaters, and falls back to debaters and school", () => {
    const m = extinctionMatcher(ranking)
    expect(m.match("Greenhill MN")?.rank).toBe(1)
    expect(m.match("greenhill  mn")?.rank).toBe(1)
    expect(m.match("Harker LW")).toBeNull()
    expect(m.match("Harker LW", "Wang & Lin")?.rank).toBe(3)
    expect(m.match("Greenhill School MX", "Ng & Ma")?.rank).toBe(1)
    expect(m.match("Nobody ZZ")).toBeNull()
  })

  it("matches NPDL codes as the Parli graph does, with the region as state", () => {
    const m = npdlMatcher([{ rank: 1, school: "Nueva", region: "CA1", debater1: "Asudani", debater2: "Wee", points: 55 }], { matchEntryCodes, parliTeamId })
    expect(m.match("Nueva AW")).toMatchObject({ rank: 1, rating: 55, state: "CA", name: "Asudani & Wee" })
    expect(m.rankedBy).toBe("NPDL points")
  })

  it("keeps pairings between two top-ranked teams and records coverage", () => {
    const read: TournamentRead = {
      ref: { id: "500", name: "Test Invitational", start: null },
      status: "ok",
      results: "public",
      states: new Map([["Greenhill MN", "TX"]]),
      rounds: [
        {
          label: "Round 1",
          elim: false,
          roundId: "9001",
          pairings: [
            { aff: "Greenhill MN", neg: "Harker LW", result: RESULT.unknown },
            { aff: "Greenhill MN", neg: "Lexington RP", result: RESULT.aff },
          ],
        },
      ],
      names: new Map([["Harker LW", "Lee & Wu"]]),
    }
    const file = buildSeasonFile("pf", 2024, extinctionMatcher(ranking), [read, { ref: { id: "501", name: "Walled", start: null }, status: "login", results: "public", rounds: [] }], {
      fetchedAt: "2026-11-29T00:00:00.000Z",
      sources: ["Tabroom public pairings"],
      tournamentsListed: 2,
    })
    expect(file.teams).toEqual([
      ["Greenhill", "Ma & Ng", 1, 99, "TX"],
      ["Harker", "Lee & Wu", 2, 98, ""],
    ])
    expect(file.pairings).toEqual([[0, 0, 1, RESULT.unknown]])
    expect(file.results).toBe("public")
    expect(file.coverage).toEqual({ tournaments: 2, synced: 1, loginRequired: 1, empty: 0, pairingsRead: 2 })
  })
})
