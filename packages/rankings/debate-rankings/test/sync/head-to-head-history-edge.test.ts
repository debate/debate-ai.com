import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import {
  buildSeasonFile,
  championshipRef,
  extinctionMatcher,
  extinctionSeasonRanking,
  npdlMatcher,
  pairingsFromResults,
  readTournament,
  seasonTournaments,
  TabroomClient,
  TabroomSessionError,
  upstreamTournamentRead,
  type TournamentRead,
} from "../../src/sync/head-to-head-history"
import type { RankingEntry } from "../../src/types"

type Route = [number, string, string?]

function fakeFetch(routes: Record<string, Route>) {
  const urls: string[] = []
  const impl = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    urls.push(url)
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix))
    if (!hit) return new Response("not found", { status: 404 })
    const [status, body, finalUrl] = hit[1]
    const res = new Response(body, { status })
    Object.defineProperty(res, "url", { value: finalUrl ?? url })
    return res
  }) as unknown as typeof fetch
  return { impl, urls }
}

const api = "https://api.tabroom.com/v1"
const invite = (id: string, events: unknown[]): [string, Route] => [`${api}/rest/tourns/${id}/invite`, [200, JSON.stringify({ Events: events })]]
const PF_EVENTS = [{ id: 11, name: "Varsity Public Forum", abbr: "VPF", type: "debate" }]

