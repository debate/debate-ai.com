/**
 * @fileoverview Matches every round video to a tournament bracket on College
 * Debate Results or Tabroom and saves the match on the video row.
 *
 * One small batch per call so a Worker stays inside its subrequest budget;
 * the admin card calls it until `remaining` is 0. Matching is
 * `@debate-ai/videos-admin/src/lib/tournament-brackets.ts`. A unique
 * tournament name in the video's season is saved; ambiguous names are left
 * unmatched. The round-results columns (`results_*`) are not touched.
 *
 * Resumable: a row counts as done once `bracket_checked_at` is at or after
 * the run's `since`. `since = 0` finishes rows never checked.
 * @module lib/videos/fill-tournament-brackets
 */

import { sql } from "drizzle-orm";
import {
  RequestBudgetExceeded,
  createBudgetedFetcher,
} from "@debate-ai/videos-admin/src/lib/college-results";
import { matchVideoTournament, type BracketMatch } from "@debate-ai/videos-admin/src/lib/tournament-brackets";
import { sqlLiteral } from "@debate-ai/videos-admin/src/sync/videos/video-seed-sql";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { chunkStatements } from "@/lib/database/query-budget";
import { videos } from "@/lib/database/schema";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Rows per call. Matching shares a season's tournament list across the batch. */
export const DEFAULT_BATCH_SIZE = 20;
/** Requests per call — a Tabroom season list is several pages. */
export const DEFAULT_MAX_REQUESTS = 40;
export const DEFAULT_REQUEST_DELAY_MS = 120;

/** Rounds with a tournament name, in a format College Debate Results or Tabroom covers. */
export const BRACKET_ELIGIBLE =
  `"style" IN (1, 2, 3, 4, 8) AND "source" = 'round' AND "tournament" IS NOT NULL AND "tournament" != ''`;

export interface FillTournamentBracketsOptions {
  since?: number;
  batchSize?: number;
  maxRequests?: number;
  requestDelayMs?: number;
  fetchImpl?: typeof fetch;
  tabroomFetchImpl?: FetchLike;
  now?: number;
}

export interface FillTournamentBracketsResult {
  checked: number;
  statuses: Record<string, number>;
  remaining: number;
  total: number;
  requests: number;
}

interface BracketRow {
  videoId: string;
  style: number | null;
  tournament: string;
  seasonYear: number | null;
  publishedAt: string | null;
}

const rowsOf = (result: unknown): Record<string, unknown>[] =>
  (Array.isArray(result) ? result : ((result as { results?: unknown[] })?.results ?? [])) as Record<string, unknown>[];

async function count(db: Db, where: string): Promise<number> {
  const rows = rowsOf(await db.all(sql.raw(`SELECT COUNT(*) AS n FROM "videos" WHERE ${where}`)));
  return Number(rows[0]?.n ?? 0);
}

/** The UPDATE for one video's bracket match. */
export function bracketMatchUpdateSql(videoId: string, match: BracketMatch, checkedAt: number): string {
  const matched = match.status === "matched";
  const sets = [
    `"bracket_status" = ${sqlLiteral(match.status)}`,
    `"bracket_source" = ${sqlLiteral(matched ? match.source : null)}`,
    `"bracket_tournament_id" = ${matched && match.tournamentId != null ? match.tournamentId : "NULL"}`,
    `"bracket_checked_at" = ${checkedAt}`,
  ];
  // Keep the existing results tournament id in step when this match is unique
  // and the round-results fill has not already stored one.
  if (matched && match.tournamentId != null) {
    sets.push(`"results_tournament_id" = COALESCE("results_tournament_id", ${match.tournamentId})`);
  }
  return `UPDATE "videos" SET ${sets.join(", ")} WHERE "video_id" = ${sqlLiteral(videoId)}`;
}

