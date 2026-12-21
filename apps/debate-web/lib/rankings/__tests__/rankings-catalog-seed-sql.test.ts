/**
 * Catalog JSON → D1 seed SQL: round-trip through libsql.
 */
import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../../database/schema";
import {
  buildRankingsCatalogSeedStatements,
  RANKINGS_CATALOG_DDL,
  type RankingsCatalogSeedInput,
} from "../rankings-catalog-seed-sql";
import {
  readCollegeParticipants,
  readDebateChampions,
  readDebateTopicYears,
  readDebateTournaments,
  readHeadToHeadIndex,
  readHeadToHeadSeason,
  readParliRoundsSeason,
  readSeasonSideWinRates,
  readSideBiasDataset,
  resetRankingsCatalogTablesForTests,
} from "../rankings-catalog-store";
import type { SideBiasDataset } from "@debate-ai/rankings/src/side-bias";
import type { CollegeParticipant } from "@debate-ai/rankings/src/sync/college-participants";
import type { ParliRoundsSeason } from "@debate-ai/rankings/src/sync/parli-tabroom-rounds";
import {
  slimSeasonSideWinRatesForSeed,
  type SeasonSideWinRatesFile,
} from "@debate-ai/rankings/src/sync/season-side-win-rates";
import { D1_STATEMENT_LIMIT_BYTES } from "../rankings-seed-sql";

const DATA = join(dirname(fileURLToPath(import.meta.url)), "../../../../../packages/rankings/debate-rankings/data");

function loadCatalogSample(): RankingsCatalogSeedInput {
  const topics = JSON.parse(readFileSync(join(DATA, "debate-topics.json"), "utf8")) as { data: Record<string, unknown>[] };
  const champions = JSON.parse(readFileSync(join(DATA, "debate-champions.json"), "utf8")) as {
    data: Record<string, unknown>[];
  };
  const tournaments = JSON.parse(readFileSync(join(DATA, "debate-tournaments.json"), "utf8")) as { data: string[] };
  const legacyLd = JSON.parse(readFileSync(join(DATA, "legacy-ld-topics.json"), "utf8")) as {
    data: Record<string, unknown>[];
  };
  const legacyNdt = JSON.parse(readFileSync(join(DATA, "legacy-ndt-topics.json"), "utf8")) as {
    data: Record<string, unknown>[];
  };
  const legacyPolicy = JSON.parse(readFileSync(join(DATA, "legacy-policy-topics.json"), "utf8")) as {
    data: Record<string, unknown>[];
  };
  const h2h: Record<string, string> = {
    index: readFileSync(join(DATA, "head-to-head/index.json"), "utf8").trimEnd(),
    "pf/2026": readFileSync(join(DATA, "head-to-head/pf/2026.json"), "utf8").trimEnd(),
  };
  // One college season is enough for the round-trip; the sync seeds all 15.
  let sideBody = readFileSync(join(DATA, "season-side-win-rates/college/2026.json"), "utf8").trimEnd();
  if (new TextEncoder().encode(sideBody).length > D1_STATEMENT_LIMIT_BYTES - 200) {
    sideBody = JSON.stringify(slimSeasonSideWinRatesForSeed(JSON.parse(sideBody) as SeasonSideWinRatesFile));
  }
  const sideRates: Record<string, string> = { "college/2026": sideBody };
  return {
    sideBias: JSON.parse(readFileSync(join(DATA, "championship-side-bias.json"), "utf8")) as SideBiasDataset,
    collegeParticipants: JSON.parse(
      readFileSync(join(DATA, "college-results-participants.json"), "utf8"),
    ) as CollegeParticipant[],
    debateTopics: topics.data.slice(0, 3),
    legacyLdTopics: legacyLd.data.slice(0, 2),
    legacyNdtTopics: legacyNdt.data.slice(0, 2),
    legacyPolicyTopics: legacyPolicy.data.slice(0, 2),
    debateChampions: champions.data.slice(0, 3),
    debateTournaments: tournaments.data.slice(0, 5),
    dataFiles: {
      "head-to-head": h2h,
      "season-side-win-rates": sideRates,
      "college-results-records": {},
      "college-parli": {},
    },
    parliRounds: JSON.parse(readFileSync(join(DATA, "npdl-tabroom-rounds.json"), "utf8")) as Record<
      string,
      ParliRoundsSeason
    >,
  };
}

describe("rankings-catalog-seed-sql", () => {
  it("round-trips catalog assets through libsql", async () => {
    resetRankingsCatalogTablesForTests();
    const client = createClient({ url: ":memory:" });
    const catalog = loadCatalogSample();
    const statements = buildRankingsCatalogSeedStatements(catalog);
    expect(statements.length).toBeGreaterThan(RANKINGS_CATALOG_DDL.length);
    for (const statement of statements) await client.execute(statement);

    const db = drizzle(client, { schema }) as unknown as Parameters<typeof readSideBiasDataset>[0];
    const sideBias = await readSideBiasDataset(db);
    expect(sideBias?.records.length).toBe(catalog.sideBias.records.length);

    const participants = await readCollegeParticipants(db);
    expect(participants?.length).toBe(catalog.collegeParticipants.length);

    const topics = await readDebateTopicYears(db, "modern");
    expect(topics?.length).toBe(3);

    const champions = await readDebateChampions(db);
    expect(champions?.length).toBe(3);

    const tournamentNames = await readDebateTournaments(db);
    expect(tournamentNames).toEqual(catalog.debateTournaments);

    const index = await readHeadToHeadIndex(db);
    expect(index?.pf?.["2026"]).toBeDefined();
    const season = await readHeadToHeadSeason(db, "pf", 2026);
    expect(season?.format).toBe("pf");

    const rates = await readSeasonSideWinRates(db, "college", 2026);
    expect(rates?.teams.length).toBeGreaterThan(0);

    const parli = await readParliRoundsSeason(db, Object.keys(catalog.parliRounds)[0]!);
    expect(parli?.tournaments.length).toBeGreaterThan(0);
  });
});
