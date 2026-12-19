/**
 * @fileoverview Defaults and JSON helpers for the Aff/Neg/Elim admin/CLI job.
 */

import { describe, expect, it } from "vite-plus/test"
import { RESULT } from "../../src/leaderboard/network/headToHeadSeasons"
import type { TournamentRead } from "../../src/sync/head-to-head-history"
import {
  buildSideWinRateWorkUnits,
  defaultSideWinRateJobParams,
  defaultSideWinRateSeasons,
  formatNeedsExtinction,
  parseSideWinRateJobParams,
  SIDE_WIN_RATE_JOB_FORMATS,
  tournamentReadFromJson,
  tournamentReadToJson,
} from "../../src/sync/season-side-win-rates-job"

describe("defaultSideWinRateJobParams", () => {
  it("defaults to five formats, ten prior seasons, top 100, both sources on", () => {
    const params = defaultSideWinRateJobParams(new Date("2026-09-01T12:00:00Z"))
    expect(params.formats).toEqual([...SIDE_WIN_RATE_JOB_FORMATS])
    expect(params.formats).toHaveLength(5)
    expect(params.teamLimit).toBe(100)
    expect(params.useTabroom).toBe(true)
    expect(params.useExtinction).toBe(true)
    expect(params.seasons).toEqual(defaultSideWinRateSeasons(new Date("2026-09-01T12:00:00Z")))
    expect(params.seasons).toHaveLength(10)
    expect(params.seasons[0]).toBe(2026)
    expect(params.seasons.at(-1)).toBe(2017)
  })
})

describe("parseSideWinRateJobParams", () => {
  it("rejects unknown formats and empty selections", () => {
    expect(parseSideWinRateJobParams({ formats: [] })).toMatchObject({ ok: false })
    expect(parseSideWinRateJobParams({ formats: ["wsdc" as never] })).toMatchObject({ ok: false })
    expect(parseSideWinRateJobParams({ seasons: [] })).toMatchObject({ ok: false })
    expect(parseSideWinRateJobParams({ useTabroom: false, useExtinction: false })).toMatchObject({ ok: false })
  })

  it("normalizes seasons newest-first and dedupes formats", () => {
    const parsed = parseSideWinRateJobParams({
      formats: ["college", "college", "parli"],
      seasons: [2024, 2026, 2025],
      teamLimit: 50,
    })
    expect(parsed).toMatchObject({
      ok: true,
      value: { formats: ["college", "parli"], seasons: [2026, 2025, 2024], teamLimit: 50 },
    })
  })
})

describe("buildSideWinRateWorkUnits", () => {
  it("expands formats × seasons", () => {
    expect(
      buildSideWinRateWorkUnits({
        formats: ["pf", "college"],
        seasons: [2026, 2025],
        teamLimit: 100,
        useTabroom: true,
        useExtinction: true,
      }),
    ).toEqual([
      { format: "pf", season: 2026 },
      { format: "pf", season: 2025 },
      { format: "college", season: 2026 },
      { format: "college", season: 2025 },
    ])
  })
})

describe("formatNeedsExtinction / tournament read JSON", () => {
  it("marks Parli as NPDL-only for rankings", () => {
    expect(formatNeedsExtinction("parli")).toBe(false)
    expect(formatNeedsExtinction("college")).toBe(true)
  })

  it("round-trips Maps on TournamentRead", () => {
    const read: TournamentRead = {
      ref: { id: "1", name: "Demo", start: null },
      status: "ok",
      results: "ballots",
      rounds: [{ label: "Finals", elim: true, pairings: [{ aff: "A", neg: "B", result: RESULT.aff }] }],
      states: new Map([["A", "CA"]]),
      names: new Map([["A", "One & Two"]]),
    }
    const back = tournamentReadFromJson(tournamentReadToJson(read))
    expect(back.states?.get("A")).toBe("CA")
    expect(back.names?.get("A")).toBe("One & Two")
    expect(back.rounds[0].pairings[0].result).toBe(RESULT.aff)
  })
})