function ranked(rank: number, school: string, teamCode: string | undefined, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    teamCode,
    adjustedRating: 100 - rank,
    deviation: 0,
    matches: 0,
    rating: 100 - rank,
    hash: `${school}-${teamCode ?? rank}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("TabroomClient network behavior", () => {
  it("waits the default 500 ms before a request and uses the global fetch and the request url when none is reported", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => new Response("body", { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const client = new TabroomClient()
    const pending = client.get("https://example.test/page")
    await vi.advanceTimersByTimeAsync(499)
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    const res = await pending
    expect(res).toEqual({ url: "https://example.test/page", finalUrl: "https://example.test/page", status: 200, body: "body" })
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.headers).toMatchObject({ Accept: "text/html" })
    expect(init.headers).not.toHaveProperty("Cookie")
  })

  it("backs off between retries and rethrows the last error", async () => {
    vi.useFakeTimers()
    const impl = vi.fn(async () => {
      throw new Error("socket hang up")
    }) as unknown as typeof fetch
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    const failed = expect(client.get("https://example.test/x")).rejects.toThrow("socket hang up")
    await vi.advanceTimersByTimeAsync(0)
    expect(impl).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3999)
    expect(impl).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(impl).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(8000)
    expect(impl).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(16000)
    await failed
    expect(impl).toHaveBeenCalledTimes(4)
    expect(client.networkRequests).toBe(4)
  })

  it("wraps a non-Error rejection and reports persistent 5xx answers", async () => {
    vi.useFakeTimers()
    const thrower = vi.fn(async () => {
      throw "plain string"
    }) as unknown as typeof fetch
    const first = expect(new TabroomClient({ fetchImpl: thrower, delayMs: 0 }).get("https://example.test/x")).rejects.toThrow("plain string")
    await vi.runAllTimersAsync()
    await first

    const busy = vi.fn(async () => new Response("busy", { status: 429 })) as unknown as typeof fetch
    const second = expect(new TabroomClient({ fetchImpl: busy, delayMs: 0 }).get("https://example.test/y")).rejects.toThrow("HTTP 429 for https://example.test/y")
    await vi.runAllTimersAsync()
    await second
    expect(busy).toHaveBeenCalledTimes(4)
  })

  it("does not treat a signed-in 403 from a non-API page, or an API 200, as an expired session", async () => {
    const { impl } = fakeFetch({
      "https://www.tabroom.com/forbidden": [403, "no"],
      [`${api}/ok`]: [200, "fine"],
      [`${api}/denied`]: [403, "{}"],
    })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0, cookie: "TabroomToken=t" })
    expect((await client.get("https://www.tabroom.com/forbidden")).status).toBe(403)
    expect((await client.get(`${api}/ok`)).body).toBe("fine")
    await expect(client.get(`${api}/denied`)).rejects.toBeInstanceOf(TabroomSessionError)
  })

  it("attaches the cookie only to Tabroom hosts and does not cache a session error", async () => {
    const { impl } = fakeFetch({ "https://extinction.gg/": [200, "{}"] })
    const set = vi.fn(async () => {})
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0, cookie: "TabroomToken=t", cache: { get: async () => null, set } })
    await client.get("https://extinction.gg/live/x.json")
    const init = (vi.mocked(impl).mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.headers).not.toHaveProperty("Cookie")
    expect(set).toHaveBeenCalledWith("anon https://extinction.gg/live/x.json", expect.objectContaining({ status: 200 }))

    const denied = fakeFetch({ [api]: [401, "{}"] })
    const guarded = new TabroomClient({ fetchImpl: denied.impl, delayMs: 0, cookie: "TabroomToken=t", cache: { get: async () => null, set } })
    set.mockClear()
    await expect(guarded.get(`${api}/rest/tourns/1/rounds`)).rejects.toThrow(/expired or is wrong/)
    expect(set).not.toHaveBeenCalled()
  })

  it("json() gives null data for a non-2xx status or a body that is not JSON", async () => {
    const { impl } = fakeFetch({
      "https://example.test/missing": [404, "{}"],
      "https://example.test/html": [200, "<html>"],
      "https://example.test/good": [200, '{"a":1}'],
    })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    expect(await client.json("https://example.test/missing")).toEqual({ status: 404, data: null })
    expect(await client.json("https://example.test/html")).toEqual({ status: 200, data: null })
    expect(await client.json("https://example.test/good")).toEqual({ status: 200, data: { a: 1 } })
  })
})

describe("championshipRef and seasonTournaments edge cases", () => {
  it("has no championship for Parli or a season outside the registry", () => {
    expect(championshipRef("parli", 2024)).toBeNull()
    expect(championshipRef("pf", 2005)).toBeNull()
    expect(championshipRef("college", 2024)).toEqual({ id: "30785", name: "78th National Debate Tournament", start: null })
  })

  it("keeps only numeric tabroom ids once, tolerates a missing list, and does not repeat the championship", async () => {
    const bids = {
      tournaments: [
        { name: "A", date: "", tabroomId: " 100 " },
        { name: "A again", date: "2024-01-01", tabroomId: "100" },
        { name: "No id", date: "2024-01-01" },
        { name: "Bad id", date: "2024-01-01", tabroomId: "12x" },
        { name: "TOC", date: "2024-04-01", tabroomId: "29559" },
      ],
    }
    const { impl } = fakeFetch({ "https://extinction.gg/live/bids/": [200, JSON.stringify(bids)] })
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    expect(await seasonTournaments(client, "pf", 2024)).toEqual([
      { id: "100", name: "A", start: null },
      { id: "29559", name: "TOC", start: "2024-04-01" },
    ])
  })

  it("returns just the championship when the bid list is unavailable, and nothing when there is none", async () => {
    const { impl } = fakeFetch({})
    const client = new TabroomClient({ fetchImpl: impl, delayMs: 0 })
    expect(await seasonTournaments(client, "ld", 2025)).toEqual([{ id: "34644", name: "53rd Annual Tournament of Champions", start: null }])
    expect(await seasonTournaments(client, "policy", 2005)).toEqual([])
  })

  it("does not repeat the NDT when the calendar already lists it", async () => {
    const calendar = `<h4>2023-2024 Calendar</h4><table><tr><td><a href="/index/tourn/main.mhtml?tourn_id=30785">NDT</a></td><td></td><td>Fri Mar 29–31, 2024</td><td>Open</td></tr></table>`
    const { impl } = fakeFetch({ "https://www.tabroom.com/index/circuit/calendar.mhtml": [200, calendar] })
    const list = await seasonTournaments(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "college", 2024)
    expect(list.map((t) => t.id)).toEqual(["30785"])
    expect(list[0]!.name).toBe("NDT")
  })
})

describe("pairingsFromResults", () => {
  const side = (code: string | undefined, sideNo: number | string | null, ballots?: Record<string, string | null>) => ({
    code,
    side: sideNo,
    Ballots: ballots && Object.fromEntries(Object.entries(ballots).map(([id, winloss]) => [id, { winloss }])),
  })

  it("is empty for a page without sections and skips sections without both coded sides", () => {
    expect(pairingsFromResults({})).toEqual([])
    expect(
      pairingsFromResults({
        Sections: {
          noEntries: {},
          oneSide: { Entries: { a: side("A", 1) } },
          uncoded: { Entries: { a: side(undefined, 1), b: side("B", 2) } },
          bye: { bye: true, Entries: { a: side("A", 1), b: side("B", 2) } },
        },
      }),
    ).toEqual([])
  })

  it("decides by ballot majority from either side's marks, trimming codes and accepting string sides", () => {
    const out = pairingsFromResults({
      Sections: {
        affOnLoss: { Entries: { a: side(" A1 ", "1", {}), b: side("B1 ", "2", { j1: "L" }) } },
        negWins: { Entries: { a: side("A2", 1, { j1: "L", j2: "l" }), b: side("B2", 2, { j1: "W", j2: "w" }) } },
        negOnAffLoss: { Entries: { a: side("A3", 1, { j1: "L" }), b: side("B3", 2) } },
        negBallotOnly: { Entries: { a: side("A4", 1), b: side("B4", 2, { j1: "W" }) } },
        affNull: { Entries: { a: side("A5", 1, { j1: null }), b: side("B5", 2, { j1: null }) } },
        tie: { Entries: { a: side("A6", 1, { j1: "W", j2: "L" }), b: side("B6", 2, { j1: "L", j2: "W" }) } },
      },
    })
    expect(out).toEqual([
      { aff: "A1", neg: "B1", result: RESULT.aff },
      { aff: "A2", neg: "B2", result: RESULT.neg },
      { aff: "A3", neg: "B3", result: RESULT.neg },
      { aff: "A4", neg: "B4", result: RESULT.neg },
      { aff: "A5", neg: "B5", result: RESULT.unknown },
      { aff: "A6", neg: "B6", result: RESULT.unknown },
    ])
  })
})

describe("readTournament edge cases", () => {
  const ref = { id: "500", name: "Test Invitational", start: null }
  const signed = (routes: Record<string, Route>) => {
    const f = fakeFetch(routes)
    return { ...f, client: new TabroomClient({ fetchImpl: f.impl, delayMs: 0, cookie: "TabroomToken=t" }) }
  }
  const results = (aff: string, neg: string, winner: "W" | "L") => ({
    Sections: { a: { Entries: { 1: { code: aff, side: 1, Ballots: { j: { winloss: winner } } }, 2: { code: neg, side: 2, Ballots: { j: { winloss: winner === "W" ? "L" : "W" } } } } } },
  })

  it("labels API rounds, flags elims by type or label, and matches events by id or abbreviation", async () => {
    const [inviteUrl, inviteRoute] = invite("500", PF_EVENTS)
    const { client, urls } = signed({
      [inviteUrl]: inviteRoute,
      [`${api}/rest/tourns/500/rounds`]: [
        200,
        JSON.stringify([
          { id: 1, name: 1, label: " ", type: "prelim", Event: { id: 11 } },
          { id: 2, name: 7, label: "Quarters", type: "prelim", Event: { abbr: "VPF" } },
          { id: 3, name: 8, label: "Round 8", type: "elim", Event: { id: 11 } },
          { id: 4, name: 9, label: "Round 9", type: "final", Event: { id: 11 } },
          { id: 5, name: 10, label: "Empty", type: "prelim", Event: { id: 11 } },
          { id: 6, name: 11, label: "No data", type: "prelim", Event: { id: 11 } },
          { id: 7, name: 12, label: "Other event", Event: null },
        ]),
      ],
      [`${api}/pages/invite/500/VPF/1/results`]: [200, JSON.stringify(results("A", "B", "W"))],
      [`${api}/pages/invite/500/VPF/7/results`]: [200, JSON.stringify(results("C", "D", "L"))],
      [`${api}/pages/invite/500/VPF/8/results`]: [200, JSON.stringify(results("E", "F", "W"))],
      [`${api}/pages/invite/500/VPF/9/results`]: [200, JSON.stringify(results("G", "H", "W"))],
      [`${api}/pages/invite/500/VPF/10/results`]: [200, JSON.stringify({ Sections: {} })],
      [`${api}/pages/invite/500/VPF/11/results`]: [404, "nope"],
    })
    const read = await readTournament(client, "pf", ref)
    expect(read.results).toBe("ballots")
    expect(read.rounds.map((r) => [r.label, r.elim, r.roundId])).toEqual([
      ["Round 1", false, "1"],
      ["Quarters", true, "2"],
      ["Round 8", true, "3"],
      ["Round 9", true, "4"],
    ])
    expect(read.rounds[1]!.pairings[0]!.result).toBe(RESULT.neg)
    expect(urls.some((u) => u.includes("/VPF/12/"))).toBe(false)
  })

  it("falls back to the public pages when the API yields no pairings", async () => {
    const [inviteUrl, inviteRoute] = invite("500", PF_EVENTS)
    const postings = `<select id="eventSelector"><option value="11">Varsity Public Forum</option></select><div id="11"><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001">VPF Round 1</a><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9002">VPF Round 2</a><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9003">VPF Round 3</a></div>`
    const table = `<table><tbody><tr><td>Room</td><td><a href="/x?entry_id=1">Gov A</a></td><td><a href="/x?entry_id=2">Opp B</a></td><td><a href="/x?judge_id=1">Berg, Zach</a></td></tr></tbody></table>`
    const { client } = signed({
      [inviteUrl]: inviteRoute,
      [`${api}/rest/tourns/500/rounds`]: [200, "not json"],
      "https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=500": [200, postings],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001": [200, table],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9002": [200, "<title>Login</title>", "https://www.tabroom.com/user/login/login.mhtml"],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9003": [200, "<p>nothing posted</p>"],
    })
    const read = await readTournament(client, "pf", ref)
    expect(read.results).toBe("public")
    expect(read.status).toBe("ok")
    expect(read.rounds).toEqual([{ label: "VPF Round 1", elim: false, roundId: "9001", pairings: [{ aff: "Gov A", neg: "Opp B", result: RESULT.unknown }] }])
  })

  it("filters the posted events by name when the invite is unavailable and reports an empty tournament", async () => {
    const postings = `<select id="eventSelector"><option value="11">Varsity Public Forum</option><option value="12">Novice Public Forum</option><option value="13">Congress</option></select><div id="11"><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001">VPF Round 1</a></div><div id="12"><a href="/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9100">NPF Round 1</a></div>`
    const f = fakeFetch({
      "https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=500": [200, postings],
      "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=500&round_id=9001": [200, "<p>pairings not released</p>"],
    })
    const client = new TabroomClient({ fetchImpl: f.impl, delayMs: 0 })
    const read = await readTournament(client, "pf", ref)
    expect(read).toEqual({ ref, status: "empty", results: "public", rounds: [] })
    expect(f.urls.some((u) => u.includes("round_id=9001"))).toBe(true)
    expect(f.urls.some((u) => u.includes("round_id=9100"))).toBe(false)
  })

  it("reads the Parli public pages with no event filter beyond varsity parli", async () => {
    const [inviteUrl, inviteRoute] = invite("500", [
      { id: 21, name: "Varsity Parli", abbr: "VP" },
      { id: 22, name: "Novice Parli", abbr: "NP" },
    ])
    const { client } = signed({
      [inviteUrl]: inviteRoute,
      "https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=500": [200, "<title>Login</title>", "https://www.tabroom.com/user/login/login.mhtml"],
      [`${api}/rest/tourns/500/rounds`]: [200, "[]"],
    })
    const read = await readTournament(client, "parli", ref)
    expect(read.status).toBe("login")
  })
})

