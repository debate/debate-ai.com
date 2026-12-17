/**
 * @fileoverview Bulk re-file for Topic Lectures and NSDA Speech shelves after
 * the format / speech-event split: re-runs {@link classifyLecture} and moves
 * a row when the improved classifier picks a more specific shelf.
 *
 * Admin-edited rows are skipped. Work is paged by `video_id` for Worker limits.
 * @module lib/videos/reclassify-topic-nsda-lectures
 */

import { and, asc, gt, inArray, isNull } from "drizzle-orm";
import {
  classifyLecture,
  NSDA_LECTURE_CATEGORY,
  TOPIC_LECTURE_CATEGORY,
  type LectureCategory,
} from "@debate-ai/videos/src/data/lecture-classifier";
import { normalizeCategoryKey } from "@debate-ai/videos/src/data/video-rows";
import { videos } from "@/lib/database/schema";
import { updateLibraryVideo } from "./admin-library";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/** Shelves this pass re-reads: the two overcrowded buckets plus the legacy PF/LD merge. */
const SOURCE_KEYS = [
  normalizeCategoryKey(TOPIC_LECTURE_CATEGORY),
  normalizeCategoryKey(NSDA_LECTURE_CATEGORY),
  normalizeCategoryKey("PF & LD Topic Analysis"),
  normalizeCategoryKey("Topic Analysis"),
] as const;

export interface ReclassifyTopicNsdaOptions {
  /** Resume after this `video_id` (the previous call's `nextCursor`). */
  after?: string | null;
  limit?: number;
  /**
   * When true, classify and report without writing. Useful for before/after
   * counts before an admin commits the pass.
   */
  dryRun?: boolean;
}

export interface ReclassifyTopicNsdaResult {
  /** Lectures this page moved off their source shelf. */
  updated: Array<{ videoId: string; title: string; from: string | null; to: LectureCategory | string }>;
  /** Lectures that still classify as their current shelf (left alone). */
  unchanged: number;
  /** Admin-edited rows skipped on this page. */
  skippedAdminEdited: number;
  /** Pass as `after` to continue, or `null` when every match is done. */
  nextCursor: string | null;
  /** Destination counts for this page's updates only. */
  destinations: Record<string, number>;
}

function sourceCondition() {
  return and(isNull(videos.style), inArray(videos.categoryKey, [...SOURCE_KEYS]))!;
}

/**
 * Reclassifies one page of Topic Lectures / NSDA Speech / legacy topic shelves.
 *
 * @param db - Drizzle handle bound to D1 (or SQLite in tests).
 * @param options - Paging and dry-run flags.
 */
export async function reclassifyTopicNsdaLectures(
  db: any,
  options: ReclassifyTopicNsdaOptions = {},
): Promise<ReclassifyTopicNsdaResult> {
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
        ? and(sourceCondition(), gt(videos.videoId, options.after))
        : sourceCondition(),
    )
    .orderBy(asc(videos.videoId))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const result: ReclassifyTopicNsdaResult = {
    updated: [],
    unchanged: 0,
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
    const next = classifyLecture(title, row.description ?? "", row.channel);
    const nextKey = normalizeCategoryKey(next);
    const currentKey = normalizeCategoryKey(row.categoryKey ?? row.category ?? "");
    if (nextKey === currentKey) {
      result.unchanged += 1;
      continue;
    }

    if (!dryRun) {
      await updateLibraryVideo(db, row.videoId, { category: next, categoryKey: nextKey, style: null });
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
