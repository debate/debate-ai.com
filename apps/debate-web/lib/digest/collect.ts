/**
 * @fileoverview Reads the candidate items of a digest from D1: Topic Starter
 * files created since the last send, and available round videos published
 * since then. The ordering, cap and format bucketing are in `build.ts`; this
 * only fetches.
 *
 * Neither table records when a *video* was added: `videos` has `published_ms`
 * (when it went up on YouTube) and an `updated_at` that view-count syncs keep
 * bumping, so `published_ms` stands in for "new". Files have a real
 * `created_at`.
 */

import { and, desc, eq, gt, isNotNull } from "drizzle-orm";
import { loadVideoTeamRanks, videoComputedTitle, videoPageTitle, videoRouteHref, type VideoType } from "@debate-ai/videos";
import { videoRowToTuple, type VideoRow } from "@debate-ai/videos/src/data/video-rows";
import { buildPathMap } from "@debate-ai/reason-docs/lib/reason-docs/doc-path";
import { topicDocsHref } from "@debate-ai/reason-docs/lib/reason-docs/topic-doc-paths";
import { findTopicByCode } from "@debate-ai/reason-docs/lib/reason-docs/topic-codes";
import { OUTLINE_FORMAT_LABELS, topicFormatOf } from "@debate-ai/reason-docs/lib/topic-starters/latest-files";
import { effectiveTopicCodes } from "@debate-ai/reason-docs/lib/topic-starters/topic-scope";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { topicStarterItems, videos } from "@/lib/database/schema";
import { ensureTopicStarterColumns } from "@/lib/topic-starters/changes";
import type { Database } from "@/lib/emails/tables";
import { digestFormatForTopicFormat, digestFormatForVideoStyle } from "./formats";
import type { DigestFileCandidate, DigestVideoCandidate } from "./types";

/** More than any digest shows, so the cap and the "N more" totals are meaningful. */
const MAX_CANDIDATES = 400;

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

interface FreshFile {
  id: number;
  title: string;
  createdAt: Date;
  pageCount: number | null;
  quoteCount: number | null;
}

export async function collectNewFiles(db: Database, sinceMs: number): Promise<DigestFileCandidate[]> {
  await ensureTopicStarterColumns(db);
  const fresh: FreshFile[] = await db
    .select({
      id: topicStarterItems.id,
      title: topicStarterItems.title,
      createdAt: topicStarterItems.createdAt,
      pageCount: topicStarterItems.pageCount,
      quoteCount: topicStarterItems.quoteCount,
    })
    .from(topicStarterItems)
    .where(and(eq(topicStarterItems.published, true), eq(topicStarterItems.isFolder, false), gt(topicStarterItems.createdAt, new Date(sinceMs))))
    .orderBy(desc(topicStarterItems.createdAt))
    .limit(MAX_CANDIDATES);
  if (fresh.length === 0) return [];

  const tree = await db
    .select({
      id: topicStarterItems.id,
      title: topicStarterItems.title,
      parentId: topicStarterItems.parentId,
      isFolder: topicStarterItems.isFolder,
      topicCode: topicStarterItems.topicCode,
    })
    .from(topicStarterItems)
    .where(eq(topicStarterItems.published, true));
  const codes = effectiveTopicCodes(tree);
  const paths = buildPathMap(tree);
  return fresh.map((row) => {
    const topicCode = codes.get(row.id) ?? "";
    const topicFormat = topicFormatOf(topicCode);
    const format = digestFormatForTopicFormat(topicFormat);
    const topicName = findTopicByCode(topicCode)?.name;
    const size = row.quoteCount ? `${row.quoteCount} cards` : row.pageCount ? `${row.pageCount} pages` : null;
    return {
      id: row.id,
      title: row.title.replace(/\.(docx?|cmir|html?)$/i, ""),
      path: topicDocsHref(topicCode, paths.get(row.id) || String(row.id)),
      createdAtMs: row.createdAt.getTime(),
      detail: [OUTLINE_FORMAT_LABELS[topicFormat], topicName, size].filter(Boolean).join(" · "),
      formatId: format?.id ?? null,
    };
  });
}

async function videoCandidate(row: VideoRow): Promise<DigestVideoCandidate> {
  const video = videoRowToTuple(row) as unknown as VideoType;
  const title = videoComputedTitle(video) ?? videoPageTitle(video, await loadVideoTeamRanks(video));
  // Non-null `style` is what the Rounds shelf uses (`lecturesOnly` keeps style null).
  const isRound = row.style !== null;
  const format = digestFormatForVideoStyle(row.style);
  return {
    videoId: row.videoId,
    title,
    path: videoRouteHref(video),
    publishedMs: row.publishedMs,
    detail: [format?.label ?? row.channel, shortDate.format(row.publishedMs)].filter(Boolean).join(" · "),
    isRound,
    style: row.style,
    viewCount: row.viewCount ?? 0,
    isTopPick: Boolean(row.isTopPick),
    formatId: format?.id ?? null,
  };
}

/**
 * Round videos published since `sinceMs`. Lectures are omitted — the monthly
 * digest only lists tip rounds, bucketed by format in `build.ts`.
 */
export async function collectNewVideos(db: Database, sinceMs: number): Promise<DigestVideoCandidate[]> {
  await ensureTableColumns(db, videos);
  const recent = (await db
    .select()
    .from(videos)
    .where(
      and(eq(videos.availability, "available"), isNotNull(videos.style), gt(videos.publishedMs, sinceMs)),
    )
    .orderBy(desc(videos.viewCount), desc(videos.publishedMs))
    .limit(MAX_CANDIDATES)) as VideoRow[];
  return Promise.all(recent.map(videoCandidate));
}
