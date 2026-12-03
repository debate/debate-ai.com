/**
 * @fileoverview Bulk re-file for lectures sitting in Miscellaneous: rows with
 * no debate style whose category is missing, unknown, or already
 * "Miscellaneous". Re-runs {@link classifyLecture} on the stored title,
 * description and channel, and writes the shelf when it is no longer Misc.
 *
 * Admin-edited rows are skipped so a hand-placed category is not overwritten.
 * Work is paged by `video_id` (`after` + `limit`) for Worker subrequest limits.
 * @module lib/videos/reclassify-unsorted-lectures
 */

import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import {
  classifyLecture,
  MISCELLANEOUS_CATEGORY,
  type LectureCategory,
} from "@debate-ai/videos/src/data/lecture-classifier";
import {
  KNOWN_LECTURE_CATEGORY_KEYS,
  MISCELLANEOUS_CATEGORY_KEY,
  normalizeCategoryKey,
} from "@debate-ai/videos/src/data/video-rows";
import { videos } from "@/lib/database/schema";
import { updateLibraryVideo } from "./admin-library";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

export interface ReclassifyUnsortedOptions {
  /** Resume after this `video_id` (the previous call's `nextCursor`). */
  after?: string | null;
  limit?: number;
  /**
   * When true, classify and report without writing. Useful for before/after
   * counts before an admin commits the pass.
   */
  dryRun?: boolean;
}

export interface ReclassifyUnsortedResult {
  /** Lectures this page moved off Miscellaneous. */
  updated: Array<{ videoId: string; title: string; from: string | null; to: LectureCategory | string }>;
  /** Lectures that still classify as Miscellaneous (left alone). */
  stillMisc: number;
  /** Admin-edited rows skipped on this page. */
  skippedAdminEdited: number;
  /** Pass as `after` to continue, or `null` when every match is done. */
  nextCursor: string | null;
  /** Destination counts for this page's updates only. */
  destinations: Record<string, number>;
}

/**
 * Lectures that show under Miscellaneous at read time: no style, and no known
 * category (or already filed as Miscellaneous).
 */
function unsortedOrMiscCondition() {
  const known = sql.raw(
    KNOWN_LECTURE_CATEGORY_KEYS.map((key) => `'${key.replace(/'/g, "''")}'`).join(", "),
  );
  return and(
    isNull(videos.style),
    or(
      isNull(videos.categoryKey),
      eq(videos.categoryKey, MISCELLANEOUS_CATEGORY_KEY),
      sql`${videos.categoryKey} NOT IN (${known})`,
    ),
  )!;
}

/**
 * Reclassifies one page of Miscellaneous / unsorted lectures.
 *
 * @param db - Drizzle handle bound to D1 (or SQLite in tests).
 * @param options - Paging and dry-run flags.
 */
export async function reclassifyUnsortedLectures(
  db: any,
  options: ReclassifyUnsortedOptions = {},
): Promise<ReclassifyUnsortedResult> {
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
        ? and(unsortedOrMiscCondition(), gt(videos.videoId, options.after))
        : unsortedOrMiscCondition(),
    )
    .orderBy(asc(videos.videoId))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const result: ReclassifyUnsortedResult = {
    updated: [],
    stillMisc: 0,
    skippedAdminEdited: 0,
    nextCursor: rows.length > limit ? page[page.length - 1].videoId : null,
    destinations: {},
  };

  for (const row of page) {
    if (row.adminEdited) {
      result.skippedAdminEdited += 1;
      continue;
    }
    const next = classifyLecture(row.title ?? "", row.description ?? "", row.channel);
    if (next === MISCELLANEOUS_CATEGORY) {
      result.stillMisc += 1;
      continue;
    }
    const key = normalizeCategoryKey(next);
    if (!dryRun) {
      await updateLibraryVideo(db, row.videoId, { category: next, categoryKey: key, style: null });
    }
    result.updated.push({
      videoId: row.videoId,
      title: row.title,
      from: row.category,
      to: next,
    });
    result.destinations[next] = (result.destinations[next] ?? 0) + 1;
  }

  return result;
}
