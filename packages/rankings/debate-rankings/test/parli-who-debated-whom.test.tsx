// @vitest-environment jsdom
/**
 * @fileoverview The Parli tab's "Who debated whom" graph: the shared network
 * chart fed from the synced Tabroom pairings, with unknown results kept
 * unknown.
 */

import { createElement } from "react"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}))

import { ParliWhoDebatedWhom } from "../src/leaderboard/network/ParliWhoDebatedWhom"
import { buildParliNetwork } from "../src/leaderboard/network/parliHeadToHead"
import { nodeOpponents } from "../src/leaderboard/network/headToHeadNetwork"
import { RESULT, SeasonFileBuilder, type HeadToHeadSeasonFile } from "../src/leaderboard/network/headToHeadSeasons"
import type { ParliRoundsSeason } from "../src/sync/parli-tabroom-rounds"
import type { NpdlSeasonRankings } from "../src/sync/sync-npdl-rankings"
import { flush, mount, type Mounted } from "./helpers/mount"

const rankings: NpdlSeasonRankings = {
  season: "2026-27",
  pageUrl: "https://www.parliamentarydebate.org/rankings-2026-27",
  fetchedAt: "2026-11-26T06:00:00.000Z",
  teams: [
    { rank: 1, school: "Carlmont", region: "CA1", debater1: "Chien", debater2: "Suto", points: 60 },
    { rank: 2, school: "Nueva", region: "CA1", debater1: "Asudani", debater2: "Wee", points: 55 },
    { rank: 3, school: "Piedmont", region: "CA1", debater1: "Nobody", debater2: "Played", points: 50 },
  ],
  schools: [],
}

const rounds: ParliRoundsSeason = {
  season: "2026-27",
  circuitId: 179,
  fetchedAt: "2026-11-27T00:00:00.000Z",
  results: "public",
  skipped: [],
  tournaments: [
    {
      id: "39001",
      name: "Cal Parli Invitational",
      start: "2026-11-14",
      end: "2026-11-15",
      location: "Berkeley, CA",
      events: [
        {
          id: "5001",
          name: "Open Parli",
          rounds: [
            { id: "7001", label: "Round 1", elim: false, pairings: [{ gov: "Carlmont SC", opp: "Nueva AW", judges: ["Zach Berg"] }] },
            { id: "7002", label: "Round 2", elim: false, pairings: [{ gov: "Nueva AW", opp: "Carlmont SC", judges: ["Ann Li"] }, { gov: "Carlmont SC", opp: "Unranked XY", judges: [] }] },
            { id: "7003", label: "Semis", elim: true, pairings: [{ gov: "Nueva AW", opp: "Carlmont SC", judges: ["Sam Cho"], winner: "gov", resultSource: "advancement" }] },
          ],
        },
      ],
    },
  ],
}

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
})

const settle = () => flush(() => new Promise((resolve) => setTimeout(resolve, 10)))

describe("buildParliNetwork", () => {
  it("links the teams that met and keeps only the elim result, marked inferred", () => {
    const { network, pairings, known, tournaments } = buildParliNetwork(rankings.teams, rounds)
    expect(network.nodes.map((n) => n.entry.rank)).toEqual([1, 2])
    expect(network.nodes[0].entry).toMatchObject({ school: "Carlmont", name: "Chien & Suto", adjustedRating: 60 })
    expect({ pairings, known, tournaments }).toEqual({ pairings: 3, known: 1, tournaments: 1 })
    // Nueva won the one known round; the other two stay unknown, and nothing is counted for them.
    expect(network.links).toMatchObject([{ source: 0, target: 1, rounds: 3, sourceWins: 0, targetWins: 1, unknown: 2, elims: 1 }])
    const meetings = network.links[0].meetings
    expect(meetings.map((m) => m.sourceWon)).toEqual([null, null, false])
    expect(meetings.map((m) => m.inferred)).toEqual([undefined, undefined, true])
    expect(meetings[0]).toMatchObject({
      tournamentName: "Cal Parli Invitational",
      roundLabel: "Round 1",
      url: "https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=39001&round_id=7001",
    })
    expect(nodeOpponents(network, 0)[0]).toMatchObject({ wins: 0, losses: 1, unknown: 2 })
  })

  it("draws no nodes when no ranked pair met", () => {
    expect(buildParliNetwork(rankings.teams.slice(1), rounds).network.nodes).toHaveLength(0)
    expect(buildParliNetwork(rankings.teams, { ...rounds, tournaments: [] }).network.nodes).toHaveLength(0)
  })

  it("keeps a ballot result as known and not inferred", () => {
    const withBallots: ParliRoundsSeason = {
      ...rounds,
      results: "ballots",
      tournaments: [
        {
          ...rounds.tournaments[0],
          events: [
            {
              id: "5001",
              name: "Open Parli",
              rounds: [{ id: "7001", label: "Round 1", elim: false, pairings: [{ gov: "Carlmont SC", opp: "Nueva AW", judges: [], winner: "gov", votes: "3-0", resultSource: "ballots" }] }],
            },
          ],
        },
      ],
    }
    const { network } = buildParliNetwork(rankings.teams, withBallots)
    expect(network.links[0]).toMatchObject({ sourceWins: 1, targetWins: 0, unknown: 0 })
    expect(network.links[0].meetings[0].inferred).toBeUndefined()
  })
})

