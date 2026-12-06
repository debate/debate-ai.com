/**
 * @fileoverview The admin "Detect & summarize last two speeches" batch job:
 * walks every round newest upload first, detects speeches when timing is
 * missing, and writes LLM summaries for the round's last two closing speeches
 * (in policy the 2NR and 2AR). Alternatives and flow charts are left alone —
 * those stay on Watch page AI / Round flow.
 *
 * Order and keyset cursor match Detect speeches ({@link DETECT_ORDER}).
 * Model calls use the admin's own key first, then the site's shared key, like
 * Watch page AI. Existing shared results are never replaced.
 * @module lib/videos/closing-speech-summaries-batch
 */

import { and, count, countDistinct, eq, isNotNull } from "drizzle-orm";
import {
  CLOSING_SUMMARY_SPEECH_COUNT,
  precomputeNeeded,
  precomputeWatchAi,
  type PrecomputeVideo,
  type PrecomputeVideoResult,
} from "@debate-ai/videos/src/lib/watch-ai-precompute";
import { isSharedVideoId, type SharedVideoAiItem } from "@debate-ai/videos/src/lib/shared-video-ai";
import { videoAiResults, videos } from "@/lib/database/schema";
import { loadSharedVideoAi, saveSharedVideoAi } from "@/lib/video-ai-results/queries";
import { getVideoDocuments } from "@/lib/videos/video-content";
import { callModel } from "@/lib/videos/transcript-scraper";
import { loadCaptions } from "@/lib/videos/speech-analysis";
import type { ProviderKey } from "@/lib/ai/provider-key";
import {
  DETECT_ORDER,
  DETECT_SCAN_ROWS,
  afterDetectCursor,
} from "@/lib/videos/detect-speeches-batch";

/** Same scan window as Detect speeches: finished rounds cost only DB reads. */
export const CLOSING_SUMMARY_SCAN_ROWS = DETECT_SCAN_ROWS;

/** Options this job always passes into {@link precomputeWatchAi}. */
export const CLOSING_SUMMARY_OPTIONS = {
  speechCount: CLOSING_SUMMARY_SPEECH_COUNT,
  summariesOnly: true,
} as const;

/** Counts for the panel's status line. */
export interface ClosingSpeechSummariesStats {
  /** Rounds (not lectures) in the library. */
  rounds: number;
  /** Rounds holding at least one shared LLM summary. */
  withSummaries: number;
}

/** One video's line in a page result. */
export interface ClosingSpeechSummariesVideoResult extends PrecomputeVideoResult {
  videoId: string;
  title: string;
  publishedAt: string;
}

/** Result of one request. */
export interface ClosingSpeechSummariesPageResult {
  scanned: number;
  processed: number;
  skipped: number;
  failed: number;
  results: ClosingSpeechSummariesVideoResult[];
  nextAfterId: string | null;
  done: boolean;
}

export interface ClosingSpeechSummariesPageOptions {
  afterId: string | null;
  /** Most rounds to run the model on in this request. */
  limit: number;
}

const COLUMNS = {
  videoId: videos.videoId,
  title: videos.title,
  publishedAt: videos.publishedAt,
  style: videos.style,
  tournament: videos.tournament,
  roundLevel: videos.roundLevel,
  affTeam: videos.affTeam,
  negTeam: videos.negTeam,
  judgeDecision: videos.judgeDecision,
};

/** The panel's counts. */
export async function getClosingSpeechSummariesStats(db: any): Promise<ClosingSpeechSummariesStats> {
  const [rounds] = await db.select({ rows: count() }).from(videos).where(isNotNull(videos.style));
  const [withSummaries] = await db
    .select({ rows: countDistinct(videoAiResults.videoId) })
    .from(videoAiResults)
    .innerJoin(videos, eq(videos.videoId, videoAiResults.videoId))
    .where(and(eq(videoAiResults.kind, "summary"), isNotNull(videos.style)));
  return { rounds: Number(rounds?.rows ?? 0), withSummaries: Number(withSummaries?.rows ?? 0) };
}

/**
 * Looks at up to {@link CLOSING_SUMMARY_SCAN_ROWS} rounds after the cursor
 * (newest first) and runs detect + last-two summaries on up to `limit` of
 * those still missing something.
 */
export async function processClosingSpeechSummariesPage(
  db: any,
  providerKey: ProviderKey,
  userId: string,
  options: ClosingSpeechSummariesPageOptions,
): Promise<ClosingSpeechSummariesPageResult> {
  const conditions = [isNotNull(videos.style)];
  const after = options.afterId ? await afterDetectCursor(db, options.afterId) : undefined;
  if (after) conditions.push(after);

  const rows: Array<PrecomputeVideo & { publishedAt: string }> = await db
    .select(COLUMNS)
    .from(videos)
    .where(and(...conditions))
    .orderBy(...DETECT_ORDER)
    .limit(CLOSING_SUMMARY_SCAN_ROWS);

  const page: ClosingSpeechSummariesPageResult = {
    scanned: 0,
    processed: 0,
    skipped: 0,
    failed: 0,
    results: [],
    nextAfterId: options.afterId,
    done: false,
  };

  for (const row of rows) {
    if (page.processed + page.failed >= options.limit) break;

    const video: PrecomputeVideo = row;
    if (!isSharedVideoId(video.videoId)) {
      page.scanned += 1;
      page.skipped += 1;
      page.nextAfterId = video.videoId;
      continue;
    }

    const [documents, shared] = await Promise.all([
      getVideoDocuments(video.videoId),
      loadSharedVideoAi(db, video.videoId),
    ]);
    if (!precomputeNeeded(video, documents, shared, CLOSING_SUMMARY_OPTIONS)) {
      page.scanned += 1;
      page.skipped += 1;
      page.nextAfterId = video.videoId;
      continue;
    }

    const line: ClosingSpeechSummariesVideoResult = {
      videoId: video.videoId,
      title: row.title,
      publishedAt: row.publishedAt,
      status: "done",
      speeches: [],
      detected: false,
      summaries: [],
      outcomes: [],
      errors: [],
    };
    try {
      const result = await precomputeWatchAi(
        video,
        documents,
        shared,
        {
          ask: (system, prompt, maxTokens) => callModel(providerKey, system, prompt, maxTokens),
          share: async (item: SharedVideoAiItem) => {
            const saved = await saveSharedVideoAi(
              db,
              { videoId: video.videoId, replace: false, ...item },
              { userId, canReplace: false },
            );
            if (!saved) throw new Error("This video already holds as many AI results as it can.");
          },
          loadCaptions: () => loadCaptions(video.videoId),
        },
        CLOSING_SUMMARY_OPTIONS,
      );
      Object.assign(line, result);
      if (result.status === "skipped") page.skipped += 1;
      else if (result.status === "failed") page.failed += 1;
      else page.processed += 1;
    } catch (error) {
      line.status = "failed";
      line.reason = error instanceof Error ? error.message : String(error);
      page.failed += 1;
    }
    page.scanned += 1;
    page.nextAfterId = video.videoId;
    page.results.push(line);
  }

  page.done = page.scanned === rows.length && rows.length < CLOSING_SUMMARY_SCAN_ROWS;
  return page;
}