describe("upstreamTournamentRead edge cases", () => {
  it("falls back to the round label for files without a tabroom id, and reports an empty tournament", () => {
    const entries = "Institution,Location,Entry,Code\nGreenhill,,Ma & Ng,Greenhill MN\nHarker,,Lee & Wu,Harker LW\n"
    const read = upstreamTournamentRead(
      {
        slug: "barkley-forum",
        entries,
        rounds: [
          { file: "round-1.csv", text: "Aff,Neg,Win\nGreenhill MN,Harker LW,Aff\nGreenhill MN,Greenhill MN,Aff\nGreenhill MN,Unknown XX,Neg\n" },
          { file: "round-1-b.csv", text: "Aff,Neg,Win\nHarker LW,Greenhill MN,Neg\n" },
        ],
      },
      false,
    )
    expect(read.ref.name).toBe("Barkley Forum")
    expect(read.states!.size).toBe(0)
    expect(read.rounds).toHaveLength(1)
    expect(read.rounds[0]).toEqual({
      label: "Round 1",
      elim: false,
      pairings: [
        { aff: "Harker LW", neg: "Greenhill MN", result: RESULT.neg },
        { aff: "Greenhill MN", neg: "Harker LW", result: RESULT.aff },
      ],
    })
    expect(read.rounds[0]).not.toHaveProperty("roundId")

    const empty = upstreamTournamentRead({ slug: "nobody", entries, rounds: [] }, true)
    expect(empty.status).toBe("empty")
    expect(empty.rounds).toEqual([])
  })
})

