import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  NPDL_BASE_URL,
  discoverNpdlSheets,
  fetchNpdlSeason,
  npdlNamedSheetUrls,
  npdlSeasonFromSlug,
  npdlSheetUrls,
  parseNpdlCsv,
  parseNpdlHtmlTable,
  parseNpdlInlineTables,
  parseNpdlTable,
} from "../../src/sync/sync-npdl-rankings"

const SEASON = "2024-25"
const PAGE = `${NPDL_BASE_URL}/rankings-2024-25`
const TEAM_CSV = "Rank,Team,Region,Debater 1,Debater 2,Points\n1,Nueva,CA1,Asudani,Wee,55\n2,Carlmont,CA1,Cho,Lin,40\n"
const SCHOOL_CSV = "Rank,School,Region,Points\n1,Nueva,CA1,90\n"
const sheetPage = (team: string, school: string) =>
  `<h2 id="team-rankings">Team</h2><iframe src="https://docs.google.com/spreadsheets/d/e/${team}/pubhtml?gid=1&amp;single=true"></iframe>` +
  `<h2 id="school-rankings">School</h2><iframe src="https://docs.google.com/spreadsheets/d/e/${school}/pubhtml?gid=2&amp;single=true"></iframe>`

const reply = (body: string, status = 200) => new Response(body, { status })

type Route = string | number | Error | (() => Response)
function fakeFetch(routes: Record<string, Route | Route[]>) {
  const calls: string[] = []
  const impl = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    const key = Object.keys(routes).find((k) => url === k || url.startsWith(k))
    if (!key) return reply("missing", 404)
    const entry = routes[key]!
    const route = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]!) : entry
    if (route instanceof Error) throw route
    if (typeof route === "number") return reply("error", route)
    if (typeof route === "function") return route()
    return reply(route)
  }) as unknown as typeof fetch
  return { impl, calls }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("npdlSeasonFromSlug", () => {
  it("reads eight-digit, six-digit and hyphenated slugs and falls back for others", () => {
    expect(npdlSeasonFromSlug("/rankings-20242025")).toBe("2024-25")
    expect(npdlSeasonFromSlug("/rankings-202526")).toBe("2025-26")
    expect(npdlSeasonFromSlug("/rankings-2024-25")).toBe("2024-25")
    expect(npdlSeasonFromSlug("/rankings-2025")).toBe("2025")
    expect(npdlSeasonFromSlug("/rankings")).toBe("unknown")
  })
})

describe("sheet urls", () => {
  it("builds CSV and HTML links for published and private sheets and refuses ones without a tab", () => {
    expect(npdlSheetUrls("https://docs.google.com/spreadsheets/d/e/PUB123/pubhtml?gid=7&single=true")).toEqual({
      csvUrl: "https://docs.google.com/spreadsheets/d/e/PUB123/pub?gid=7&single=true&output=csv",
      fallbackUrl: "https://docs.google.com/spreadsheets/d/e/PUB123/pubhtml?gid=7&single=true&widget=true&headers=false",
    })
    expect(npdlSheetUrls("https://docs.google.com/spreadsheets/d/PRIV-1/pubhtml?amp;gid=3")).toEqual({
      csvUrl: "https://docs.google.com/spreadsheets/d/PRIV-1/gviz/tq?tqx=out:csv&gid=3",
      fallbackUrl: "https://docs.google.com/spreadsheets/d/PRIV-1/pubhtml?gid=3&single=true&widget=true&headers=false",
    })
    expect(npdlSheetUrls("https://docs.google.com/spreadsheets/d/PRIV-1/pubhtml")).toBeNull()
    expect(npdlSheetUrls("https://example.com/not-a-sheet?gid=1")).toBeNull()
  })

  it("builds named-sheet links with the name encoded", () => {
    expect(npdlNamedSheetUrls("ABC", "Team Ranks")).toEqual({
      csvUrl: "https://docs.google.com/spreadsheets/d/ABC/gviz/tq?tqx=out:csv&sheet=Team%20Ranks&headers=1",
      fallbackUrl: "https://docs.google.com/spreadsheets/d/ABC/gviz/tq?tqx=out:html&sheet=Team%20Ranks&headers=1",
    })
  })
})

