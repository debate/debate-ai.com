import { describe, expect, it } from "vite-plus/test"
import {
  buildHeadToHeadNetwork,
  layoutNetwork,
  parseTournamentEntries,
  parseTournamentRounds,
  type HeadToHeadRound,
  type NetworkLink,
  type NetworkNode,
} from "../src/leaderboard/network/headToHeadNetwork"
import type { RankingEntry } from "../src/types"

const entry = (rank: number, school: string, name: string): RankingEntry => ({
  rank,
  school,
  name,
  adjustedRating: 2000 - rank,
  deviation: 50,
  matches: 10,
  rating: 2100 - rank,
  hash: `${school}${name}`,
  affWinRate: null,
  negWinRate: null,
  affElimWinRate: null,
  negElimWinRate: null,
})

const node = (id: string): NetworkNode => ({ id, entry: entry(1, id, id), category: 0, neighbors: [], rounds: 0, x: 0, y: 0 })

describe("parseTournamentEntries", () => {
  it("is empty without a header or without the Institution, Entry and Code columns", () => {
    expect(parseTournamentEntries("")).toEqual([])
    expect(parseTournamentEntries("Institution,Entry\nEmory,Young & Gallagher\n")).toEqual([])
    expect(parseTournamentEntries("Entry,Code,Location\nA,B,C\n")).toEqual([])
  })

  it("skips rows missing a code, institution or entry and reads an absent Location column as empty", () => {
    const csv = "Institution,Entry,Code\nEmory,Young & Gallagher,Emory GY\n,Nobody,No NB\nKansas,,Kansas XX\nMichigan,Shah & Esmailzadeh,\nMiami,Short\n"
    expect(parseTournamentEntries(csv)).toEqual([{ institution: "Emory", entry: "Young & Gallagher", code: "Emory GY", location: "" }])
  })

  it("trims the location and tolerates a row that ends before it", () => {
    const csv = "Institution,Entry,Code,Location\nEmory,Young & Gallagher,Emory GY, GA/US \nKansas,Baxter & Terreros,Kansas BT\n"
    expect(parseTournamentEntries(csv).map((r) => r.location)).toEqual(["GA/US", ""])
  })
})

describe("parseTournamentRounds edge cases", () => {
  const entries = "Institution,Entry,Code\nEmory,Young & Gallagher,Emory GY\nKansas,Baxter & Terreros,Kansas BT\n"
  const parse = (rounds: { file: string; text: string }[], entriesCsv = entries) => parseTournamentRounds({ slug: "t", entries: entriesCsv, rounds }, false)

  it("is empty when the entries list has no usable rows", () => {
    expect(parse([{ file: "r1.csv", text: "Aff,Neg,Win\nEmory GY,Kansas BT,Aff\n" }], "")).toEqual([])
  })

  it("skips round files that are empty or lack Aff, Neg or Win columns", () => {
    expect(
      parse([
        { file: "r1.csv", text: "" },
        { file: "r2.csv", text: "Aff,Neg\nEmory GY,Kansas BT\n" },
        { file: "r3.csv", text: "Aff,Win\nEmory GY,Aff\n" },
        { file: "r4.csv", text: "Neg,Win\nKansas BT,Neg\n" },
      ]),
    ).toEqual([])
  })

  it("skips rows with short cells, unknown codes, self pairings, and ambiguous or blank winners", () => {
    const text = [
      "Aff,Neg,Win",
      "Emory GY,Kansas BT,Aff",
      "Emory GY,Kansas BT",
      "Emory GY",
      "Unknown XX,Kansas BT,Aff",
      "Emory GY,Emory GY,Aff",
      "Emory GY,Kansas BT,",
      "Emory GY,Kansas BT,Aff/Neg",
      "Kansas BT,Emory GY,Neg",
    ].join("\n")
    const rounds = parse([{ file: "Tabroom-100001.csv", text }])
    expect(rounds.map((r) => [r.aff.split("|")[0], r.neg.split("|")[0], r.winner!.split("|")[0]])).toEqual([
      ["emory", "kansas", "emory"],
      ["kansas", "emory", "emory"],
    ])
  })

  it("reads Pro/Con columns and numbers unlabeled prelims in order across files", () => {
    const rounds = parse([
      { file: "b.csv", text: "Pro,Con,Win\nKansas BT,Emory GY,Pro\n" },
      { file: "a.csv", text: "Pro,Con,Win\nEmory GY,Kansas BT,Con\n" },
    ])
    expect(rounds.map((r) => [r.roundLabel, r.elim])).toEqual([["Round 1", false], ["Round 2", false]])
  })
})

describe("buildHeadToHeadNetwork categories", () => {
  it("puts an entry ranked past every band in the last band", () => {
    const entries = [entry(60, "Far", "A & B"), entry(70, "Farther", "C & D")]
    const rounds: HeadToHeadRound[] = [
      { aff: "far|a & b", neg: "farther|c & d", winner: null, tournament: "t", roundId: "1", roundLabel: "Round 1", elim: false },
    ]
    const network = buildHeadToHeadNetwork(entries, rounds, { limit: 100 })
    expect(network.nodes.map((n) => n.category)).toEqual([2, 2])
    expect(network.links[0]).toMatchObject({ rounds: 1, unknown: 1 })
  })
})

describe("layoutNetwork edge cases", () => {
  it("does nothing for no nodes and leaves a single node at its spiral start", () => {
    expect(() => layoutNetwork([], [], 100, 100, 10)).not.toThrow()
    const one = [node("a")]
    layoutNetwork(one, [], 200, 100, 10)
    expect(one[0]!.x).toBeCloseTo(100 + 45 * Math.sqrt(0.5), 6)
    expect(one[0]!.y).toBeCloseTo(50, 6)
  })

  it("separates nodes that start on the same point and keeps the result finite", () => {
    const nodes = [node("a"), node("b"), node("c")]
    const links: NetworkLink[] = [{ source: 0, target: 1, rounds: 2, sourceWins: 1, targetWins: 1, unknown: 0, elims: 0, meetings: [] }]
    layoutNetwork(nodes, links, 0, 0, 5)
    for (const n of nodes) {
      expect(Number.isFinite(n.x)).toBe(true)
      expect(Number.isFinite(n.y)).toBe(true)
    }
  })

  it("fits the layout inside the box with a margin", () => {
    const nodes = [node("a"), node("b"), node("c"), node("d")]
    layoutNetwork(nodes, [], 400, 300, 50)
    for (const n of nodes) {
      expect(n.x).toBeGreaterThanOrEqual(24 - 0.1)
      expect(n.x).toBeLessThanOrEqual(400 - 24 + 0.1)
      expect(n.y).toBeGreaterThanOrEqual(24 - 0.1)
      expect(n.y).toBeLessThanOrEqual(300 - 24 + 0.1)
    }
  })
})
