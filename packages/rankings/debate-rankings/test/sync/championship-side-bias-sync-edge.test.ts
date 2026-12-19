import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  TabroomAuthRequiredError,
  collectChampionshipRounds,
  isElimRound,
  parseRoundResults,
  pickChampionshipEvents,
  syncChampionshipSideBias,
  type TabroomEventInfo,
} from "../../src/sync/championship-side-bias-sync"

const API = "https://api.tabroom.com/v1"
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

type Handler = (path: string) => Response | Promise<Response>
const fetcherFor = (handler: Handler) =>
  vi.fn(async (input: string, _init?: RequestInit) => handler(input.slice(API.length)))

const ballots = (...marks: ("W" | "L" | null)[]) => Object.fromEntries(marks.map((winloss, i) => [String(i + 1), { winloss }]))

const PF_EVENT = { id: 9, name: "Public Forum Gold", abbr: "PF-G", type: "debate" }

afterEach(() => {
  vi.useRealTimers()
})

describe("pickChampionshipEvents fallbacks", () => {
  const event = (id: number, name: string, abbr: string, type = "debate"): TabroomEventInfo => ({ id, name, abbr, type })

  it("falls back to second-tier events when a format has nothing else", () => {
    expect(pickChampionshipEvents("pf", [event(1, "Public Forum Silver", "PF-S"), event(2, "Congress", "CD", "congress")]).map((e) => e.id)).toEqual([1])
  })

  it("returns nothing when no event matches the format", () => {
    expect(pickChampionshipEvents("ld", [event(1, "Policy", "CX")])).toEqual([])
    expect(pickChampionshipEvents("college", [event(1, "Congress", "CD", "congress")])).toEqual([])
  })
})

describe("isElimRound", () => {
  it("is true for elim and final rounds only", () => {
    expect(isElimRound({ type: "elim" })).toBe(true)
    expect(isElimRound({ type: "final" })).toBe(true)
    expect(isElimRound({ type: "prelim" })).toBe(false)
    expect(isElimRound({ type: null })).toBe(false)
  })
})

describe("parseRoundResults edge cases", () => {
  it("returns nothing for a page without sections or sections without entries", () => {
    expect(parseRoundResults({}, false)).toEqual([])
    expect(parseRoundResults({ Sections: { a: {}, b: { Entries: {} } } }, true)).toEqual([])
  })

  it("skips sections that are not exactly two entries or lack a side", () => {
    const entry = (side: number | null, marks: ("W" | "L")[]) => ({ side, Ballots: ballots(...marks) })
    expect(
      parseRoundResults(
        {
          Sections: {
            three: { Entries: { a: entry(1, ["W"]), b: entry(2, ["L"]), c: entry(1, ["L"]) } },
            noNeg: { Entries: { a: entry(1, ["W"]), b: entry(null, ["L"]) } },
            noAff: { Entries: { a: entry(2, ["W"]), b: entry(3 as number, ["L"]) } },
          },
        },
        false,
      ),
    ).toEqual([])
  })

  it("skips sections with no judges or ballots at all", () => {
    expect(parseRoundResults({ Sections: { a: { Entries: { x: { side: 1 }, y: { side: 2 } } } } }, false)).toEqual([])
  })

  it("takes the judges from the ballots when the section lists none, and ignores null marks", () => {
    const page = {
      Sections: {
        fromBallots: { Entries: { x: { side: 1, Ballots: ballots("W", "W") }, y: { side: 2, Ballots: ballots("L", "L") } } },
        affOnly: { Entries: { x: { side: 1, Ballots: ballots("W") }, y: { side: 2 } } },
        nullMarks: { Entries: { x: { side: 1, Ballots: ballots(null) }, y: { side: 2, Ballots: ballots(null) } } },
        bothWin: { Entries: { x: { side: 1, Ballots: ballots("W") }, y: { side: 2, Ballots: ballots("W") } } },
      },
    }
    expect(parseRoundResults(page, true)).toEqual([
      { winner: "aff", elim: true },
      { winner: "aff", elim: true },
    ])
  })
})

