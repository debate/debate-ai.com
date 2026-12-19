import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  applyBallotResults,
  elimStage,
  fetchParliRoundsSeason,
  parseCalendarDates,
  parseCircuitCalendar,
  parsePairings,
  parsePostingsIndex,
  postingsIndexUrl,
  roundPostingUrl,
  type ParliRound,
} from "../../src/sync/parli-tabroom-rounds"

describe("parseCalendarDates edge cases", () => {
  it("returns no dates for text without a date or with an unknown month", () => {
    expect(parseCalendarDates("TBA")).toEqual({ start: null, end: null })
    expect(parseCalendarDates("Xyz 5, 2026")).toEqual({ start: null, end: null })
  })

  it("ends a range that crosses New Year in the next year", () => {
    expect(parseCalendarDates("Wed Dec 30–Jan 2, 2026")).toEqual({ start: "2026-12-30", end: "2027-01-02" })
  })

  it("keeps the start month when the end month is not a month", () => {
    expect(parseCalendarDates("Fri Oct 30–Xyz 31, 2026")).toEqual({ start: "2026-10-30", end: "2026-10-31" })
  })

  it("reads a range within a month and a single day", () => {
    expect(parseCalendarDates("Sat Nov 14–15, 2026")).toEqual({ start: "2026-11-14", end: "2026-11-15" })
    expect(parseCalendarDates("Sat Sep 26, 2026")).toEqual({ start: "2026-09-26", end: "2026-09-26" })
  })
})

describe("parseCircuitCalendar edge cases", () => {
  it("has no season without a calendar heading, tolerates short rows and skips links without an id", () => {
    const html = `<h4>Upcoming</h4><table>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=100">Bare Row</a></td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=">No Id</a></td></tr>
<tr><td><a href="/other">Not a tournament</a></td></tr>
</table>`
    expect(parseCircuitCalendar(html)).toEqual({
      season: null,
      tournaments: [{ id: "100", name: "Bare Row", location: "", start: null, end: null, events: [] }],
    })
  })
})

describe("elimStage", () => {
  it("places double and triple elims and keeps novice brackets apart", () => {
    expect(elimStage("Triples")).toEqual({ fromFinal: 5, track: "v" })
    expect(elimStage("Doubles")).toEqual({ fromFinal: 4, track: "v" })
    expect(elimStage("Novice Octos")).toEqual({ fromFinal: 3, track: "n" })
    expect(elimStage("NQ")).toEqual({ fromFinal: 2, track: "n" })
    expect(elimStage("novice semis")).toEqual({ fromFinal: 1, track: "n" })
    expect(elimStage("Round 3")).toBeNull()
  })
})

describe("parsePostingsIndex edge cases", () => {
  it("skips events without a value or name, lists events with no round block, and ignores unreadable round links", () => {
    const html = `<select id="eventSelector">
<option>No Value</option><option value="1"> </option><option value="2">Open Parli</option><option value="3">Varsity Parli</option></select>
<div id="3">
<a href="/index/tourn/postings/round.mhtml?tourn_id=1&round_id=">broken</a>
<a href="/index/tourn/postings/round.mhtml?tourn_id=1&round_id=61">Final</a>
<a href="/index/tourn/postings/round.mhtml?tourn_id=1&round_id=62"> </a>
</div>`
    expect(parsePostingsIndex(html)).toEqual([
      { id: "2", name: "Open Parli", rounds: [] },
      { id: "3", name: "Varsity Parli", rounds: [{ id: "61", label: "Final" }] },
    ])
  })
})

describe("parsePairings edge cases", () => {
  it("returns nothing when no table links entries", () => {
    expect(parsePairings("<table><tr><td>nothing</td></tr></table>")).toEqual([])
  })

  it("swaps the teams when the first is locked Opp or the second is locked Gov, and tolerates rows without judges", () => {
    const html = `<table><tbody>
<tr><td>Rm 1</td><td><a href="/x?entry_id=1">First A</a><div>Opposition</div></td><td><a href="/x?entry_id=2">Second B</a></td></tr>
<tr><td>none</td><td><a href="/x?entry_id=3">First C</a></td><td><a href="/x?entry_id=4">Second D</a><div>Locked Government</div></td><td><a href="/x?judge_id=1">Solo</a></td></tr>
<tr><td>Rm 3</td><td><a href="/x?entry_id=5">First E</a><div>Neg side</div></td><td><a href="/x?entry_id=6">Second F</a><div>Locked Aff</div></td></tr>
<tr><td>Rm 4</td><td><a href="/x?entry_id=7">First G</a><div>Pro</div></td><td><a href="/x?entry_id=8">Second H</a><div>pairing note</div></td></tr>
<tr><td>Rm 5</td><td><a href="/x?entry_id=9">Only One</a></td></tr>
</tbody></table>`
    expect(parsePairings(html)).toEqual([
      { gov: "Second B", opp: "First A", room: "Rm 1", judges: [] },
      { gov: "Second D", opp: "First C", judges: ["Solo"] },
      { gov: "Second F", opp: "First E", room: "Rm 3", judges: [] },
      { gov: "First G", opp: "Second H", room: "Rm 4", judges: [] },
    ])
  })
})

