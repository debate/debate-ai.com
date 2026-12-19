import { describe, expect, it } from "vite-plus/test"
import {
  aggregateTeamRoundArgs,
  hasArgAggregateContent,
  parseRoundReport,
} from "../src/leaderboard/profile/roundReportArgs"

describe("parseRoundReport", () => {
  it("reads labelled Aff / Neg / 2NR / Decision lines", () => {
    const parsed = parseRoundReport(
      "1AC: Space Colonization\n1NC: Politics DA, States CP, Cap K\n2NR: Politics DA\nDecision: Neg",
    )
    expect(parsed.affArgs.map((a) => a.label)).toEqual(["Space Colonization"])
    expect(parsed.affArgs[0]?.type).toBe("Case")
    expect(parsed.negArgs.map((a) => a.label)).toEqual(["Politics DA", "States CP", "Cap K"])
    expect(parsed.wentFor.map((a) => a.label)).toEqual(["Politics DA"])
    expect(parsed.decision).toBe("N")
  })

  it("extracts CP / DA / K / T specifics", () => {
    const parsed = parseRoundReport("2NR: States CP, Politics DA, Cap K, T-Substantial")
    expect(parsed.wentFor.find((a) => a.type === "CP")?.specific).toBe("States")
    expect(parsed.wentFor.find((a) => a.type === "DA")?.specific).toBe("Politics")
    expect(parsed.wentFor.find((a) => a.type === "K")?.specific).toBe("Cap")
    expect(parsed.wentFor.find((a) => a.type === "T")?.specific).toBe("Substantial")
  })

  it("handles shorthand lines without a colon and Aff decisions", () => {
    const parsed = parseRoundReport("1AC Space\n2NR Midterms DA\nDecision Aff")
    expect(parsed.affArgs[0]?.label).toBe("Space")
    expect(parsed.wentFor[0]?.label).toBe("Midterms DA")
    expect(parsed.decision).toBe("A")
  })

  it("returns empty for blank reports", () => {
    expect(parseRoundReport(null)).toEqual({
      affArgs: [],
      negArgs: [],
      wentFor: [],
      decision: null,
    })
    expect(parseRoundReport("   ")).toEqual({
      affArgs: [],
      negArgs: [],
      wentFor: [],
      decision: null,
    })
  })
})

describe("aggregateTeamRoundArgs", () => {
  it("aggregates goes-for, wins-on, and loses-to with top lists and specifics", () => {
    const aggregate = aggregateTeamRoundArgs([
      {
        side: "N",
        report: "1AC: Warming\n2NR: States CP, Politics DA\nDecision: Neg",
      },
      {
        side: "N",
        report: "2NR: States CP\nDecision: Neg",
      },
      {
        side: "A",
        report: "1AC: Space Colonization\n2NR: Cap K\nDecision: Neg",
        opponentRound: {
          side: "N",
          report: "2NR: Cap K\nDecision: Neg",
        },
      },
      {
        side: "A",
        report: "1AC: Space Colonization\nDecision: Aff",
      },
      {
        side: "N",
        report: null, // skipped — no report
      },
    ])

    expect(aggregate.roundsWithReports).toBe(4)
    expect(aggregate.roundsWithDecision).toBe(4)

    // Goes for: Neg→States CP (×2), Politics DA; Aff→Space Colonization (×2)
    expect(aggregate.goesFor.topByPercent[0]?.label).toMatch(/States CP|Space Colonization/)
    expect(aggregate.goesFor.topByType.some((row) => row.type === "CP")).toBe(true)
    expect(aggregate.goesFor.recurringSpecifics.some((row) => row.specific === "States")).toBe(true)

    // Wins on Neg with States CP twice; Aff with Space once
    expect(aggregate.winsOn.totalMentions).toBeGreaterThan(0)
    expect(aggregate.winsOn.topByPercent.some((row) => /States CP/i.test(row.label))).toBe(true)

    // Lost Aff round to Cap K
    expect(aggregate.losesTo.topByPercent.some((row) => /Cap K/i.test(row.label))).toBe(true)
    expect(aggregate.chartByType.some((row) => row.type === "CP" && row.goesFor > 0)).toBe(true)
    expect(hasArgAggregateContent(aggregate)).toBe(true)
  })

  it("still counts goes-for when there is no Decision line", () => {
    const aggregate = aggregateTeamRoundArgs([
      { side: "N", report: "2NR: Politics DA, States CP" },
      { side: "A", report: "AC: China Soft Power" },
    ])
    expect(aggregate.roundsWithDecision).toBe(0)
    expect(aggregate.goesFor.totalMentions).toBe(3)
    expect(aggregate.winsOn.totalMentions).toBe(0)
    expect(aggregate.losesTo.totalMentions).toBe(0)
  })

  it("returns empty stats for rounds without reports", () => {
    const aggregate = aggregateTeamRoundArgs([
      { side: "A", report: null },
      { side: "N", report: "  " },
    ])
    expect(aggregate.roundsWithReports).toBe(0)
    expect(hasArgAggregateContent(aggregate)).toBe(false)
  })

  it("caps top lists at 10 and sorts by count then label", () => {
    const rounds = Array.from({ length: 12 }, (_, i) => ({
      side: "N" as const,
      report: `2NR: Arg${String.fromCharCode(65 + i)} DA\nDecision: Neg`,
    }))
    // Make ArgA appear twice so it ranks first.
    rounds.push({ side: "N", report: "2NR: ArgA DA\nDecision: Neg" })
    const aggregate = aggregateTeamRoundArgs(rounds)
    expect(aggregate.goesFor.topByPercent).toHaveLength(10)
    expect(aggregate.goesFor.topByPercent[0]?.label).toBe("ArgA DA")
    expect(aggregate.goesFor.topByPercent[0]?.percent).toBeGreaterThan(0)
  })
})
