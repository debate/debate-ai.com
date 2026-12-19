import { describe, expect, it, vi } from "vite-plus/test"
import { debatersKey, fetchTocBidsSheet, matchTocBids, parseTocBidsSheet, schoolSimilarity, type TocBidTeam } from "../../src/sync/sync-toc-bids-sheet"

describe("parseTocBidsSheet edge cases", () => {
  it("falls back to the default column order without named Debaters/State headers and reads a tab-separated paste", () => {
    const text = "Bids\tTeam\nx\tBaltimore City HW\tHoard & Walter\tMD\tMAC\tGreenhill\n3\tShort"
    expect(parseTocBidsSheet(text)).toEqual([
      {
        bids: 2,
        team: "Baltimore City HW",
        school: "Baltimore City",
        code: "HW",
        debaters: "Hoard & Walter",
        state: "MD",
        tournaments: ["MAC", "Greenhill"],
      },
      {
        bids: 3,
        team: "Short",
        school: "Short",
        code: "",
        debaters: "",
        state: "",
        tournaments: [],
      },
    ])
  })

  it("reads a team that has tournaments but a missing Bids number, and an uppercase state", () => {
    const text = "Bids,Team,Debaters,State,T1,T2\n,Lexington RP,Roe & Poe,ma,MAC,Bronx\n"
    expect(parseTocBidsSheet(text)).toEqual([
      { bids: 2, team: "Lexington RP", school: "Lexington", code: "RP", debaters: "Roe & Poe", state: "MA", tournaments: ["MAC", "Bronx"] },
    ])
  })

  it("drops rows without a team or with no bids at all", () => {
    expect(parseTocBidsSheet("Bids,Team\n2,\n0,Zero ZZ\nn/a,Blank BB\n")).toEqual([])
  })
})

describe("fetchTocBidsSheet", () => {
  it("rejects a sheet with a header but no usable rows", async () => {
    const fetchImpl = vi.fn(async () => new Response("Bids,Team\n0,Nobody NN\n")) as unknown as typeof fetch
    await expect(fetchTocBidsSheet("https://docs.google.com/spreadsheets/d/e/X/pub?gid=0&single=true&output=csv", fetchImpl)).rejects.toThrow(
      "TOC bids sheet has no Bids/Team header or no rows",
    )
  })
})

describe("schoolSimilarity and debatersKey edge cases", () => {
  it("is zero when either school has no distinguishing words", () => {
    expect(schoolSimilarity("The High School", "Harker")).toBe(0)
    expect(schoolSimilarity("Harker", "School of the")).toBe(0)
  })

  it("normalizes accents, separators and an empty list", () => {
    expect(debatersKey("Núñez and Ortiz")).toBe("nunez|ortiz")
    expect(debatersKey("")).toBe("")
  })
})

describe("matchTocBids edge cases", () => {
  const team = (overrides: Partial<TocBidTeam>): TocBidTeam => ({
    bids: 1,
    team: "Greenhill MN",
    school: "Greenhill",
    code: "MN",
    debaters: "Ma & Ng",
    state: "TX",
    tournaments: [],
    ...overrides,
  })

  it("adds bid counts when two sheet rows hit one entry and neither lists tournaments", () => {
    const entries = [{ school: "Greenhill", name: "Ma & Ng", rank: 1 }]
    const matched = matchTocBids(entries as never, [team({ bids: 1 }), team({ bids: 2, school: "Greenhill School" })])
    expect([...matched.values()]).toEqual([expect.objectContaining({ bids: 3, tournaments: [] })])
  })

  it("merges listed tournaments without counting one twice", () => {
    const entries = [{ school: "Greenhill", name: "Ma & Ng", rank: 1 }]
    const matched = matchTocBids(entries as never, [team({ tournaments: ["MAC", "Bronx"], bids: 2 }), team({ tournaments: ["Bronx", "Glenbrooks"], bids: 2 })])
    const [only] = [...matched.values()]
    expect(only!.tournaments).toEqual(["MAC", "Bronx", "Glenbrooks"])
    expect(only!.bids).toBe(3)
  })

  it("ignores entries whose names carry no debaters", () => {
    expect(matchTocBids([{ school: "Greenhill", name: "", rank: 1 }] as never, [team({})]).size).toBe(0)
  })
})
