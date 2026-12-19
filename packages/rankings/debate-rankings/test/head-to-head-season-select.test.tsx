// @vitest-environment jsdom
/**
 * @fileoverview The "Who debated whom" card's season select and "Color by"
 * mode: the current season by default (drawn as before), any of the ten
 * seasons before it from its synced file, a clear empty state for a season
 * with no rounds, and nodes colored by their school's state with an Unknown
 * gray, kept across a season switch.
 */

import { createElement } from "react"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

const m = vi.hoisted(() => ({ loadRounds: vi.fn() }))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
}))
vi.mock("../src/leaderboard/network/loadHeadToHeadRounds", () => ({ loadHeadToHeadRounds: m.loadRounds }))
vi.mock("../src/rating-offset", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/rating-offset")>()),
  loadCsvRankingDataset: vi.fn(async () => {
    throw new Error("no CSV in tests")
  }),
}))

import { HeadToHeadNetworkChart, HeadToHeadNetworkSection, NETWORK_COLORS } from "../src/leaderboard/network/HeadToHeadNetworkChart"
import { buildHeadToHeadNetwork, entryKey, type HeadToHeadRound } from "../src/leaderboard/network/headToHeadNetwork"
import { RESULT, SeasonFileBuilder, type HeadToHeadSeasonFile } from "../src/leaderboard/network/headToHeadSeasons"
import { colorByState, STATE_PALETTE, UNKNOWN_STATE_COLOR } from "../src/leaderboard/network/networkStateColors"
import type { RankingEntry } from "../src/types"
import { click, flush, mount, type Mounted } from "./helpers/mount"

function entry(rank: number, school: string, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 90 - rank,
    deviation: 0,
    matches: 10,
    rating: 90 - rank,
    hash: `${school}|${name}`,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
  }
}

/** This season's page: 14 teams, each debating the next, enough for the current graph to draw from the page. */
const CURRENT = Array.from({ length: 14 }, (_, i) => entry(i + 1, `School ${i + 1}`, `A${i} & B${i}`))
const CURRENT_ROUNDS: HeadToHeadRound[] = CURRENT.slice(1).map((e, i) => {
  const aff = entryKey(CURRENT[i].school, CURRENT[i].name)
  return { aff, neg: entryKey(e.school, e.name), winner: aff, tournament: "greenhill", elim: false, roundId: String(100000 + i), roundLabel: "Round 1" }
})

function seasonFile(season: number, empty = false): HeadToHeadSeasonFile {
  const b = new SeasonFileBuilder()
  b.team("a", ["Greenhill", "Ma & Ng", 1, 95, "TX"])
  b.team("b", ["Harker", "Lee & Wu", 2, 93, "CA"])
  b.team("c", ["Nowhere Prep Academy", "Roe & Poe", 14, 80, ""])
  if (!empty) {
    b.pairing(["36156", "Tournament of Champions"], { label: "Finals", elim: true, roundId: "2001" }, "a", "b", RESULT.aff)
    b.pairing(["36156", "Tournament of Champions"], { label: "Round 2", elim: false, roundId: "2002" }, "a", "c", RESULT.unknown)
  }
  return b.build({
    format: "pf",
    season,
    fetchedAt: "2026-11-29T00:00:00.000Z",
    results: "mixed",
    rankedBy: "Extinction.GG Elo",
    sources: ["test"],
    coverage: { tournaments: 40, synced: empty ? 0 : 1, loginRequired: empty ? 38 : 0, empty: 2, pairingsRead: 0 },
  })
}

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
  m.loadRounds.mockReset()
})

const settle = () => flush(() => new Promise((resolve) => setTimeout(resolve, 20)))