describe("collectChampionshipRounds edge cases", () => {
  it("is empty for a tournament that is not found or has no matching event", async () => {
    const missing = fetcherFor(() => json({}, 404))
    expect(await collectChampionshipRounds(missing, 1, "pf")).toEqual([])
    const noEvents = fetcherFor(() => json({}))
    expect(await collectChampionshipRounds(noEvents, 1, "pf")).toEqual([])
    const wrongFormat = fetcherFor(() => json({ Events: [{ id: 1, name: "Policy", abbr: "CX", type: "debate" }] }))
    expect(await collectChampionshipRounds(wrongFormat, 1, "pf")).toEqual([])
    expect(wrongFormat).toHaveBeenCalledTimes(1)
  })

  it("is empty when the rounds list is missing and skips rounds whose results are missing", async () => {
    const noRounds = fetcherFor((path) => (path.endsWith("/invite") ? json({ Events: [PF_EVENT] }) : json({}, 404)))
    expect(await collectChampionshipRounds(noRounds, 1, "pf")).toEqual([])

    const results = {
      Sections: { s: { Entries: { a: { side: 1, Ballots: ballots("W") }, b: { side: 2, Ballots: ballots("L") } } } },
    }
    const fetcher = fetcherFor((path) => {
      if (path.endsWith("/invite")) return json({ Events: [PF_EVENT] })
      if (path.endsWith("/rounds")) {
        return json([
          { id: 1, type: "prelim", name: 1, Event: { abbr: "PF-G" } },
          { id: 2, type: "prelim", name: 2, Event: { id: 9 } },
          { id: 3, type: "prelim", name: 3, Event: null },
        ])
      }
      if (path.endsWith("/PF-G/1/results")) return json(results)
      return json({}, 404)
    })
    expect(await collectChampionshipRounds(fetcher, 1, "pf")).toEqual([{ winner: "aff", elim: false }])
    expect(fetcher.mock.calls.map((c) => c[0]).filter((u) => u.endsWith("/results"))).toEqual([
      `${API}/pages/invite/1/PF-G/1/results`,
      `${API}/pages/invite/1/PF-G/2/results`,
    ])
  })

  it("url-encodes the event abbreviation and sends the JSON accept header with a timeout", async () => {
    const fetcher = fetcherFor((path) => {
      if (path.endsWith("/invite")) return json({ Events: [{ id: 9, name: "Public Forum", abbr: "PF/Open", type: "debate" }] })
      if (path.endsWith("/rounds")) return json([{ id: 1, type: "prelim", name: 4, Event: { id: 9 } }])
      return json({ Sections: {} })
    })
    await collectChampionshipRounds(fetcher, 77, "pf")
    const [url, init] = fetcher.mock.calls.at(-1)!
    expect(url).toBe(`${API}/pages/invite/77/PF%2FOpen/4/results`)
    expect(init).toMatchObject({ headers: { accept: "application/json" } })
    expect(init!.signal).toBeInstanceOf(AbortSignal)
  })

  it("turns other HTTP failures into errors and forbids reading 403 as empty", async () => {
    await expect(collectChampionshipRounds(fetcherFor(() => json({}, 500)), 5, "pf")).rejects.toThrow("Tabroom returned 500 for /rest/tourns/5/invite")
    const forbidden = collectChampionshipRounds(fetcherFor(() => json({}, 403)), 5, "pf")
    await expect(forbidden).rejects.toBeInstanceOf(TabroomAuthRequiredError)
    await expect(forbidden).rejects.toMatchObject({ status: 403, name: "TabroomAuthRequiredError" })
  })
})

describe("syncChampionshipSideBias edge cases", () => {
  it("reports a season with no decided rounds and keeps its stored row", async () => {
    const progress: string[] = []
    const stored = { format: "pf" as const, year: 2026, tabroomId: 36156, rounds: 9, affWins: 4, elimRounds: 1, elimAffWins: 1 }
    const result = await syncChampionshipSideBias({
      fetcher: fetcherFor(() => json({}, 404)),
      formats: ["pf"],
      years: [2026],
      existing: { generatedAt: null, records: [stored] },
      now: () => new Date("2026-01-01T00:00:00Z"),
      onProgress: (m) => progress.push(m),
    })
    expect(progress).toEqual(["pf 2026: no decided rounds (tourn 36156)"])
    expect(result.records).toEqual([stored])
  })

  it("reports a failing season and continues with the next", async () => {
    const progress: string[] = []
    const results = { Sections: { s: { Entries: { a: { side: 1, Ballots: ballots("W") }, b: { side: 2, Ballots: ballots("L") } } } } }
    const fetcher = fetcherFor((path) => {
      if (path.includes("/36156/")) throw new Error("connection reset")
      if (path.includes("/34644/") && path.endsWith("/invite")) return json({ Events: [PF_EVENT] })
      if (path.endsWith("/rounds")) return json([{ id: 1, type: "final", name: 1, Event: { id: 9 } }])
      if (path.endsWith("/results")) return json(results)
      return json({}, 404)
    })
    const result = await syncChampionshipSideBias({ fetcher, formats: ["pf"], years: [2026, 2025], onProgress: (m) => progress.push(m) })
    expect(progress).toEqual(["pf 2026: failed — connection reset", "pf 2025: 1 rounds"])
    expect(result.records).toEqual([{ format: "pf", year: 2025, tabroomId: 34644, rounds: 1, affWins: 1, elimRounds: 1, elimAffWins: 1 }])
  })

  it("stringifies a non-Error failure and works without a progress callback or existing rows", async () => {
    vi.useFakeTimers({ now: new Date("2027-02-03T04:05:06Z") })
    const progress: string[] = []
    const failing = fetcherFor(() => {
      throw "boom"
    })
    await syncChampionshipSideBias({ fetcher: failing, formats: ["ld"], years: [2026], onProgress: (m) => progress.push(m) })
    expect(progress).toEqual(["ld 2026: failed — boom"])

    const result = await syncChampionshipSideBias({ fetcher: failing, formats: ["ld"], years: [2026] })
    expect(result).toEqual({ generatedAt: "2027-02-03T04:05:06.000Z", records: [] })
  })

  it("sorts rows by format and year", async () => {
    const results = { Sections: { s: { Entries: { a: { side: 1, Ballots: ballots("L") }, b: { side: 2, Ballots: ballots("W") } } } } }
    const fetcher = fetcherFor((path) => {
      if (path.endsWith("/invite")) return json({ Events: [{ id: 1, name: "Public Forum", abbr: "PF", type: "debate" }] })
      if (path.endsWith("/rounds")) return json([{ id: 1, type: "prelim", name: 1, Event: { id: 1 } }])
      return json(results)
    })
    const result = await syncChampionshipSideBias({ fetcher, formats: ["pf", "college"], years: [2026, 2025] })
    expect(result.records.map((r) => `${r.format}${r.year}`)).toEqual(["college2025", "college2026", "pf2025", "pf2026"])
  })
})
