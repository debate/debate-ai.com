/**
 * @fileoverview Site-wide Overview estimate metrics for `/admin#overview`.
 *
 * Pulls measured counts where D1 / rankings data exists (hosted tournaments,
 * guest watch uniques, Tabroom judges on hosted events, ranking roster sizes).
 * When a true monthly series is not stored, the tile is still returned with
 * `source: "estimate"` and copy that says so — never a silent fake number.
 */

import { sql } from "drizzle-orm";
import { count, gte } from "drizzle-orm";
import { currentRankingSeasonYear, loadCsvRankingDataset } from "@debate-ai/rankings";
import { judgeParadigms } from "@/lib/database/schema";
import { ensureGuestWatchTable } from "@/lib/videos/guest-watch-store";

type Db = {
  all: (query: unknown) => Promise<unknown[]>;
  select: (...args: any[]) => any;
};

export type EstimateSource = "measured" | "estimate";

export interface OverviewEstimateMetric {
  key: string;
  label: string;
  /** Formatted for display; null means show an em dash. */
  value: number | null;
  period: string;
  source: EstimateSource;
  description: string;
}

export interface OverviewEstimates {
  generatedAt: string;
  seasonLabel: string;
  metrics: OverviewEstimateMetric[];
}

/**
 * Debate season window (Jul 1 rollover — same as {@link currentRankingSeasonYear}).
 * The returned year is the season *end* year; the start date is Aug 1 of end−1.
 */
