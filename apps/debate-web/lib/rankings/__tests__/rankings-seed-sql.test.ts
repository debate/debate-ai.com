/**
 * Rankings JSON → D1 seed SQL: round-trip through libsql.
 */
import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import type { NpdlSeasonRankings } from "@debate-ai/rankings/src/sync/sync-npdl-rankings";
import {
  buildNdtSeedStatements,
  buildNpdlSeedStatements,
  buildRankingsSeedStatements,
  RANKINGS_DDL,
  rankingsJsonHash,
  sqlText,
} from "../rankings-seed-sql";
import { readNdtSchoolHistory, resetNdtTablesForTests } from "../ndt-school-history-store";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../../database/schema";
import { readSavedNpdlSeason, resetNpdlTablesForTests } from "../npdl-rankings-store";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "../../../../../packages/rankings/debate-rankings/data");

function sampleNpdl(): Record<string, NpdlSeasonRankings> {
  return {
    "2024-25": {
      season: "2024-25",
      pageUrl: "https://example.test/2024-25",
      fetchedAt: "2026-01-01T00:00:00.000Z",
      teams: [
        { rank: 1, school: "Carlmont", region: "CA1", debater1: "Chien", debater2: "Suto", points: 60.1 },
        { rank: 1, school: "Nueva", region: null, debater1: "A", debater2: null, points: 58.5 },
      ],
      schools: [{ rank: 1, school: "Carlmont", region: "CA1", debater1: null, debater2: null, points: 90 }],
    },
  };
}

function sampleNdt(): NdtSchoolHistory[] {
  return [
    {
      school: "Harvard University (MA)",
      years: [2020, 2021],
      elims: [{ year: 2021, team: "Smith & Jones", round: "Semis", record: "5-3", seed: 2 }],
      championships: [{ year: 2020, team: "Smith & Jones", round: "Champion" }],
      atLargeBids: [{ year: 2021, team: "Smith & Jones", rank: 4 }],
      copelandWinners: [],
      speakerAwards: [{ year: 2021, speaker: "Smith", rank: 1 }],
      coachingAwards: [{ year: 2020, coach: "Coach", award: "Coach of the Year" }],
    },
  ];
}

describe("rankings-seed-sql", () => {
  it("escapes quotes in sqlText", () => {
    expect(sqlText("O'Brien")).toBe("'O''Brien'");
  });

  it("hashes stably", () => {
    expect(rankingsJsonHash({ a: 1 })).toBe(rankingsJsonHash({ a: 1 }));
    expect(rankingsJsonHash({ a: 1 })).not.toBe(rankingsJsonHash({ a: 2 }));
  });

  it("round-trips sample NPDL and NDT through libsql", async () => {
    resetNpdlTablesForTests();
    resetNdtTablesForTests();
    const client = createClient({ url: ":memory:" });
    const statements = buildRankingsSeedStatements(sampleNpdl(), sampleNdt());
    for (const statement of statements) await client.execute(statement);

    const db = drizzle(client, { schema }) as unknown as Parameters<typeof readSavedNpdlSeason>[0];
    const npdl = await readSavedNpdlSeason(db, "2024-25");
    expect(npdl?.teams).toHaveLength(2);
    expect(npdl?.teams[0]?.school).toBe("Carlmont");
    expect(npdl?.schools[0]?.points).toBe(90);

    const ndt = await readNdtSchoolHistory(db);
    expect(ndt).toEqual(sampleNdt());
  });

  it("refuses empty snapshots", () => {
    expect(() => buildNpdlSeedStatements({})).toThrow(/no seasons/);
    expect(() => buildNdtSeedStatements([])).toThrow(/empty/);
  });

  it("builds statements for the committed JSON assets", () => {
    const npdl = JSON.parse(readFileSync(join(DATA, "npdl-rankings.json"), "utf8")) as Record<
      string,
      NpdlSeasonRankings
    >;
    const ndt = JSON.parse(readFileSync(join(DATA, "ndt-school-history.json"), "utf8")) as NdtSchoolHistory[];
    const statements = buildRankingsSeedStatements(npdl, ndt);
    expect(statements.length).toBeGreaterThan(RANKINGS_DDL.length + 10);
    expect(statements.some((s) => s.includes("INSERT INTO \"npdl_rankings\""))).toBe(true);
    expect(statements.some((s) => s.includes("INSERT INTO \"ndt_schools\""))).toBe(true);
  });
});
