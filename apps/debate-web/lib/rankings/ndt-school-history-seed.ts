/**
 * One-shot NDT school-history seed for an empty D1.
 *
 * Runtime readers stay D1-only (`ndt-school-history-store.ts`). When the
 * tables have no rows yet (fresh deploy before `db:seed:rankings:d1`), the
 * `/api/rankings/ndt-history` route calls {@link ensureNdtSchoolHistorySeeded}
 * so the first request loads the committed snapshot into D1 instead of 503ing.
 *
 * Production reads the ~360 KB JSON through the ASSETS binding
 * (`/_data/ndt-school-history.json`) so it is not compiled into a Worker
 * module (same pattern as Synergy Slayer / authors). Dev and tests import the
 * package data file from disk.
 *
 * @module lib/rankings/ndt-school-history-seed
 */

import { sql } from "drizzle-orm";
import type { NdtSchoolHistory } from "@debate-ai/rankings/src/sync/ndt-school-history";
import type { getDBFromContext } from "@/lib/database/context";
import { getCloudflareContext } from "@/lib/database/context";
import { countNdtSchools, countNdtTeamResults } from "./ndt-school-history-store";
import { buildNdtSeedStatements, RANKINGS_DDL } from "./rankings-seed-sql";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** Where the build publishes the snapshot among the static assets (`ROOT_ASSETS`). */
export const NDT_SCHOOL_HISTORY_SEED_ASSET_PATH = "/_data/ndt-school-history.json";

/** DDL for the NDT tables + seed marker (skips NPDL CREATE statements). */
const NDT_DDL = RANKINGS_DDL.filter(
  (statement) =>
    statement.includes('"ndt_') ||
    statement.includes("idx_ndt_") ||
    statement.includes('"rankings_json_seeds"'),
);

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

async function fetchSeedAsset(): Promise<NdtSchoolHistory[]> {
  const assets = getCloudflareContext()?.env?.ASSETS as AssetsFetcher | undefined;
  if (!assets) throw new Error("no ASSETS binding in this context");
  const response = await assets.fetch(
    new Request(new URL(NDT_SCHOOL_HISTORY_SEED_ASSET_PATH, "https://assets.invalid")),
  );
  if (!response.ok) throw new Error(`${NDT_SCHOOL_HISTORY_SEED_ASSET_PATH} answered ${response.status}`);
  return (await response.json()) as NdtSchoolHistory[];
}

async function loadSeedSchools(): Promise<NdtSchoolHistory[]> {
  const rows = await (
    import.meta.env.PROD
      ? fetchSeedAsset()
      : import("@debate-ai/rankings/data/ndt-school-history.json").then(
          (module) => (module.default ?? module) as NdtSchoolHistory[],
        )
  );
  if (!Array.isArray(rows)) {
    throw new Error("NDT school-history seed is not an array");
  }
  return rows;
}

/** The committed NDT school-history snapshot. */
export async function ndtSchoolHistorySeedSchools(): Promise<NdtSchoolHistory[]> {
  return loadSeedSchools();
}

async function applySeedStatements(db: Database, statements: readonly string[]): Promise<void> {
  const raw = db as { run(query: ReturnType<typeof sql.raw>): Promise<unknown> };
  for (const statement of statements) {
    await raw.run(sql.raw(statement));
  }
}

/**
 * Replaces every NDT history row from the committed snapshot. Refuses an empty
 * payload so a missing asset cannot wipe D1.
 */
export async function seedNdtSchoolHistoryFromBundle(db: Database): Promise<{ schools: number }> {
  const schools = await loadSeedSchools();
  if (schools.length === 0) {
    throw new Error(
      "The NDT school-history seed snapshot could not be loaded (empty), so the tables were left as they were.",
    );
  }
  await applySeedStatements(db, [...NDT_DDL, ...buildNdtSeedStatements(schools)]);
  return { schools: schools.length };
}

let ensureInFlight: Promise<{ schools: number; seeded: boolean }> | null = null;

/**
 * Whether D1's NDT history can build college all-time rankings. Schools-only
 * rows (years populated, `ndt_team_results` empty) look "seeded" to a school
 * count check but leave College Policy GOAT / all-seasons tables without NDT
 * elims — the legends ticker then shows only HS teams.
 */
export async function isNdtSchoolHistoryComplete(db: Database): Promise<boolean> {
  const schools = await countNdtSchools(db);
  if (schools === 0) return false;
  return (await countNdtTeamResults(db)) > 0;
}

/**
 * When `ndt_schools` is empty **or** schools exist without any team results
 * (a partial seed), load the bundled snapshot into D1 so rankings NDT
 * surfaces work after a fresh or incomplete deploy without a manual
 * `bun run db:seed:rankings:d1`. Concurrent callers share one seed.
 */
export async function ensureNdtSchoolHistorySeeded(
  db: Database,
): Promise<{ schools: number; seeded: boolean }> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = (async () => {
    if (await isNdtSchoolHistoryComplete(db)) {
      return { schools: await countNdtSchools(db), seeded: false };
    }
    const { schools } = await seedNdtSchoolHistoryFromBundle(db);
    return { schools, seeded: true };
  })().finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

/** Clears the in-flight ensure latch for tests. */
export function resetNdtSeedEnsureForTests(): void {
  ensureInFlight = null;
}