describe("discoverNpdlSheets edge cases", () => {
  it("defaults an iframe above any heading to the team tab and skips iframes without a tab or repeats", () => {
    const html = `<iframe src="https://docs.google.com/spreadsheets/d/e/AAA/pubhtml?gid=1"></iframe>
<iframe src="https://docs.google.com/spreadsheets/d/e/AAA/pubhtml"></iframe>
<iframe src="https://docs.google.com/spreadsheets/d/e/AAA/pubhtml?gid=1&single=true"></iframe>
<h2 id="school-rankings"></h2>
<iframe src="https://docs.google.com/spreadsheets/d/e/BBB/pubhtml?gid=2"></iframe>`
    expect(discoverNpdlSheets(html).map((t) => [t.tab, t.csvUrl])).toEqual([
      ["team", "https://docs.google.com/spreadsheets/d/e/AAA/pub?gid=1&single=true&output=csv"],
      ["school", "https://docs.google.com/spreadsheets/d/e/BBB/pub?gid=2&single=true&output=csv"],
    ])
  })

  it("reads scripts that load a sheet by name, tagging school sheets and dropping incomplete or repeated ones", () => {
    const script = (id: string, name: string) => `<script>var spreadsheetId = "${id}"; var sheetName = '${name}';</script>`
    const html = [
      script("S1", "Team"),
      script("S1", "School Rankings"),
      script("S1", "Team"),
      `<script>var spreadsheetId = "S2";</script>`,
      `<script>var sheetName = "Orphan";</script>`,
      `<script>console.log("unrelated")</script>`,
    ].join("\n")
    expect(discoverNpdlSheets(html).map((t) => [t.tab, t.csvUrl])).toEqual([
      ["team", "https://docs.google.com/spreadsheets/d/S1/gviz/tq?tqx=out:csv&sheet=Team&headers=1"],
      ["school", "https://docs.google.com/spreadsheets/d/S1/gviz/tq?tqx=out:csv&sheet=School%20Rankings&headers=1"],
    ])
  })
})

describe("parseNpdlTable edge cases", () => {
  it("finds the header among title rows, notes rows missing points and counts unusable rows", () => {
    const result = parseNpdlTable([
      ["2025 NPDL Rankings"],
      ["#", "Team", "Area", "Speaker 1", "Speaker 2", "Score"],
      ["T-3", "Nueva", "CA1", "A", "B", "1,204.5"],
      ["4", "No points", "CA2", "", "", ""],
      ["", "", "", "", "", ""],
      ["Rankings update weekly"],
      ["5", "", "", "", "", "12"],
      ["6", "Solo", "", "", "", "-2.5"],
    ])
    expect(result.rows).toEqual([
      { rank: 3, school: "Nueva", region: "CA1", debater1: "A", debater2: "B", points: 1204.5 },
      { rank: 6, school: "Solo", region: null, debater1: null, debater2: null, points: -2.5 },
    ])
    expect(result.notes).toEqual(["4 No points CA2", "5 12"])
    expect(result.skipped).toBe(2)
  })

  it("only looks for the header in the first ten rows", () => {
    const filler = Array.from({ length: 10 }, () => ["title"])
    expect(() => parseNpdlTable([...filler, ["Rank", "School", "Points"]])).toThrow("no header row with Rank + School found")
  })

  it("strips a byte order mark and rows short of the mapped columns", () => {
    const result = parseNpdlCsv("\uFEFFRank,School,Points\n1,Nueva,50\n2\n")
    expect(result.rows).toEqual([{ rank: 1, school: "Nueva", region: null, debater1: null, debater2: null, points: 50 }])
    expect(result.notes).toEqual(["2"])
  })
})

