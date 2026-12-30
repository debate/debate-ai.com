import type { NpdlRankingRow, NpdlSeasonRankings } from "../../../src/sync/sync-npdl-rankings"

const row = (rank: number, school: string, i: number): NpdlRankingRow => ({
  rank,
  school,
  region: null,
  debater1: `A${i}`,
  debater2: `B${i}`,
  points: 100 - rank,
})

/** Ten finished seasons and 25 schools, enough for all-time and Top 20 charts. */
export function sampleNpdlSeasons(): Record<string, NpdlSeasonRankings> {
  const labels = ["2025-26", "2024-25", "2023-24", "2022-23", "2021-22", "2020-21", "2019-20", "2018-19", "2017-18"]
  const schools = Array.from({ length: 25 }, (_, i) => `School ${String(i + 1).padStart(2, "0")}`)
  const out: Record<string, NpdlSeasonRankings> = {}
  for (const [seasonIndex, season] of labels.entries()) {
    const teams = schools.flatMap((school, schoolIndex) => [
      row(schoolIndex + 1, school, schoolIndex * 2),
      row(schoolIndex + 2, school, schoolIndex * 2 + 1),
    ])
    out[season] = {
      season,
      pageUrl: `https://example.test/${season}`,
      fetchedAt: "2026-01-01T00:00:00.000Z",
      teams,
      schools: schools.map((school, i) => ({
        rank: i + 1,
        school,
        region: null,
        debater1: null,
        debater2: null,
        points: 90 - i,
      })),
    }
    void seasonIndex
  }
  return out
}