describe("ParliWhoDebatedWhom", () => {
  it("draws the graph and no record sheets", async () => {
    view = await mount(<ParliWhoDebatedWhom rankings={rankings} loadRounds={async () => rounds} />)
    await settle()
    const root = view.container
    expect(root.querySelector('[data-testid="h2h-network"]')).not.toBeNull()
    expect(root.textContent).not.toContain("Who debated whom")
    expect(root.querySelector("svg[role=img]")?.getAttribute("aria-label")).toBe("Network of 2 HS Parli entries and 1 head-to-head pairings")
    expect(root.querySelector('[data-testid="parli-graph-note"]')?.textContent).toContain("only 1 of them have a known result")
    expect(root.querySelector("#parli-sheets-title")).toBeNull()
    expect(root.textContent).not.toContain("Record sheets")
    expect(root.querySelector('[data-testid="parli-record-sheets"]')).toBeNull()
    expect(root.querySelectorAll("section")).toHaveLength(1)
  })

  it("shows unknown results as unknown on a pinned node", async () => {
    view = await mount(<ParliWhoDebatedWhom rankings={rankings} loadRounds={async () => rounds} />)
    await settle()
    const node = view.container.querySelector("svg g.cursor-pointer") as SVGGElement
    await flush(() => void node.dispatchEvent(new MouseEvent("click", { bubbles: true })))
    const card = view.container.querySelector("div.absolute.left-2")!
    expect(card.textContent).toContain("points")
    expect(card.textContent).toContain("0–1")
    expect(card.textContent).toContain("+2 unknown")
    expect(card.textContent).toMatch(/Round 1 \?/)
    expect(card.textContent).toMatch(/Semis L\*/)
    expect(card.querySelector("a[href='/@carlmont-chien-suto']")?.textContent).toBe("Carlmont")
    // Rounds are not linked out to Tabroom.
    expect(card.querySelector("a[href*='tourn_id=39001&round_id=7003']")).toBeNull()
  })

  it("shows the empty state when no pair met", async () => {
    view = await mount(<ParliWhoDebatedWhom rankings={{ ...rankings, teams: rankings.teams.slice(1) }} loadRounds={async () => rounds} />)
    await settle()
    expect(view.container.querySelector("svg[role=img]")).toBeNull()
    expect(view.container.querySelector('[data-testid="h2h-network"]')).not.toBeNull()
    expect(view.container.textContent).not.toContain("Who debated whom")
    expect(view.container.querySelector("#parli-sheets-title")).toBeNull()
    expect(view.container.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toContain("No Tabroom rounds")
  })

  it("shows the empty state, with no graph, while loading and when the season has no rounds", async () => {
    view = await mount(<ParliWhoDebatedWhom rankings={undefined} loadRounds={async () => rounds} />)
    expect(view.container.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toContain("Loading")
    await view.rerender(<ParliWhoDebatedWhom rankings={rankings} loadRounds={async () => null} />)
    await settle()
    expect(view.container.querySelector("svg[role=img]")).toBeNull()
    expect(view.container.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toContain("No Tabroom rounds")
  })

  it("offers the ten seasons before, drawing a picked one from the synced history", async () => {
    const loadSeason = vi.fn(async (_format: string, season: number): Promise<HeadToHeadSeasonFile | null> => {
      if (season !== 2025) return null
      const b = new SeasonFileBuilder()
      b.team("a", ["Dalton", "Gordon & Langdon", 1, 86.7, "NY"])
      b.team("b", ["Nueva", "Patel & Ramanathan", 2, 80, "CA"])
      b.pairing(["33000", "Cal Parli 2024"], { label: "Finals", elim: true, roundId: "8001" }, "a", "b", RESULT.affInferred)
      return b.build({ format: "parli", season, fetchedAt: "", results: "public", rankedBy: "NPDL points", sources: [], coverage: { tournaments: 1, synced: 1, loginRequired: 0, empty: 0, pairingsRead: 1 } })
    })
    view = await mount(<ParliWhoDebatedWhom rankings={rankings} loadRounds={async () => rounds} loadSeason={loadSeason as never} currentSeason={2027} />)
    await settle()
    const select = view.container.querySelector('[data-testid="h2h-season-select"]') as HTMLSelectElement
    expect(select.value).toBe("2027")
    expect([...select.options].map((o) => o.value)).toEqual(["2027", "2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2018", "2017"])
    await flush(() => {
      select.value = "2025"
      select.dispatchEvent(new Event("change", { bubbles: true }))
    })
    await settle()
    expect(loadSeason).toHaveBeenCalledWith("parli", 2025)
    expect(view.container.querySelector("svg[role=img]")?.getAttribute("aria-label")).toBe("Network of 2 HS Parli entries and 1 head-to-head pairings")
    expect(view.container.querySelector('[data-testid="h2h-season-note"]')?.textContent).toContain("ranked by NPDL points")
    expect(view.container.querySelector('[data-testid="parli-record-sheets"]')).toBeNull()
    const pick = async (value: string) => {
      const s = view!.container.querySelector('[data-testid="h2h-season-select"]') as HTMLSelectElement
      await flush(() => {
        s.value = value
        s.dispatchEvent(new Event("change", { bubbles: true }))
      })
      await settle()
    }
    await pick("2018")
    expect(view.container.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toBe("No head-to-head rounds have been synced for HS Parli 2017-18 yet.")
    await pick("2027")
    expect(view.container.querySelector('[data-testid="parli-graph-note"]')).not.toBeNull()
  })

  it("loads each season's rounds once", async () => {
    const loadRounds = vi.fn(async () => rounds)
    view = await mount(<ParliWhoDebatedWhom rankings={rankings} loadRounds={loadRounds} />)
    await settle()
    expect(loadRounds).toHaveBeenCalledTimes(1)
  })
})