describe("parseNpdlHtmlTable edge cases", () => {
  it("throws when the page has no table", () => {
    expect(() => parseNpdlHtmlTable("<p>sign in</p>")).toThrow("no <table> in fallback page")
  })

  it("keeps a first header cell that is not a row number", () => {
    const html = `<table><tr><th>Rank</th><th>School</th><th>Points</th></tr><tr><td>1</td><td>A &amp; B&nbsp;School</td><td>9</td></tr></table>`
    expect(parseNpdlHtmlTable(html).rows).toEqual([{ rank: 1, school: "A & B School", region: null, debater1: null, debater2: null, points: 9 }])
  })

  it("drops a numeric row-number cell and reads the rest", () => {
    const html = `<table><tr><th>1</th><td>Rank</td><td>School</td><td>Points</td></tr><tr><th>2</th><td>1</td><td>Nueva</td><td>9</td></tr></table>`
    expect(parseNpdlHtmlTable(html).rows[0]).toMatchObject({ rank: 1, school: "Nueva", points: 9 })
  })
})

describe("parseNpdlInlineTables edge cases", () => {
  it("skips tables without a ranking header or rows, and tells school tables from team tables", () => {
    const html = `<table><tr><td>menu</td></tr></table>
<table><tr><th>Rank</th><th>School</th><th>Points</th></tr></table>
<table><tr><th>Rank</th><th>School</th><th>Points</th></tr><tr><td>1</td><td>Nueva</td><td>9</td></tr></table>
<table><tr><th>Rank</th><th>Team</th><th>Debater 2</th><th>Points</th></tr><tr><td>1</td><td>Nueva</td><td>Wee</td><td>9</td></tr></table>`
    expect(parseNpdlInlineTables(html).map((t) => t.tab)).toEqual(["school", "team"])
  })

  it("is empty for a page without tables", () => {
    expect(parseNpdlInlineTables("<p>none</p>")).toEqual([])
  })
})