describe("extinctionMatcher edge cases", () => {
  const matcher = extinctionMatcher([
    ranked(1, "Greenhill", "MN", "Ma & Ng"),
    ranked(2, "Harker", "LW", "Lee & Wu"),
    ranked(3, "Harker", "LW", "Lee & Wu"),
    ranked(4, "Harker", "LW", "Lin & Wang"),
    ranked(5, "Dup", "AA", "Twin & Twin"),
    ranked(6, "Dup", "BB", "Twin & Twin"),
    ranked(7, "Nocode School", undefined, "Zed & Zee"),
    ranked(8, "Anon", "QQ", ""),
    ranked(9, "Lakeside Park East", "LE", "Ray & Roe"),
    ranked(10, "Lakeside Park West", "LW", "Ray & Roe"),
  ])

  it("keeps a team without a code reachable by its debaters and school", () => {
    expect(matcher.teams.find((t) => t.rank === 7)!.code).toBeNull()
    expect(matcher.match("Nocode School ZZ", "Zee & Zed")?.rank).toBe(7)
    expect(matcher.match("Nocode School ZZ")).toBeNull()
  })

  it("accepts a unique code match for a team listed without debaters", () => {
    expect(matcher.match("Anon QQ", "Whoever & Else")?.rank).toBe(8)
  })

  it("rejects a unique code whose debaters disagree when no other team has them", () => {
    expect(matcher.match("Greenhill MN", "Foo & Bar")).toBeNull()
  })

  it("does not guess among teams sharing a code and the same debaters, or without debaters", () => {
    expect(matcher.match("Harker LW", "Lee & Wu")).toBeNull()
    expect(matcher.match("Harker LW")).toBeNull()
  })

  it("falls back to debaters and school when the code matches nothing", () => {
    expect(matcher.match("Harker School XX", "Wang & Lin")?.rank).toBe(4)
  })

  it("does not choose between equally similar schools", () => {
    expect(matcher.match("Dup ZZ", "Twin & Twin")).toBeNull()
  })

  it("prefers the better-scoring school and rejects dissimilar ones", () => {
    expect(matcher.match("Lakeside Park East QQ", "Roe & Ray")?.rank).toBe(9)
    expect(matcher.match("Elsewhere QQ", "Roe & Ray")).toBeNull()
  })
})

