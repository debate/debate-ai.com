/**
 * College Parli seed for an empty D1.
 *
 * Runtime readers stay D1-only. When `rankings_data_files` has no
 * `college-parli` rows yet:
 * 1. Rebuild season tables from `college_parli_h2h` if that table has rows.
 * 2. Otherwise load the derived `college-parli-rankings.json` snapshot
 *    (still committed; the raw h2h file is gitignored). Production reads
 *    `/_data/college-parli-rankings.json` through ASSETS.
 *
 * @module lib/rankings/college-parli-seed
 */

import { sql } from "drizzle-orm";
import {
  buildCollegeParliRankings,
  type CollegeParliRankingsSnapshot,
} from "@debate-ai/rankings/src/sync/college-parli-rankings";
import type { getDBFromContext } from "@/lib/database/context";
import { getCloudflareContext } from "@/lib/database/context";
import { COLLEGE_PARLI_H2H_DDL, collegeParliH2hRowFromSql } from "./college-parli-h2h-sql";
import { RANKINGS_CATALOG_DDL } from "./rankings-catalog-seed-sql";
import { readCollegeParliIndex } from "./rankings-catalog-store";
import { sqlText } from "./rankings-seed-sql";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

export const COLLEGE_PARLI_SEED_ASSET_PATH = "/_data/college-parli-rankings.json";

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

async function fetchSeedAsset(): Promise<CollegeParliRankingsSnapshot> {
  const assets = getCloudflareContext()?.env?.ASSETS as AssetsFetcher | undefined;
  if (!assets) throw new Error("no ASSETS binding in this context");
  const response = await assets.fetch(new Request(new URL(COLLEGE_PARLI_SEED_ASSET_PATH, "https://assets.invalid")));
  if (!response.ok) throw new Error(`${COLLEGE_PARLI_SEED_ASSET_PATH} answered ${response.status}`);
  return (await response.json()) as CollegeParliRankingsSnapshot;
}

async function loadSeedSnapshot(): Promise<CollegeParliRankingsSnapshot> {
  const snapshot = await (import.meta.env.PROD
    ? fetchSeedAsset()
    : import("@debate-ai/rankings/data/college-parli-rankings.json").then(
        (module) => (module.default ?? module) as CollegeParliRankingsSnapshot,
      ));
  if (!snapshot || !Array.isArray(snapshot.seasons) || snapshot.seasons.length === 0) {
    throw new Error("College Parli seed snapshot is empty");
  }
  return snapshot;
}

async function applySeedStatements(db: Database, statements: readonly string[]): Promise<void> {
  const raw = db as { run(query: ReturnType<typeof sql.raw>): Promise<unknown> };
  for (const statement of statements) {
    await raw.run(sql.raw(statement));
  }
}

function catalogStatements(snapshot: CollegeParliRankingsSnapshot): string[] {
  return [
    ...RANKINGS_CATALOG_DDL,
    `DELETE FROM "rankings_data_files" WHERE "kind" = 'college-parli'`,
    `INSERT INTO "rankings_data_files" ("kind", "key", "body") VALUES ('college-parli', 'index', ${sqlText(
      JSON.stringify({
        seasons: snapshot.seasons,
        fetchedAt: snapshot.fetchedAt,
        sourceUrl: snapshot.sourceUrl,
        coverage: snapshot.coverage,
      }),
    )})`,
    ...snapshot.seasons.map((season) => {
      const table = snapshot.bySeason[season];
      if (!table) throw new Error(`College Parli seed missing season ${season}`);
      return `INSERT INTO "rankings_data_files" ("kind", "key", "body") VALUES ('college-parli', ${sqlText(season)}, ${sqlText(JSON.stringify(table))})`;
    }),
  ];
}

/** Writes the snapshot's season files into `rankings_data_files`. */
export async function seedCollegeParliFromBundle(db: Database): Promise<{ seasons: number }> {
  const snapshot = await loadSeedSnapshot();
  await applySeedStatements(db, catalogStatements(snapshot));
  return { seasons: snapshot.seasons.length };
}

async function readH2hFile(db: Database) {
  await applySeedStatements(db, COLLEGE_PARLI_H2H_DDL);
  const rows = (await db.all(
    sql`SELECT season, tournament, round, type, a_names, a_school, b_names, b_school, side_a, winner, ballots, judges, status, note, t_order, r_order, a_pid, b_pid
        FROM college_parli_h2h ORDER BY position`,
  )) as Array<Parameters<typeof collegeParliH2hRowFromSql>[0]>;
  return { m: rows.map(collegeParliH2hRowFromSql) };
}

/** Rebuilds College Parli season tables from the h2h SQL rows. */
export async function seedCollegeParliFromH2h(db: Database): Promise<{ seasons: number }> {
  const file = await readH2hFile(db);
  if (file.m.length === 0) throw new Error("college parli h2h table is empty");
  const snapshot = buildCollegeParliRankings(file, { fetchedAt: new Date().toISOString() });
  if (snapshot.seasons.length === 0) throw new Error("College Parli h2h produced no seasons");
  await applySeedStatements(db, catalogStatements(snapshot));
  return { seasons: snapshot.seasons.length };
}

let ensureInFlight: Promise<{ seasons: number; seeded: boolean }> | null = null;

/** Seeds College Parli into D1 when the catalog has no rows yet. */
export async function ensureCollegeParliSeeded(db: Database): Promise<{ seasons: number; seeded: boolean }> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    const index = await readCollegeParliIndex(db).catch(() => null);
    if (index?.seasons.length) return { seasons: index.seasons.length, seeded: false };
    try {
      const fromH2h = await seedCollegeParliFromH2h(db);
      return { seasons: fromH2h.seasons, seeded: true };
    } catch {
      const { seasons } = await seedCollegeParliFromBundle(db);
      return { seasons, seeded: true };
    }
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

export function resetCollegeParliSeedEnsureForTests(): void {
  ensureInFlight = null;
}
