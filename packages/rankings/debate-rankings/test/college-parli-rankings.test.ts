/**
 * @fileoverview College Parli rankings derived from the NPTE h2h snapshot:
 * counted debates only, seasons from the source labels, no invented records.
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vite-plus/test"
import {
  buildCollegeParliAllTime,
  buildCollegeParliRankings,
  collegeParliSeasonEndYear,
  collegeParliSeasonForYear,
  type CollegeParliH2hFile,
  type CollegeParliH2hRow,
  type CollegeParliRankingsSnapshot,
} from "../src/sync/college-parli-rankings"

const DATA = join(dirname(fileURLToPath(import.meta.url)), "../data")

function row(partial: Partial<Record<number, unknown>> & { season?: string }): CollegeParliH2hRow {
  return [
    (partial[0] as string) ?? partial.season ?? "2024-2025",
    (partial[1] as string) ?? "Rice",
    (partial[2] as string) ?? "R1",
    (partial[3] as string) ?? "p",
    (partial[4] as string[]) ?? ["Ann", "Bea"],
    (partial[5] as string) ?? "Rice University",
    (partial[6] as string[]) ?? ["Cal", "Dee"],
    (partial[7] as string) ?? "UC Berkeley",
    (partial[8] as string) ?? "Aff",
    (partial[9] as string) ?? "a",
    (partial[10] as string) ?? "1-0",
    (partial[11] as string) ?? "Judge",
    (partial[12] as string) ?? "CONFIRMED",
    (partial[13] as string) ?? "",
    (partial[14] as number) ?? 1,
    (partial[15] as number) ?? 1,
    (partial[16] as string) ?? "Ann & Bea",
    (partial[17] as string) ?? "Cal & Dee",
  ]
}

describe("collegeParliSeasonEndYear", () => {
  it("reads the year a source season ends in", () => {
    expect(collegeParliSeasonEndYear("2024-2025")).toBe("2025")
    expect(collegeParliSeasonEndYear("2024-25")).toBeNull()
    expect(collegeParliSeasonForYear("2025", ["2024-2025", "2023-2024"])).toBe("2024-2025")
  })
})

describe("buildCollegeParliRankings", () => {
  it("counts only confirmed or inferred debates with a winner and ranks by wins", () => {
    const file: CollegeParliH2hFile = {
      m: [
        row({}),
        row({ 9: "b", 16: "Ann & Bea", 17: "Cal & Dee" }),
        row({ 9: "a", 12: "WALKOVER" }),
        row({ 6: [], 7: "", 17: "", 9: "a", 12: "UNKNOWN" }),
        row({ 0: "2023-2024", 9: "a" }),
      ],
    }
    const snapshot = buildCollegeParliRankings(file, { fetchedAt: "2026-12-21T00:00:00.000Z" })
    expect(snapshot.seasons).toEqual(["2024-2025", "2023-2024"])
    const season = snapshot.bySeason["2024-2025"]!
    expect(season.coverage).toMatchObject({ meetings: 4, counted: 2, skippedStatus: 1, incomplete: 1 })
    expect(season.teams.map((t) => [t.rank, t.debaters, t.wins, t.losses])).toEqual([
      [1, "Ann & Bea", 1, 1],
      [1, "Cal & Dee", 1, 1],
    ])
    expect(season.schools.map((s) => s.school).sort()).toEqual(["Rice University", "UC Berkeley"])
  })

  it("rebuilds the committed snapshot from the committed h2h file", () => {
    const h2h = JSON.parse(readFileSync(join(DATA, "college-parli-h2h.json"), "utf8")) as CollegeParliH2hFile
    const committed = JSON.parse(readFileSync(join(DATA, "college-parli-rankings.json"), "utf8")) as CollegeParliRankingsSnapshot
    const rebuilt = buildCollegeParliRankings(h2h, { fetchedAt: committed.fetchedAt, sourceUrl: committed.sourceUrl })
    expect(rebuilt.coverage).toEqual(committed.coverage)
    expect(rebuilt.seasons).toEqual(committed.seasons)
    expect(rebuilt.bySeason["2025-2026"]?.teams[0]?.debaters).toBe(committed.bySeason["2025-2026"]?.teams[0]?.debaters)
    expect(committed.coverage).toEqual({
      meetings: 4823,
      counted: 4738,
      skippedStatus: 81,
      missingWinner: 0,
      incomplete: 4,
      tournaments: 96,
    })
    expect(committed.seasons).toEqual(["2026-2027", "2025-2026", "2024-2025", "2023-2024", "2022-2023", "2021-2022"])
    expect(committed.bySeason["2026-2027"]?.teams).toHaveLength(153)
    expect(committed.bySeason["2026-2027"]?.schools).toHaveLength(39)
    expect(committed.bySeason["2025-2026"]?.teams[0]).toMatchObject({
      debaters: "Adrian Lossada & Jasper Pacheco",
      school: "Diablo Valley College",
      wins: 53,
      losses: 19,
    })
  })
})

describe("buildCollegeParliAllTime", () => {
  it("sums finished seasons and leaves the unfinished season out", () => {
    const snapshot = buildCollegeParliRankings(
      {
        m: [
          row({ 0: "2024-2025", 9: "a" }),
          row({ 0: "2025-2026", 9: "a" }),
          row({ 0: "2026-2027", 9: "b" }),
        ],
      },
      { fetchedAt: "t" },
    )
    const all = buildCollegeParliAllTime(snapshot, { lastYear: 2026 })
    expect(all.seasons).toEqual(["2025-2026", "2024-2025"])
    expect(all.teams[0]).toMatchObject({ debaters: "Ann & Bea", wins: 2, losses: 0, seasons: 2 })
    expect(all.schools[0]).toMatchObject({ school: "Rice University", wins: 2 })
  })

  it("ranks the committed snapshot's finished seasons by counted wins", () => {
    const committed = JSON.parse(readFileSync(join(DATA, "college-parli-rankings.json"), "utf8")) as CollegeParliRankingsSnapshot
    const all = buildCollegeParliAllTime(committed, { lastYear: 2026 })
    expect(all.seasons).toEqual(["2025-2026", "2024-2025", "2023-2024", "2022-2023", "2021-2022"])
    expect(all.teams).toHaveLength(725)
    expect(all.schools).toHaveLength(88)
    expect(all.teams[0]).toMatchObject({
      debaters: "Arjun Banerjee & Holden Carrillo",
      school: "UC Berkeley",
      wins: 128,
      losses: 28,
    })
    expect(all.schools[0]).toMatchObject({ school: "Rice University", wins: 452, losses: 293 })
  })
})