async function pickSeason(root: HTMLElement, season: number) {
  const select = root.querySelector('[data-testid="h2h-season-select"]') as HTMLSelectElement
  await flush(() => {
    select.value = String(season)
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await settle()
}

const graphLabel = (root: HTMLElement) => root.querySelector("svg[role=img]")?.getAttribute("aria-label") ?? null
const bands = (root: HTMLElement) => [...root.querySelectorAll('[aria-label="Rank bands"] button[aria-pressed]')].map((b) => b.textContent)

describe("HeadToHeadNetworkSection season select", () => {
  async function renderSection(loadSeason: (format: string, season: number) => Promise<HeadToHeadSeasonFile | null>) {
    m.loadRounds.mockResolvedValue(CURRENT_ROUNDS)
    view = await mount(
      <HeadToHeadNetworkSection datasetId="hspf" entries={CURRENT} formatLabel="PF" currentSeason={2027} loadSeason={loadSeason as never} />,
    )
    await settle()
    return view.container
  }

  it("defaults to the current season, drawn from this season's rounds as before", async () => {
    const loadSeason = vi.fn(async () => null)
    const root = await renderSection(loadSeason)
    const select = root.querySelector('[data-testid="h2h-season-select"]') as HTMLSelectElement
    expect(select.value).toBe("2027")
    const options = [...select.options].map((o) => o.value)
    expect(options).toHaveLength(11)
    expect(options[0]).toBe("2027")
    expect(options.at(-1)).toBe("2017")
    expect(select.options[0].textContent).toBe("2026-27 (current)")
    expect(graphLabel(root)).toBe("Network of 14 PF entries and 13 head-to-head pairings")
    expect(bands(root)).toEqual(["Top 1010", "11–254"])
    expect(loadSeason).not.toHaveBeenCalled()
    expect(m.loadRounds).toHaveBeenCalledWith("hspf")
  })

  it("switches to a past season's synced file with its own Top 10 and 11–25 bands, and back", async () => {
    const loadSeason = vi.fn(async (_format: string, season: number) => seasonFile(season))
    const root = await renderSection(loadSeason)
    await pickSeason(root, 2024)
    expect(loadSeason).toHaveBeenCalledWith("pf", 2024)
    expect(graphLabel(root)).toBe("Network of 3 Public Forum entries and 2 head-to-head pairings")
    expect(bands(root)).toEqual(["Top 102", "11–251"])
    expect(root.querySelector('[data-testid="h2h-season-note"]')?.textContent).toContain("Top 3 2023-24 entries that met (ranked by Extinction.GG Elo), from 2 pairings at 1 tournaments")
    expect(root.querySelector('[data-testid="h2h-season-note"]')?.textContent).toContain("1 have a known result")
    await pickSeason(root, 2027)
    expect(graphLabel(root)).toBe("Network of 14 PF entries and 13 head-to-head pairings")
  })

  it("shows a clear empty state, with the select, for a season without data", async () => {
    const loadSeason = vi.fn(async (_format: string, season: number) => (season === 2020 ? seasonFile(2020, true) : null))
    const root = await renderSection(loadSeason)
    await pickSeason(root, 2019)
    expect(graphLabel(root)).toBeNull()
    expect(root.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toBe(
      "No head-to-head rounds have been synced for Public Forum 2018-19 yet.",
    )
    expect(root.querySelector('[data-testid="h2h-season-select"]')).not.toBeNull()
    await pickSeason(root, 2020)
    expect(root.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toContain(
      "38 of the 40 tournaments checked show their pairings only to a signed-in Tabroom session",
    )
  })

  it("keeps Color by: State across a season switch, with Unknown in gray", async () => {
    const root = await renderSection(async (_format, season) => seasonFile(season))
    await pickSeason(root, 2024)
    const stateButton = [...root.querySelectorAll('[aria-label="Color by"] button')].find((b) => b.textContent === "State")!
    await click(stateButton)
    // The school lookup loads on first use.
    for (let i = 0; i < 100 && !root.querySelector('[data-testid="h2h-state-legend"]'); i++) await settle()
    const legend = () => [...root.querySelectorAll('[data-testid="h2h-state-legend"] li')].map((li) => li.textContent)
    expect(legend()).toEqual(["CA1", "TX1", "Unknown1"])
    const fills = [...root.querySelectorAll("svg circle")].map((c) => c.getAttribute("fill"))
    expect(fills).toContain(UNKNOWN_STATE_COLOR)
    expect(fills).not.toContain(NETWORK_COLORS[0])
    await pickSeason(root, 2025)
    expect(root.querySelector('[aria-label="Color by"] button[aria-pressed="true"]')?.textContent).toBe("State")
    expect(legend()).toEqual(["CA1", "TX1", "Unknown1"])
  })
})

describe("Color by", () => {
  const ENTRIES = [entry(1, "Greenhill", "Ma & Ng"), entry(2, "Harker", "Lee & Wu"), entry(12, "Mystery", "Roe & Poe"), entry(3, "Strake", "Ali & Bo")]
  const [A, B, C, D] = ENTRIES.map((e) => entryKey(e.school, e.name))
  const NETWORK = buildHeadToHeadNetwork(
    ENTRIES,
    [
      { aff: A, neg: B, winner: A, tournament: "toc", elim: false },
      { aff: A, neg: C, winner: C, tournament: "toc", elim: false },
      { aff: D, neg: B, winner: D, tournament: "toc", elim: false },
    ],
    { width: 400, height: 300, iterations: 20 },
  )
  const STATES: Record<string, string | null> = { Greenhill: "TX", Harker: "CA", Mystery: null, Strake: "TX" }

  it("defaults to rank colors with no state legend", async () => {
    view = await mount(<HeadToHeadNetworkChart network={NETWORK} formatLabel="PF" entryState={(e) => STATES[e.school]} />)
    const fills = [...view.container.querySelectorAll("svg circle")].map((c) => c.getAttribute("fill"))
    expect(fills.sort()).toEqual(NETWORK.nodes.map((n) => NETWORK_COLORS[n.category]).sort())
    expect(view.container.querySelector('[data-testid="h2h-state-legend"]')).toBeNull()
    expect(view.container.querySelector('[aria-label="Color by"] button[aria-pressed="true"]')?.textContent).toBe("Rank")
  })

  it("colors nodes by state, most common state first, Unknown gray and last", async () => {
    view = await mount(<HeadToHeadNetworkChart network={NETWORK} formatLabel="PF" entryState={(e) => STATES[e.school]} />)
    await click([...view.container.querySelectorAll('[aria-label="Color by"] button')].find((b) => b.textContent === "State")!)
    const legend = [...view.container.querySelectorAll('[data-testid="h2h-state-legend"] li')]
    expect(legend.map((li) => li.textContent)).toEqual(["TX2", "CA1", "Unknown1"])
    expect(legend[2].getAttribute("title")).toBe("No state on record for these schools")
    // With nothing focused, nodes are drawn in rank order.
    const circles = [...view.container.querySelectorAll("svg circle")]
    const fillOf = (school: string) => circles[NETWORK.nodes.findIndex((n) => n.entry.school === school)].getAttribute("fill")
    expect(fillOf("Greenhill")).toBe(STATE_PALETTE[0])
    expect(fillOf("Strake")).toBe(STATE_PALETTE[0])
    expect(fillOf("Harker")).toBe(STATE_PALETTE[1])
    expect(fillOf("Mystery")).toBe(UNKNOWN_STATE_COLOR)
    // The rank band filters still work in state mode.
    expect([...view.container.querySelectorAll('[aria-label="Rank bands"] button[aria-pressed]')].map((b) => b.textContent)).toEqual(["Top 103", "11–251"])
  })

  it("assigns palette colors by count and hashes states past the palette", () => {
    const states = [...Array.from({ length: 21 }, (_, i) => `S${String.fromCharCode(65 + i)}`), "SA", null]
    const { colors, legend } = colorByState(states)
    expect(legend[0]).toEqual({ state: "SA", color: STATE_PALETTE[0], count: 2 })
    expect(legend.at(-1)).toEqual({ state: null, color: UNKNOWN_STATE_COLOR, count: 1 })
    expect(colors.at(-1)).toBe(UNKNOWN_STATE_COLOR)
    expect(colors[20]).toMatch(/^hsl\(/)
    expect(colorByState([]).legend).toEqual([])
  })
})