function seasonWindow(now = new Date()) {
  const seasonEndYear = currentRankingSeasonYear(now);
  const seasonStartYear = seasonEndYear - 1;
  const seasonStart = new Date(Date.UTC(seasonStartYear, 6, 1));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return {
    seasonEndYear,
    seasonStartYear,
    seasonLabel: `${seasonStartYear}–${String(seasonEndYear).slice(-2)}`,
    seasonStartIso: seasonStart.toISOString(),
    monthStartIso: monthStart.toISOString(),
    monthStartUnix: Math.floor(monthStart.getTime() / 1000),
    thirtyDaysAgoUnix: Math.floor(now.getTime() / 1000) - 30 * 24 * 60 * 60,
    thirtyDaysAgoIso: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/** Raw Tabroom/hosted reads — missing tables return empty rather than throwing. */
async function tabroomCount(db: Db, query: ReturnType<typeof sql>): Promise<number | null> {
  try {
    const rows = (await db.all(query)) as Array<{ n: number }>;
    return Number(rows[0]?.n ?? 0);
  } catch (error) {
    if (/no such table/i.test(String((error as Error)?.message) + String((error as { cause?: unknown })?.cause))) {
      return null;
    }
    throw error;
  }
}

async function hostedTournaments(db: Db, window: ReturnType<typeof seasonWindow>) {
  const [month, season] = await Promise.all([
    tabroomCount(
      db,
      sql`SELECT COUNT(*) AS n FROM tourn
          WHERE hidden = 0
            AND start IS NOT NULL
            AND start >= ${window.monthStartIso}`,
    ),
    tabroomCount(
      db,
      sql`SELECT COUNT(*) AS n FROM tourn
          WHERE hidden = 0
            AND start IS NOT NULL
            AND start >= ${window.seasonStartIso}`,
    ),
  ]);
  return { month, season };
}

async function guestUniquesThisMonth(corpusDb: Db, window: ReturnType<typeof seasonWindow>): Promise<number | null> {
  try {
    await ensureGuestWatchTable(corpusDb as Parameters<typeof ensureGuestWatchTable>[0]);
    const rows = (await corpusDb.all(
      sql`SELECT COUNT(DISTINCT ip_hash) AS n FROM guest_video_watches
          WHERE watched_at >= ${window.monthStartUnix}`,
    )) as Array<{ n: number }>;
    return Number(rows[0]?.n ?? 0);
  } catch (error) {
    if (/no such table/i.test(String((error as Error)?.message) + String((error as { cause?: unknown })?.cause))) {
      return null;
    }
    throw error;
  }
}

/**
 * Judges marked active on hosted tournaments whose start falls in the last
 * 30 days. Falls back to paradigm-cache rows synced in that window when the
 * Tabroom `judge` table is empty/missing.
 */
async function judgesActiveThisMonth(db: Db, window: ReturnType<typeof seasonWindow>): Promise<{
  value: number | null;
  source: EstimateSource;
  description: string;
}> {
  const hosted = await tabroomCount(
    db,
    sql`SELECT COUNT(DISTINCT j.id) AS n
        FROM judge j
        JOIN category c ON c.id = j.category
        JOIN tourn t ON t.id = c.tourn
        WHERE j.active = 1
          AND t.hidden = 0
          AND t.start IS NOT NULL
          AND t.start >= ${window.thirtyDaysAgoIso}`,
  );
  if (hosted !== null && hosted > 0) {
    return {
      value: hosted,
      source: "measured",
      description: "Distinct active judges on hosted Debate AI tournaments that started in the last 30 days.",
    };
  }

  try {
    const since = new Date(window.thirtyDaysAgoIso);
    const [row] = await db.select({ n: count() }).from(judgeParadigms).where(gte(judgeParadigms.syncedAt, since));
    return {
      value: Number(row?.n ?? 0),
      source: "estimate",
      description:
        "Estimate: Tabroom paradigm rows synced in the last 30 days (proxy when no hosted-tournament judge roster is available).",
    };
  } catch {
    return {
      value: hosted,
      source: hosted === null ? "estimate" : "measured",
      description:
        hosted === null
          ? "Estimate unavailable — hosted tournaments / paradigm cache tables are not present in this environment."
          : "Distinct active judges on hosted Debate AI tournaments that started in the last 30 days.",
    };
  }
}

async function rankingsRosterCounts(): Promise<{ teams: number; individuals: number }> {
  const [hspf, hscx, cpd, hsld] = await Promise.all([
    loadCsvRankingDataset("hspf"),
    loadCsvRankingDataset("hscx"),
    loadCsvRankingDataset("cpd"),
    loadCsvRankingDataset("hsld"),
  ]);
  return {
    teams: hspf.entries.length + hscx.entries.length + cpd.entries.length,
    individuals: hsld.entries.length,
  };
}

/**
 * Builds the Overview estimate strip. `db` is the app D1 (tournaments, judges);
 * `corpusDb` holds guest video watches.
 */
export async function loadOverviewEstimates(db: Db, corpusDb: Db, now = new Date()): Promise<OverviewEstimates> {
  const window = seasonWindow(now);
  const [tournaments, guests, judges, rankings] = await Promise.all([
    hostedTournaments(db, window),
    guestUniquesThisMonth(corpusDb, window),
    judgesActiveThisMonth(db, window),
    rankingsRosterCounts().catch(() => null),
  ]);

  const metrics: OverviewEstimateMetric[] = [
    {
      key: "tournamentsSeason",
      label: "Tournaments / season",
      value: tournaments.season,
      period: window.seasonLabel,
      source: tournaments.season === null ? "estimate" : "measured",
      description:
        tournaments.season === null
          ? "Estimate unavailable — hosted `tourn` table is not present here."
          : `Hosted Debate AI tournaments with a start date in the ${window.seasonLabel} season (Aug–Jul).`,
    },
    {
      key: "tournamentsMonth",
      label: "Tournaments / month",
      value: tournaments.month,
      period: "This calendar month",
      source: tournaments.month === null ? "estimate" : "measured",
      description:
        tournaments.month === null
          ? "Estimate unavailable — hosted `tourn` table is not present here."
          : "Hosted Debate AI tournaments whose start date falls in the current UTC calendar month.",
    },
    {
      key: "guestUniquesMonth",
      label: "Guest uniques / month",
      value: guests,
      period: "This calendar month",
      source: guests === null ? "estimate" : "measured",
      description:
        guests === null
          ? "Estimate unavailable — guest watch table is not present here."
          : "Distinct salted guest IPs that watched at least one video this UTC calendar month.",
    },
    {
      key: "judgesActiveMonth",
      label: "Judges active / month",
      value: judges.value,
      period: "Last 30 days",
      source: judges.source,
      description: judges.description,
    },
    {
      key: "activeTeams",
      label: "Active teams",
      value: rankings?.teams ?? null,
      period: `${window.seasonLabel} rankings`,
      source: rankings ? "measured" : "estimate",
      description: rankings
        ? "Ranked team entries in the current HSPF + HS Policy + College Policy CSV snapshots (season roster, not a monthly delta)."
        : "Estimate unavailable — rankings CSV snapshot failed to load.",
    },
    {
      key: "activeIndividuals",
      label: "Active individuals",
      value: rankings?.individuals ?? null,
      period: `${window.seasonLabel} rankings`,
      source: rankings ? "measured" : "estimate",
      description: rankings
        ? "Ranked HS LD (individual) entries in the current CSV snapshot (season roster, not a monthly delta)."
        : "Estimate unavailable — rankings CSV snapshot failed to load.",
    },
  ];

  return {
    generatedAt: now.toISOString(),
    seasonLabel: window.seasonLabel,
    metrics,
  };
}
