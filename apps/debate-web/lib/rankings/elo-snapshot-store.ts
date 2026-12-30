/**
 * Weekly Elo snapshots: every team's rating and rank, saved once per
 * ISO week and kept for all time (`leaderboard/eloHistory.ts` in
 * `@debate-ai/rankings`).
 *
 * `elo_monthly_snapshots` holds one row per period and dataset. New saves
 * use an ISO week key (`2026-W51`); older `YYYY-MM` rows still read. The
 * daily rankings cron calls {@link runWeeklyEloSnapshot}; its first run of a
 * new ISO week scrapes the live ratings and saves them. A history request
 * also saves the current week for that dataset when the cron has not yet
 * run ({@link ensureCurrentWeekDatasetSnapshot}). The insert is
 * `INSERT OR IGNORE` on the period's primary key, so a week already saved —
 * every past week — is never overwritten, even by a re-run or a second
 * isolate. The table name is unchanged so the existing D1 table keeps
 * working without a migration.
 *
 * Every save also writes one `scraper_log` row (job `elo-weekly-snapshot`)
 * naming the week and team counts. Each statement is awaited on its own:
 * D1's `db.batch()` binds the prepared statement a query builder carries, and
 * a raw `db.run(sql…)` has none, so batching those throws (`reading 'bind'`)
 * and the week never lands. Days that find the week already saved only read.
 *
 * Created on first use: the app has no tracked migrations (see
 * `lib/database/ensure-columns.ts`).
 */

import { sql } from "drizzle-orm";
import { clearExtinctionCache, loadRankingDataset, type RankingDatasetId } from "@debate-ai/rankings";
import {
  ELO_HISTORY_DATASETS,
  buildEloSnapshot,
  eloHistoryFor,
  eloPeriodOrder,
  eloSnapshotWeek,
  type EloHistory,
  type EloSnapshotTeams,
} from "@debate-ai/rankings/src/leaderboard/eloHistory";
import type { RankingEntry } from "@debate-ai/rankings/src/types";
import type { getDBFromContext } from "@/lib/database/context";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

/** The `scraper_log` job name of the weekly save. */
export const ELO_SNAPSHOT_JOB = "elo-weekly-snapshot";

const CREATE_SNAPSHOTS_SQL = `CREATE TABLE IF NOT EXISTS "elo_monthly_snapshots" (
  "month" text NOT NULL,
  "dataset" text NOT NULL,
  "captured_at" integer NOT NULL,
  "teams" integer NOT NULL,
  "body" text NOT NULL,
  PRIMARY KEY ("month", "dataset")
)`;

const CREATE_LOG_SQL = `CREATE TABLE IF NOT EXISTS "scraper_log" (
  "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  "job" text NOT NULL,
  "ran_at" integer NOT NULL,
  "detail" text NOT NULL
)`;

let tablesReady: Promise<void> | null = null;