describe("extinctionSeasonRanking", () => {
  const teams = [
    { FullName1: "Ma", FullName2: "Ng", OverallELO: "2100", SchoolTeamCode: "Greenhill MN: Ma & Ng" },
    { FullName1: "Lee", FullName2: "Wu", OverallELO: "2200", SchoolTeamCode: "Harker LW: Lee & Wu" },
  ]

  it("is empty for Parli, which Extinction.GG does not rate", async () => {
    const { impl, urls } = fakeFetch({})
    expect(await extinctionSeasonRanking(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "parli", 2025)).toEqual([])
    expect(urls).toEqual([])
  })

  it("is empty when the season's file is missing", async () => {
    const { impl } = fakeFetch({})
    expect(await extinctionSeasonRanking(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "pf", 2025)).toEqual([])
  })

  it("ranks the season's teams by Elo on the site's offset scale", async () => {
    const { impl, urls } = fakeFetch({ "https://extinction.gg/live/teams/CollegePolicy2425.json": [200, JSON.stringify({ attribution: "x", teams })] })
    const entries = await extinctionSeasonRanking(new TabroomClient({ fetchImpl: impl, delayMs: 0 }), "college", 2025)
    expect(urls).toEqual(["https://extinction.gg/live/teams/CollegePolicy2425.json"])
    expect(entries.map((e) => [e.rank, e.school, e.name])).toEqual([
      [1, "Harker", "Lee & Wu"],
      [2, "Greenhill", "Ma & Ng"],
    ])
    expect(entries[0]!.adjustedRating).toBeGreaterThan(entries[1]!.adjustedRating)
  })
})

