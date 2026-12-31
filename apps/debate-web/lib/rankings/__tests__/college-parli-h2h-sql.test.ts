import { createClient } from "@libsql/client";
import { describe, expect, it } from "vite-plus/test";
import type { CollegeParliH2hFile, CollegeParliH2hRow } from "@debate-ai/rankings/src/sync/college-parli-rankings";
import { buildCollegeParliRankings } from "@debate-ai/rankings/src/sync/college-parli-rankings";
import {
  buildCollegeParliH2hSeedStatements,
  COLLEGE_PARLI_H2H_DDL,
  collegeParliH2hRowFromSql,
} from "../college-parli-h2h-sql";

function row(): CollegeParliH2hRow {
  return [
    "2024-2025",
    "Rice",
    "R1",
    "p",
    ["Ann", "Bea"],
    "Rice University",
    ["Cal", "Dee"],
    "UC Berkeley",
    "Aff",
    "a",
    "1-0",
    "Judge",
    "CONFIRMED",
    "",
    1,
    1,
    "Ann & Bea",
    "Cal & Dee",
  ];
}

describe("college-parli-h2h-sql", () => {
  it("round-trips matchups through libsql and rebuilds rankings", async () => {
    const file: CollegeParliH2hFile = { m: [row()] };
    const client = createClient({ url: ":memory:" });
    for (const statement of COLLEGE_PARLI_H2H_DDL) await client.execute(statement);
    await client.execute(`CREATE TABLE IF NOT EXISTS "rankings_json_seeds" (
      "id" text PRIMARY KEY NOT NULL,
      "hash" text DEFAULT '' NOT NULL,
      "row_count" integer DEFAULT 0 NOT NULL,
      "seeded_at" integer DEFAULT (unixepoch()) NOT NULL
    )`);
    for (const statement of buildCollegeParliH2hSeedStatements(file)) await client.execute(statement);
    const stored = await client.execute(
      `SELECT season, tournament, round, type, a_names, a_school, b_names, b_school, side_a, winner, ballots, judges, status, note, t_order, r_order, a_pid, b_pid
       FROM college_parli_h2h ORDER BY position`,
    );
    const restored = { m: stored.rows.map((entry) => collegeParliH2hRowFromSql(entry as never)) };
    expect(restored.m).toEqual(file.m);
    const rankings = buildCollegeParliRankings(restored, { fetchedAt: "t" });
    expect(rankings.seasons).toEqual(["2024-2025"]);
    expect(rankings.bySeason["2024-2025"]?.teams[0]?.debaters).toBe("Ann & Bea");
  });

  it("refuses an empty file", () => {
    expect(() => buildCollegeParliH2hSeedStatements({ m: [] })).toThrow(/nothing to seed/);
  });
});
