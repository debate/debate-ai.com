/**
 * @fileoverview Categories and paging for the watch page's related videos.
 *
 * Relatedness is the same ordered passes the server walks: the rest of the
 * same tournament, then the same debate format or lecture category, then the
 * rest of the library by recency. The watch page shows those as labeled
 * filters above the list and pages through them as the reader scrolls.
 * @module data/related-videos
 */

import {
  DEBATE_STYLE_LABELS,
  lectureCategoryDisplayLabel,
  type DebateStyle,
  type VideoType,
} from "../types/videos";
import { normalizeCategoryKey, stripTournamentYear } from "./video-rows";
import type { VideoQueryParams } from "./video-query";

/** How many related videos one page asks for. */
export const RELATED_VIDEO_PAGE_SIZE = 12;

/** Keys for the relatedness passes under the player. */
export const RELATED_VIDEO_CATEGORY_KEYS = ["tournament", "format", "more"] as const;

export type RelatedVideoCategoryKey = (typeof RELATED_VIDEO_CATEGORY_KEYS)[number];

/** One labeled bucket the related list can filter to. */
export type RelatedVideoCategory = {
  key: RelatedVideoCategoryKey;
  /** Short label shown above the list (tournament name, format, "More videos"). */
  label: string;
};

/** One related video tagged with the pass that surfaced it. */
export type RelatedVideoEntry = {
  video: VideoType;
  category: RelatedVideoCategoryKey;
};

/** One page of related videos, as the watch page and `/api/videos/related` share. */
export type RelatedVideosPage = {
  videos: RelatedVideoEntry[];
  /** Categories that apply to the watched video, in pass order. */
  categories: RelatedVideoCategory[];
  hasMore: boolean;
  offset: number;
  limit: number;
};

/** One pass the relatedness walk can take, with the feed filters that drive it. */
export type RelatedVideoPass = RelatedVideoCategory & {
  params: VideoQueryParams;
};

/**
 * Whether a value is a known related-video category key.
 *
 * @param value - Candidate from a query string or prop.
 */
export function isRelatedVideoCategoryKey(value: string): value is RelatedVideoCategoryKey {
  return (RELATED_VIDEO_CATEGORY_KEYS as readonly string[]).includes(value);
}

/**
 * The relatedness categories that apply to a watched video, without fetching.
 *
 * A lecture without a tournament still gets its category and "More videos"; a
 * round always gets the tournament (when named), its format, and more.
 *
 * @param video - The video being watched, as a UI tuple.
 */
export function relatedCategoriesForVideo(video: VideoType): RelatedVideoCategory[] {
  return relatedPassesForVideo(video).map(({ key, label }) => ({ key, label }));
}

/**
 * The ordered passes `getRelatedVideos` walks for this video.
 *
 * @param video - The video being watched, as a UI tuple.
 */
export function relatedPassesForVideo(video: VideoType): RelatedVideoPass[] {
  const style = video[6];
  const tournament = video[7] as string | null | undefined;
  const passes: RelatedVideoPass[] = [];

  const tournamentName = tournament ? stripTournamentYear(tournament) : null;
  if (tournamentName) {
    passes.push({
      key: "tournament",
      label: tournamentName,
      params: { source: "all", tournament: tournamentName, sort: "Recency" },
    });
  }

  if (typeof style === "number" && style in DEBATE_STYLE_LABELS) {
    passes.push({
      key: "format",
      label: DEBATE_STYLE_LABELS[style as DebateStyle],
      params: { source: "all", style, sort: "Recency" },
    });
  } else if (typeof style === "string" && style.trim()) {
    const label = lectureCategoryDisplayLabel(style);
    passes.push({
      key: "format",
      label,
      params: {
        source: "all",
        categoryKey: normalizeCategoryKey(style),
        sort: "Recency",
      },
    });
  }

  passes.push({
    key: "more",
    label: "More videos",
    params: { source: "all", sort: "Recency" },
  });

  return passes;
}

/**
 * Maps each related video id to the category that first claimed it.
 *
 * @param entries - Related entries in the order they were found.
 */
export function relatedCategoryByVideoId(
  entries: RelatedVideoEntry[],
): Record<string, RelatedVideoCategoryKey> {
  const byId: Record<string, RelatedVideoCategoryKey> = {};
  for (const entry of entries) {
    const id = entry.video[0];
    if (id && !byId[id]) byId[id] = entry.category;
  }
  return byId;
}