describe("applyBallotResults edge cases", () => {
  const round = (): ParliRound => ({
    id: "1",
    label: "Round 1",
    elim: false,
    pairings: [
      { gov: "A", opp: "B", judges: [] },
      { gov: "C", opp: "D", judges: [] },
    ],
  })
  const entry = (code: string | undefined, side: number | string | undefined, marks: Record<string, string | null> = {}) => ({
    code,
    side,
    Ballots: Object.fromEntries(Object.entries(marks).map(([id, winloss]) => [id, { winloss }])),
  })

  it("does nothing for results without sections", () => {
    const r = round()
    expect(applyBallotResults(r, {})).toBe(0)
    expect(applyBallotResults(r, { Sections: { s: {} } })).toBe(0)
    expect(r.pairings.every((p) => !p.winner)).toBe(true)
  })

  it("reads written sides, either side's marks, and skips byes, unmatched pairings and ties", () => {
    const r = round()
    const filled = applyBallotResults(r, {
      Sections: {
        bye: { bye: 1, Entries: { a: entry("A", 1, { j: "W" }), b: entry("B", 2, { j: "L" }) } },
        unmatched: { Entries: { a: entry("X", "Gov", { j: "W" }), b: entry("Y", "Opp", { j: "L" }) } },
        uncoded: { Entries: { a: entry(undefined, 1), b: entry("B", 2) } },
        unknownSide: { Entries: { a: entry("A", "Moderator"), b: entry("B", undefined) } },
        gov: { Entries: { a: entry("A", "Government", { j1: "L", j2: "W", j3: "W" }), b: entry("B", "Opposition", { j1: "W", j2: "L", j3: null }) } },
        tie: { Entries: { a: entry("C", "Aff", { j1: "W", j2: "L" }), b: entry("D", "Neg", { j1: "L", j2: "W" }) } },
      },
    })
    expect(filled).toBe(1)
    expect(r.pairings[0]).toMatchObject({ winner: "gov", votes: "2-1", resultSource: "ballots" })
    expect(r.pairings[1]!.winner).toBeUndefined()
  })

  it("reads an opposition win from the loser's ballots alone", () => {
    const r = round()
    applyBallotResults(r, { Sections: { s: { Entries: { a: entry("C", "Pro", { j: "L" }), b: entry("D", "Con") } } } })
    expect(r.pairings[1]).toMatchObject({ winner: "opp", votes: "1-0" })
  })

  it("leaves a pairing with only unmarked ballots alone", () => {
    const r = round()
    expect(applyBallotResults(r, { Sections: { s: { Entries: { a: entry("A", 1, { j: null }), b: entry("B", 2, { j: null }) } } } })).toBe(0)
  })
})

const CALENDAR = `<h4>2026-2027 Calendar</h4><table><tbody>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=1">Late Open</a></td><td>X</td><td>Sat Nov 14, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=2">Undated</a></td><td>X</td><td>TBD</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=3">Early Open</a></td><td>X</td><td>Sat Oct 3, 2026</td><td>PD</td></tr>
</tbody></table>`
const index = (tourn: string, ids: string[]) =>
  `<select id="eventSelector"><option value="50">Open Parli</option></select><div id="50">${ids
    .map((id) => `<a href="/x?tourn_id=${tourn}&round_id=${id}">OP\n Round ${id}\n</a>`)
    .join("")}</div>`
const roundPage = (gov: string, opp: string) =>
  `<table><tbody><tr><td>R</td><td><a href="/x?entry_id=1">${gov}</a></td><td><a href="/x?entry_id=2">${opp}</a></td></tr></tbody></table>`
const reply = (body: string, status = 200) => new Response(body, { status })

