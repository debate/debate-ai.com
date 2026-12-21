/**
 * One-shot College Parli seed for an empty D1.
 *
 * Runtime readers stay D1-only. When `rankings_data_files` has no
 * `college-parli` rows yet, the API loads the committed derived snapshot
 * into D1. Production reads `/_data/college-parli-rankings.json` through
 * ASSETS; dev and tests import the package data file from disk.
 *
 * @module lib/rankings/college-parli-seed
 */

import { sql } from "drizzle-orm";
import type { CollegeParliRankingsSnapshot } from "@debate-ai/rankings/src/sync/college-parli-rankings";
import type { getDBFromContext } from "@/lib/database/context";
import { getCloudflareContext } from "@/lib/database/context";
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

/** Writes the snapshot's season files into `rankings_data_files`. */
export async function seedCollegeParliFromBundle(db: Database): Promise<{ seasons: number }> {
  const snapshot = await loadSeedSnapshot();
  const statements = [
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
  await applySeedStatements(db, statements);
  return { seasons: snapshot.seasons.length };
}

let ensureInFlight: Promise<{ seasons: number; seeded: boolean }> | null = null;

/** Seeds College Parli into D1 when the catalog has no rows yet. */
export async function ensureCollegeParliSeeded(db: Database): Promise<{ seasons: number; seeded: boolean }> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    const index = await readCollegeParliIndex(db).catch(() => null);
    if (index?.seasons.length) return { seasons: index.seasons.length, seeded: false };
    const { seasons } = await seedCollegeParliFromBundle(db);
    return { seasons, seeded: true };
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

export function resetCollegeParliSeedEnsureForTests(): void {
  ensureInFlight = null;
}
