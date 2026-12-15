/**
 * @fileoverview Bulk repair for tournament rounds misfiled as lectures.
 *
 * Two passes, matching migration `0015_reclassify_lecture_rounds.sql`:
 *
 * 1. Clear leftover lecture `category` / `category_key` on rows that already
 *    have a numeric debate `style`, except dual-shelf format collections
 *    (WSD / ACC / Parli / Congress in {@link STYLE_FOR_CATEGORY_KEY}).
 * 2. Promote style-null titles that {@link looksLikeTournamentRoundTitle}
 *    recognises into Rounds (`style` from {@link parseDebateStyle}, category
 *    cleared, `source = round`).
 *
 * Admin-edited rows are still updated for pass 1 (hybrids are usually
 * admin-edited already). Pass 2 skips admin-edited style-null rows so a
 * deliberate lecture filing stays put. Work is paged by `video_id`.
 * @module lib/videos/reclassify-lecture-rounds
 */

import { and, asc, gt, isNotNull, isNull, notInArray } from "drizzle-orm";
import { looksLikeTournamentRoundTitle } from "@debate-ai/videos/src/data/lecture-classifier";
import { STYLE_FOR_CATEGORY_KEY } from "@debate-ai/videos/src/data/video-query";
import { parseDebateStyle } from "@debate-ai/videos-admin/src/sync/youtube/parsers/round-parsers";
import { videos } from "@/lib/database/schema";
import { updateLibraryVideo } from "./admin-library";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

const DUAL_SHELF_KEYS = Object.keys(STYLE_FOR_CATEGORY_KEY);

export interface ReclassifyLectureRoundsOptions {
  /** Resume after this `video_id` (the previous call's `nextCursor`). */
  after?: string | null;
  limit?: number;
  /**
   * When true, classify and report without writing. Useful for before/after
   * counts before an admin commits the pass.
   */
  dryRun?: boolean;
  /**
   * Which pass to run. Defaults to both: clear hybrids first, then promote
   * style-null tournament titles.
   */
  mode?: "clear-hybrids" | "promote-rounds" | "all";
}

export interface ReclassifyLectureRoundsResult {
  /** Rows this page changed (or would change on a dry run). */
  updated: Array<{
    videoId: string;
    title: string;
    action: "clear-category" | "promote-round";
    style?: number | null;
    fromCategory: string | null;
  }>;
  /** Pass as `after` to continue, or `null` when every match is done. */
  nextCursor: string | null;
  /** Destination counts for this page's updates only. */
  destinations: Record<string, number>;
}

/**
 * Reclassifies one page of misfiled lecture rounds.
 *
 * @param db - Drizzle handle bound to D1 (or SQLite in tests).
 * @param options - Paging, dry-run, and which pass to run.
 */
export async function reclassifyLectureRounds(
  db: any,
  options: ReclassifyLectureRoundsOptions = {},
): Promise<ReclassifyLectureRoundsResult> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const dryRun = options.dryRun === true;
  const mode = options.mode ?? "all";

  const result: ReclassifyLectureRoundsResult = {
    updated: [],
    nextCursor: null,
    destinations: {},
  };

  if (mode === "clear-hybrids" || mode === "all") {
    const hybrids = await pageHybridRows(db, options.after, limit);
    const page = hybrids.slice(0, limit);
    result.nextCursor = hybrids.length > limit ? page[page.length - 1].videoId : null;

    for (const row of page) {
      if (!dryRun) {
        await updateLibraryVideo(db, row.videoId, {
          category: null,
          categoryKey: null,
          // Keep style; force source to round when it was still labelled lecture.
          source: "round",
        });
      }
      const action = "clear-category" as const;
      result.updated.push({
        videoId: row.videoId,
        title: row.title ?? "",
        action,
        style: row.style,
        fromCategory: row.categoryKey,
      });
      result.destinations[action] = (result.destinations[action] ?? 0) + 1;
    }

    // When clearing alone, stop after this page. Combined mode continues to
    // promote only once every hybrid is cleared (no nextCursor).
    if (mode === "clear-hybrids" || result.nextCursor) return result;
  }

  if (mode === "promote-rounds" || mode === "all") {
    const after = mode === "all" ? null : options.after;
    const candidates = await pageStyleNullRows(db, after, limit);
    const page = candidates.slice(0, limit);
    result.nextCursor = candidates.length > limit ? page[page.length - 1].videoId : null;

    for (const row of page) {
      if (row.adminEdited) continue;
      const title = row.title ?? "";
      if (!looksLikeTournamentRoundTitle(title)) continue;

      const style = parseDebateStyle(title, row.channel ?? "");
      if (!dryRun) {
        await updateLibraryVideo(db, row.videoId, {
          style,
          category: null,
          categoryKey: null,
          source: "round",
        });
      }
      const action = "promote-round" as const;
      const to = `round:style=${style}`;
      result.updated.push({
        videoId: row.videoId,
        title,
        action,
        style,
        fromCategory: row.categoryKey,
      });
      result.destinations[to] = (result.destinations[to] ?? 0) + 1;
    }
  }

  return result;
}

async function pageHybridRows(
  db: any,
  after: string | null | undefined,
  limit: number,
): Promise<
  Array<{
    videoId: string;
    title: string | null;
    style: number | null;
    categoryKey: string | null;
  }>
> {
  const conditions = [
    isNotNull(videos.style),
    isNotNull(videos.categoryKey),
    notInArray(videos.categoryKey, DUAL_SHELF_KEYS),
  ];
  if (after) conditions.push(gt(videos.videoId, after));

  return db
    .select({
      videoId: videos.videoId,
      title: videos.title,
      style: videos.style,
      categoryKey: videos.categoryKey,
    })
    .from(videos)
    .where(and(...conditions))
    .orderBy(asc(videos.videoId))
    .limit(limit + 1);
}

async function pageStyleNullRows(
  db: any,
  after: string | null | undefined,
  limit: number,
): Promise<
  Array<{
    videoId: string;
    title: string | null;
    channel: string | null;
    categoryKey: string | null;
    adminEdited: boolean | null;
  }>
> {
  const conditions = [isNull(videos.style)];
  if (after) conditions.push(gt(videos.videoId, after));

  return db
    .select({
      videoId: videos.videoId,
      title: videos.title,
      channel: videos.channel,
      categoryKey: videos.categoryKey,
      adminEdited: videos.adminEdited,
    })
    .from(videos)
    .where(and(...conditions))
    .orderBy(asc(videos.videoId))
    .limit(limit + 1);
}