describe("fetchParliRoundsSeason edge cases", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("uses the global fetch and the default pause, and orders undated tournaments first", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-20T12:00:00Z") })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes("calendar.mhtml")) return reply(CALENDAR)
      if (url === postingsIndexUrl("3")) return reply(index("3", ["31"]))
      if (url === postingsIndexUrl("1")) return reply("<p>none</p>")
      if (url === roundPostingUrl("3", "31")) return reply(roundPage("Nueva AW", "Carlmont SC"))
      return reply("missing", 404)
    })
    vi.stubGlobal("fetch", fetchMock)
    const log = vi.fn()
    const pending = fetchParliRoundsSeason({ log })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(399)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await vi.runAllTimersAsync()
    const season = await pending

    expect(season.fetchedAt).toBe("2026-11-20T12:00:00.000Z")
    expect(season.tournaments.map((t) => t.id)).toEqual(["3"])
    expect(season.skipped.map((s) => [s.id, s.reason])).toEqual([
      ["2", "not started"],
      ["1", "no pairings posted"],
    ])
    expect(log).toHaveBeenCalledWith("2026-27: 3 tournaments on the circuit calendar")
    expect(log).toHaveBeenCalledWith("  + Early Open: Open Parli (1 pairings)")
  })

  it("keeps a tournament whose event has no readable rounds out of the results and says why", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes("calendar.mhtml")) return reply(CALENDAR)
      if (url === postingsIndexUrl("3")) return reply(index("3", ["31", "32"]))
      if (url === roundPostingUrl("3", "31")) return reply("<p>not posted</p>")
      return reply("gone", 404)
    }) as unknown as typeof fetch
    const season = await fetchParliRoundsSeason({ fetchImpl, delayMs: 0, now: new Date("2026-11-20T00:00:00Z"), only: ["3"] })
    expect(season.tournaments).toEqual([])
    expect(season.skipped).toEqual([{ id: "3", name: "Early Open", reason: "no varsity parli pairings posted" }])
  })

  it("reads ballots signed in, skipping rounds the API does not list or that lack an event abbreviation", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (url.includes("calendar.mhtml")) return reply(CALENDAR)
      if (url === postingsIndexUrl("3")) return reply(index("3", ["31", "32", "33"]))
      if (url.startsWith("https://www.tabroom.com/index/tourn/postings/round.mhtml")) return reply(roundPage(`Gov ${url.slice(-2)}`, `Opp ${url.slice(-2)}`))
      if (url.endsWith("/rest/tourns/3/rounds")) {
        expect((init?.headers as Record<string, string>).Cookie).toBe("TabroomToken=t")
        return reply(
          JSON.stringify([
            { id: 31, name: 1, Event: { id: 50, abbr: "OP" } },
            { id: 32, name: 2, Event: { id: 50, abbr: null } },
          ]),
        )
      }
      if (url.endsWith("/OP/1/results")) {
        return reply(JSON.stringify({ Sections: { s: { Entries: { a: { code: "Gov 31", side: 1, Ballots: { j: { winloss: "W" } } }, b: { code: "Opp 31", side: 2, Ballots: { j: { winloss: "L" } } } } } } }))
      }
      return reply("nope", 404)
    }) as unknown as typeof fetch
    const season = await fetchParliRoundsSeason({ fetchImpl, delayMs: 0, now: new Date("2026-11-20T00:00:00Z"), only: ["3"], cookie: "TabroomToken=t" })
    expect(season.results).toBe("ballots")
    const rounds = season.tournaments[0]!.events[0]!.rounds
    expect(rounds.map((r) => r.pairings[0]!.winner)).toEqual(["gov", undefined, undefined])
    expect(vi.mocked(fetchImpl).mock.calls.some(([u]) => String(u).includes("/results") && !String(u).includes("/OP/1/"))).toBe(false)
  })

  it("does not retry a non-retryable status and wraps a final login error", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes("calendar.mhtml")) return reply(CALENDAR)
      return reply("forbidden", 403)
    }) as unknown as typeof fetch
    const season = await fetchParliRoundsSeason({ fetchImpl, delayMs: 0, now: new Date("2026-11-20T00:00:00Z"), only: ["3"] })
    expect(season.skipped[0]!.reason).toBe(`unreadable: HTTP 403 for ${postingsIndexUrl("3")}`)
    expect(vi.mocked(fetchImpl).mock.calls.filter(([u]) => String(u) === postingsIndexUrl("3"))).toHaveLength(1)
  })
})