describe("npdlMatcher edge cases", () => {
  it("handles rows without a region or second debater, and caches matches including misses", () => {
    const matchEntryCodes = vi.fn((_rows: unknown, codes: string[]) => new Map(codes.flatMap((c) => (c === "Nueva AW" ? [[c, rows[0]]] : [])))) as never
    const parliTeamId = vi.fn((row: { school: string; rank: number }) => `${row.school}-${row.rank}`) as never
    const rows = [
      { rank: 2, school: "Solo", debater1: "Kim", debater2: "", points: 10 },
      { rank: 1, school: "Nueva", region: "CA1", debater1: "Asudani", debater2: "Wee", points: 55 },
    ] as never[]
    const m = npdlMatcher(rows, { matchEntryCodes, parliTeamId })
    expect(m.teams.map((t) => [t.rank, t.name, t.state])).toEqual([
      [1, "Asudani & Wee", "CA"],
      [2, "Kim", null],
    ])
    expect(m.match("Nobody ZZ")).toBeNull()
    expect(m.match("Nobody ZZ")).toBeNull()
    expect(vi.mocked(matchEntryCodes as unknown as (...a: unknown[]) => unknown)).toHaveBeenCalledTimes(1)
  })
})

describe("buildSeasonFile edge cases", () => {
  const matcher = extinctionMatcher([
    ranked(1, "Greenhill", "MN", "Ma & Ng"),
    ranked(2, "Harker", "LW", "Lee & Wu"),
    ranked(120, "Deep", "DD", "Low & Rank"),
  ])
  const meta = { fetchedAt: "2026-01-01T00:00:00.000Z", sources: [], tournamentsListed: 3 }
  const read = (id: string, results: "ballots" | "public", extra: Partial<TournamentRead> = {}): TournamentRead => ({
    ref: { id, name: `T${id}`, start: null },
    status: "ok",
    results,
    rounds: [{ label: "Round 1", elim: false, pairings: [{ aff: "Greenhill MN", neg: "Harker LW", result: RESULT.aff }, { aff: "Greenhill MN", neg: "Deep DD", result: RESULT.neg }] }],
    ...extra,
  })

  it("reports mixed sources, falls back to the read's states, and leaves a missing state empty", () => {
    const file = buildSeasonFile("pf", 2025, matcher, [read("1", "public", { states: new Map([["Harker LW", "CA"]]) }), read("2", "ballots")], meta)
    expect(file.results).toBe("mixed")
    expect(file.teams.map((t) => t[4])).toEqual(["", "CA"])
    expect(file.coverage).toEqual({ tournaments: 3, synced: 2, loginRequired: 0, empty: 0, pairingsRead: 4 })
  })

  it("reports ballots when only ballot reads contributed, and counts empty and login reads", () => {
    const empty: TournamentRead = { ref: { id: "3", name: "T3", start: null }, status: "empty", results: "public", rounds: [] }
    const login: TournamentRead = { ref: { id: "4", name: "T4", start: null }, status: "login", results: "ballots", rounds: [] }
    const file = buildSeasonFile("pf", 2025, matcher, [read("1", "ballots"), empty, login], meta)
    expect(file.results).toBe("ballots")
    expect(file.coverage).toMatchObject({ synced: 1, empty: 1, loginRequired: 1 })
    expect(file.pairings).toHaveLength(1)
  })

  it("is public with no successful reads", () => {
    expect(buildSeasonFile("pf", 2025, matcher, [], meta).results).toBe("public")
  })
})