describe("fetchNpdlSeason edge cases", () => {
  it("rejects an unknown season before any request", async () => {
    const { impl } = fakeFetch({})
    await expect(fetchNpdlSeason("1999-00", { fetchImpl: impl })).rejects.toThrow("unknown NPDL season 1999-00")
    expect(impl).not.toHaveBeenCalled()
  })

  it("retries a busy page with growing pauses and then reads the sheets", async () => {
    vi.useFakeTimers()
    const { impl, calls } = fakeFetch({
      [PAGE]: [503, 429, sheetPage("T1", "S1")],
      "https://docs.google.com/spreadsheets/d/e/T1/pub?": TEAM_CSV,
      "https://docs.google.com/spreadsheets/d/e/S1/pub?": SCHOOL_CSV,
    })
    const log = vi.fn()
    const pending = fetchNpdlSeason(SEASON, { fetchImpl: impl, log })
    await vi.advanceTimersByTimeAsync(0)
    expect(calls).toEqual([PAGE])
    await vi.advanceTimersByTimeAsync(999)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(2000)
    const result = await pending
    expect(calls.filter((u) => u === PAGE)).toHaveLength(3)
    expect(result.teams).toHaveLength(2)
    expect(result.schools).toEqual([{ rank: 1, school: "Nueva", region: "CA1", debater1: null, debater2: null, points: 90 }])
    expect(result.pageUrl).toBe(PAGE)
    expect(log).toHaveBeenCalledWith(`  ${SEASON}/team (sheet): 2 rows (skipped 0)`)
  })

  it("stops at the retry limit with the last error, and does not retry a missing page", async () => {
    vi.useFakeTimers()
    const busy = fakeFetch({ [PAGE]: 500 })
    const failed = expect(fetchNpdlSeason(SEASON, { fetchImpl: busy.impl, retries: 2 })).rejects.toThrow(`HTTP 500 for ${PAGE}`)
    await vi.runAllTimersAsync()
    await failed
    expect(busy.calls).toHaveLength(2)

    const gone = fakeFetch({ [PAGE]: 404 })
    await expect(fetchNpdlSeason(SEASON, { fetchImpl: gone.impl })).rejects.toThrow(`HTTP 404 for ${PAGE}`)
    expect(gone.calls).toHaveLength(1)
  })

  it("never tries fewer than once and wraps non-Error failures", async () => {
    const odd = vi.fn(async () => {
      throw "dns failure"
    }) as unknown as typeof fetch
    await expect(fetchNpdlSeason(SEASON, { fetchImpl: odd, retries: 0 })).rejects.toThrow("dns failure")
    expect(odd).toHaveBeenCalledTimes(1)
  })

  it("passes the timeout to each request and uses the global fetch by default", async () => {
    const fetchMock = vi.fn(async () => reply(sheetPage("T1", "S1")))
    vi.stubGlobal("fetch", fetchMock)
    const spy = vi.spyOn(AbortSignal, "timeout")
    await expect(fetchNpdlSeason(SEASON, { timeoutMs: 1234, retries: 1 })).rejects.toThrow()
    expect(spy).toHaveBeenCalledWith(1234)
    spy.mockRestore()
    vi.unstubAllGlobals()
  })

  it("falls back to the HTML view when the CSV answers with a sign-in page and logs the reason", async () => {
    const html = `<table><tr><th>1</th><td>Rank</td><td>School</td><td>Points</td></tr><tr><th>2</th><td>1</td><td>Nueva</td><td>9</td></tr></table>`
    const { impl } = fakeFetch({
      [PAGE]: `<iframe src="https://docs.google.com/spreadsheets/d/e/T1/pubhtml?gid=1"></iframe>`,
      "https://docs.google.com/spreadsheets/d/e/T1/pub?": "<html>Sign in</html>",
      "https://docs.google.com/spreadsheets/d/e/T1/pubhtml?": html,
    })
    const log = vi.fn()
    const result = await fetchNpdlSeason(SEASON, { fetchImpl: impl, log })
    expect(result.teams).toHaveLength(1)
    expect(log).toHaveBeenCalledWith("  ! team csv failed (CSV export returned HTML); trying pubhtml")
  })

  it("fails when both a sheet's CSV and HTML view fail", async () => {
    const { impl } = fakeFetch({
      [PAGE]: `<iframe src="https://docs.google.com/spreadsheets/d/e/T1/pubhtml?gid=1"></iframe>`,
      "https://docs.google.com/spreadsheets/d/e/T1/pub?": 404,
      "https://docs.google.com/spreadsheets/d/e/T1/pubhtml?": 404,
    })
    await expect(fetchNpdlSeason(SEASON, { fetchImpl: impl })).rejects.toThrow(/HTTP 404 for .*pubhtml/)
  })

  it("fails when the page has neither tables nor sheets", async () => {
    const { impl } = fakeFetch({ [PAGE]: "<p>coming soon</p>" })
    await expect(fetchNpdlSeason(SEASON, { fetchImpl: impl })).rejects.toThrow(`no ranking tables or sheets on ${PAGE}`)
  })

  it("fails when the sheets hold a header but no ranked rows", async () => {
    const { impl } = fakeFetch({
      [PAGE]: `<iframe src="https://docs.google.com/spreadsheets/d/e/T1/pubhtml?gid=1"></iframe>`,
      "https://docs.google.com/spreadsheets/d/e/T1/pub?": "Rank,Team,Points\n",
    })
    await expect(fetchNpdlSeason(SEASON, { fetchImpl: impl })).rejects.toThrow(`no ranked rows on ${PAGE}`)
  })

  it("keeps the first of two team tables and skips a sheet for a tab the page already filled", async () => {
    const inline =
      `<table><tr><th>Rank</th><th>Team</th><th>Debater 1</th><th>Points</th></tr><tr><td>1</td><td>First</td><td>A</td><td>9</td></tr></table>` +
      `<table><tr><th>Rank</th><th>Team</th><th>Debater 1</th><th>Points</th></tr><tr><td>1</td><td>Second</td><td>B</td><td>8</td></tr></table>`
    const { impl, calls } = fakeFetch({
      [PAGE]: inline + sheetPage("T1", "S1"),
      "https://docs.google.com/spreadsheets/d/e/S1/pub?": SCHOOL_CSV,
    })
    const result = await fetchNpdlSeason(SEASON, { fetchImpl: impl })
    expect(result.teams.map((r) => r.school)).toEqual(["First"])
    expect(result.schools).toHaveLength(1)
    expect(calls.some((u) => u.includes("/T1/"))).toBe(false)
  })
})