/** Matches and saves one batch of round videos. */
export async function fillTournamentBrackets(
  db: Db,
  options: FillTournamentBracketsOptions = {},
): Promise<FillTournamentBracketsResult> {
  await ensureTableColumns(db, videos);
  const since = Math.max(0, Math.floor(options.since ?? 0));
  const pending = `${BRACKET_ELIGIBLE} AND ("bracket_checked_at" IS NULL OR "bracket_checked_at" < ${since})`;
  const batchSize = Math.min(Math.max(1, options.batchSize ?? DEFAULT_BATCH_SIZE), 50);

  const rows = rowsOf(
    await db.all(
      sql.raw(
        `SELECT "video_id" AS videoId, "style", "tournament", "season_year" AS seasonYear, "published_at" AS publishedAt FROM "videos" WHERE ${pending} ORDER BY "season_year" DESC, "tournament", "video_id" LIMIT ${batchSize}`,
      ),
    ),
  ) as unknown as BracketRow[];

  const collegeFetcher = createBudgetedFetcher(options.fetchImpl ?? fetch, {
    maxRequests: options.maxRequests ?? DEFAULT_MAX_REQUESTS,
    delayMs: options.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS,
  });
  const tabroomFetcher = createBudgetedFetcher(options.tabroomFetchImpl ?? options.fetchImpl ?? fetch, {
    maxRequests: options.maxRequests ?? DEFAULT_MAX_REQUESTS,
    delayMs: options.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS,
  });
  const checkedAt = options.now ?? Math.floor(Date.now() / 1000);
  const statuses: Record<string, number> = {};
  const statements: string[] = [];

  for (const row of rows) {
    let match: BracketMatch;
    const fetcher = row.style === 4 ? collegeFetcher : tabroomFetcher;
    try {
      match = await matchVideoTournament(
        {
          style: row.style,
          tournament: row.tournament,
          seasonYear: row.seasonYear,
          publishedAt: row.publishedAt,
        },
        fetcher,
      );
    } catch (error) {
      if (error instanceof RequestBudgetExceeded && statements.length > 0) break;
      match = {
        status: "error",
        message: error instanceof Error ? error.message : "Match failed",
        source: null,
        tournamentId: null,
        tournamentName: null,
        url: null,
        candidates: [],
      };
    }
    statuses[match.status] = (statuses[match.status] ?? 0) + 1;
    statements.push(bracketMatchUpdateSql(row.videoId, match, checkedAt));
  }

  for (const batch of chunkStatements(statements)) await db.batch(batch.map((statement) => db.run(sql.raw(statement))));

  const [remaining, total] = await Promise.all([count(db, pending), count(db, BRACKET_ELIGIBLE)]);
  return {
    checked: statements.length,
    statuses,
    remaining,
    total,
    requests: collegeFetcher.requests() + tabroomFetcher.requests(),
  };
}

export const BRACKET_LIST_STATUSES = ["matched", "not_found", "ambiguous", "error"] as const;
export type BracketListStatus = (typeof BRACKET_LIST_STATUSES)[number];

export interface BracketListRow {
  videoId: string;
  title: string;
  tournament: string | null;
  roundLevel: string | null;
  seasonYear: number | null;
  style: number | null;
  status: string;
  source: string | null;
  tournamentId: number | null;
  checkedAt: number | null;
}

export const MAX_LISTED_ROWS = 500;

/** Rounds whose last bracket match ended in one of `statuses`. */
export async function listTournamentBracketRows(
  db: Db,
  statuses: readonly string[],
): Promise<{ rows: BracketListRow[]; total: number }> {
  await ensureTableColumns(db, videos);
  const wanted = statuses.filter((status): status is BracketListStatus => (BRACKET_LIST_STATUSES as readonly string[]).includes(status));
  if (wanted.length === 0) return { rows: [], total: 0 };
  const where = `${BRACKET_ELIGIBLE} AND "bracket_status" IN (${wanted.map((status) => sqlLiteral(status)).join(", ")})`;
  const [rows, total] = await Promise.all([
    db.all(
      sql.raw(
        `SELECT "video_id" AS videoId, "title", "tournament", "round_level" AS roundLevel, "season_year" AS seasonYear, "style", "bracket_status" AS status, "bracket_source" AS source, "bracket_tournament_id" AS tournamentId, "bracket_checked_at" AS checkedAt FROM "videos" WHERE ${where} ORDER BY "season_year" DESC, "tournament", "video_id" LIMIT ${MAX_LISTED_ROWS}`,
      ),
    ),
    count(db, where),
  ]);
  return { rows: rowsOf(rows) as unknown as BracketListRow[], total };
}