function ensureTables(db: Database): Promise<void> {
  tablesReady ??= (async () => {
    await db.run(sql.raw(CREATE_SNAPSHOTS_SQL));
    await db.run(sql.raw(CREATE_LOG_SQL));
  })().catch((error) => {
    tablesReady = null;
    throw error;
  });
  return tablesReady;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Where the cron gets each dataset's live entries; injectable for tests. */
export type EloSnapshotSource = (id: RankingDatasetId) => Promise<readonly RankingEntry[]>;

/** The live ratings, loaded fresh. */
export const defaultEloSnapshotSource: EloSnapshotSource = async (id) => {
  clearExtinctionCache();
  return (await loadRankingDataset(id)).entries;
};

/** What a run did. */
export interface EloSnapshotResult {
  month: string;
  /** Datasets saved this run, with their team counts. */
  saved: { dataset: RankingDatasetId; teams: number }[];
  /** Datasets that could not load; tomorrow's run tries them again. */
  failed: RankingDatasetId[];
}

/**
 * The daily cron's job: on the first run of an ISO week, saves every dataset
 * not yet saved for that week, and logs the save. Later runs that week find
 * every dataset saved and stop after one read. A dataset that fails to load
 * is retried the next day (still the same week's snapshot).
 *
 * @returns What was saved, or null when the week was already complete.
 */
export async function runWeeklyEloSnapshot(
  db: Database,
  source: EloSnapshotSource = defaultEloSnapshotSource,
  now: number = nowSeconds(),
): Promise<EloSnapshotResult | null> {
  await ensureTables(db);
  const month = eloSnapshotWeek(now);
  const done = new Set(
    ((await db.all(sql`SELECT dataset FROM elo_monthly_snapshots WHERE month = ${month}`)) as { dataset: string }[]).map(
      (row) => row.dataset,
    ),
  );
  const due = ELO_HISTORY_DATASETS.filter((id) => !done.has(id));
  if (due.length === 0) return null;

  const saved: EloSnapshotResult["saved"] = [];
  const failed: RankingDatasetId[] = [];
  const statements = [];
  for (const dataset of due) {
    try {
      const teams = buildEloSnapshot(await source(dataset));
      const count = Object.keys(teams).length;
      if (count === 0) {
        failed.push(dataset);
        continue;
      }
      statements.push(
        db.run(
          sql`INSERT OR IGNORE INTO elo_monthly_snapshots (month, dataset, captured_at, teams, body)
              VALUES (${month}, ${dataset}, ${now}, ${count}, ${JSON.stringify(teams)})`,
        ),
      );
      saved.push({ dataset, teams: count });
    } catch (error) {
      console.error("[elo-snapshot] could not load", dataset, error);
      failed.push(dataset);
    }
  }
  if (saved.length === 0) return { month, saved, failed };

  const detail = JSON.stringify({ month, saved, failed });
  statements.push(
    db.run(sql`INSERT INTO scraper_log (job, ran_at, detail) VALUES (${ELO_SNAPSHOT_JOB}, ${now}, ${detail})`),
  );
  // Await each write. A D1 batch of these raw `sql` runs throws before any row is stored.
  for (const statement of statements) await statement;
  monthsCache.clear();
  return { month, saved, failed };
}

/** In-flight lazy saves, so two team-page loads of the same week share one scrape. */
const inflightWeekSaves = new Map<string, Promise<void>>();

/**
 * Saves this ISO week's rating and rank for one dataset when that week is
 * still missing. Team and school pages call this through
 * `/api/rankings/elo-history`, so a week is recorded even when the daily
 * cron has not run. A week already saved is left alone.
 */
export async function ensureCurrentWeekDatasetSnapshot(
  db: Database,
  dataset: RankingDatasetId,
  source: EloSnapshotSource = defaultEloSnapshotSource,
  now: number = nowSeconds(),
): Promise<void> {
  await ensureTables(db);
  const month = eloSnapshotWeek(now);
  const key = `${month}:${dataset}`;
  const pending = inflightWeekSaves.get(key);
  if (pending) {
    await pending;
    return;
  }
  const work = (async () => {
    const [row] = (await db.all(
      sql`SELECT dataset FROM elo_monthly_snapshots WHERE month = ${month} AND dataset = ${dataset} LIMIT 1`,
    )) as { dataset: string }[];
    if (row) return;
    const teams = buildEloSnapshot(await source(dataset));
    const count = Object.keys(teams).length;
    if (count === 0) return;
    await db.run(
      sql`INSERT OR IGNORE INTO elo_monthly_snapshots (month, dataset, captured_at, teams, body)
          VALUES (${month}, ${dataset}, ${now}, ${count}, ${JSON.stringify(teams)})`,
    );
    await db.run(
      sql`INSERT INTO scraper_log (job, ran_at, detail) VALUES (${ELO_SNAPSHOT_JOB}, ${now}, ${JSON.stringify({
        month,
        saved: [{ dataset, teams: count }],
        failed: [],
        via: "history",
      })})`,
    );
    monthsCache.delete(dataset);
  })().finally(() => {
    inflightWeekSaves.delete(key);
  });
  inflightWeekSaves.set(key, work);
  await work;
}

/** Saved periods per dataset, kept per isolate: a week never changes once saved. */
const monthsCache = new Map<RankingDatasetId, { at: number; months: Promise<{ month: string; teams: EloSnapshotTeams }[]> }>();

/** How long an isolate trusts its copy before checking for a new week. */
const MONTHS_CACHE_SECONDS = 6 * 60 * 60;

async function readMonths(db: Database, dataset: RankingDatasetId) {
  await ensureTables(db);
  const rows = (await db.all(
    sql`SELECT month, body FROM elo_monthly_snapshots WHERE dataset = ${dataset}`,
  )) as { month: string; body: string }[];
  return rows
    .flatMap((row) => {
      try {
        const teams = JSON.parse(row.body) as EloSnapshotTeams;
        return teams && typeof teams === "object" ? [{ month: row.month, teams }] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => eloPeriodOrder(a.month).localeCompare(eloPeriodOrder(b.month)));
}

/** The saved periods of `keys` in `dataset` (teams with none are left out). */
export async function readEloHistory(
  db: Database,
  dataset: RankingDatasetId,
  keys: readonly string[],
  now: number = nowSeconds(),
): Promise<EloHistory> {
  let cached = monthsCache.get(dataset);
  if (!cached || now - cached.at > MONTHS_CACHE_SECONDS) {
    cached = { at: now, months: readMonths(db, dataset) };
    cached.months.catch(() => monthsCache.delete(dataset));
    monthsCache.set(dataset, cached);
  }
  return eloHistoryFor(await cached.months, keys);
}

/** Drops the per-isolate cache (tests). */
export function clearEloHistoryMonthsCache(): void {
  monthsCache.clear();
  inflightWeekSaves.clear();
}
