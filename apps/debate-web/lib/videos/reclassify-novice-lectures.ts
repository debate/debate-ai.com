/**
 * @fileoverview Bulk re-file for lectures sitting in Novice & Introductory.
 *
 * The Novice shelf historically caught anything with "intro" / "basics" in the
 * title, plus hundreds of tournament round recordings that never got a debate
 * `style`. This pass:
 *
 * 1. Promotes clear tournament round titles into Rounds (sets `style`, clears
 *    category) via {@link looksLikeTournamentRoundTitle} + `parseDebateStyle`.
 * 2. Re-runs {@link classifyLecture} on the rest and moves them when the
 *    improved classifier picks a more specific shelf.
 *
 * Admin-edited rows are skipped. Work is paged by `video_id` for Worker limits.
 * @module lib/videos/reclassify-novice-lectures
 */

import { and, asc, eq, gt, isNull } from "drizzle-orm";
import {
  classifyLecture,
  looksLikeTournamentRoundTitle,
  type LectureCategory,
} from "@debate-ai/videos/src/data/lecture-classifier";
import { normalizeCategoryKey } from "@debate-ai/videos/src/data/video-rows";
import { parseDebateStyle } from "@debate-ai/videos-admin/src/sync/youtube/parsers/round-parsers";
import { videos } from "@/lib/database/schema";
import { updateLibraryVideo } from "./admin-library";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const NOVICE_LABEL = "Novice & Introductory";
const NOVICE_KEY = normalizeCategoryKey(NOVICE_LABEL);

export interface ReclassifyNoviceOptions {
  /** Resume after this `video_id` (the previous call's `nextCursor`). */
  after?: string | null;
  limit?: number;
  /**
   * When true, classify and report without writing. Useful for before/after
   * counts before an admin commits the pass.
   */
  dryRun?: boolean;
}

export interface ReclassifyNoviceResult {
  /** Lectures this page moved off Novice (category change or round promotion). */
  updated: Array<{
    videoId: string;
    title: string;
    from: string | null;
    to: LectureCategory | string;
    /** Set when the video was promoted into Rounds. */
    style?: number;
  }>;
  /** Lectures that still classify as Novice (left alone). */
  stillNovice: number;
  /** Admin-edited rows skipped on this page. */
  skippedAdminEdited: number;
  /** Pass as `after` to continue, or `null` when every match is done. */
  nextCursor: string | null;
  /** Destination counts for this page's updates only. */
  destinations: Record<string, number>;
}

function noviceCondition() {
  return and(isNull(videos.style), eq(videos.categoryKey, NOVICE_KEY))!;
}

/**
 * Reclassifies one page of Novice & Introductory lectures.
 *
 * @param db - Drizzle handle bound to D1 (or SQLite in tests).
 * @param options - Paging and dry-run flags.
 */
export async function reclassifyNoviceLectures(
  db: any,
  options: ReclassifyNoviceOptions = {},
): Promise<ReclassifyNoviceResult> {
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const dryRun = options.dryRun === true;

  const rows: Array<{
    videoId: string;
    title: string;
    channel: string;
    description: string;
    category: string | null;
    categoryKey: string | null;
    adminEdited: boolean;
  }> = await db
    .select({
      videoId: videos.videoId,
      title: videos.title,
      channel: videos.channel,
      description: videos.description,
      category: videos.category,
      categoryKey: videos.categoryKey,
      adminEdited: videos.adminEdited,
    })
    .from(videos)
    .where(
      options.after
        ? and(noviceCondition(), gt(videos.videoId, options.after))
        : noviceCondition(),
    )
    .orderBy(asc(videos.videoId))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const result: ReclassifyNoviceResult = {
    updated: [],
    stillNovice: 0,
    skippedAdminEdited: 0,
    nextCursor: rows.length > limit ? page[page.length - 1].videoId : null,
    destinations: {},
  };

  for (const row of page) {
    if (row.adminEdited) {
      result.skippedAdminEdited += 1;
      continue;
    }

    const title = row.title ?? "";
    const channel = row.channel ?? "";
    const description = row.description ?? "";

    if (looksLikeTournamentRoundTitle(title)) {
      const style = parseDebateStyle(title, channel);
      if (!dryRun) {
        await updateLibraryVideo(db, row.videoId, {
          style,
          category: null,
          categoryKey: null,
        });
      }
      const to = `round:style=${style}`;
      result.updated.push({
        videoId: row.videoId,
        title,
        from: row.category,
        to,
        style,
      });
      result.destinations[to] = (result.destinations[to] ?? 0) + 1;
      continue;
    }

    const next = classifyLecture(title, description, channel);
    if (next === NOVICE_LABEL) {
      result.stillNovice += 1;
      continue;
    }
    const key = normalizeCategoryKey(next);
    if (!dryRun) {
      await updateLibraryVideo(db, row.videoId, { category: next, categoryKey: key, style: null });
    }
    result.updated.push({
      videoId: row.videoId,
      title,
      from: row.category,
      to: next,
    });
    result.destinations[next] = (result.destinations[next] ?? 0) + 1;
  }

  return result;
}
