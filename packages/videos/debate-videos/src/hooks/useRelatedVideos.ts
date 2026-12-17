/**
 * @fileoverview Paging for the watch page's related videos list.
 *
 * The first page arrives with the watch HTML; later pages (and category
 * filters) come from `/api/videos/related` as the reader scrolls or picks a
 * label. Same shape as the server's {@link RelatedVideosPage}.
 * @module hooks/useRelatedVideos
 */

import { useCallback, useEffect, useRef, useState } from "react";
import grab from "grab-url";
import {
  RELATED_VIDEO_PAGE_SIZE,
  type RelatedVideoCategory,
  type RelatedVideoCategoryKey,
  type RelatedVideoEntry,
  type RelatedVideosPage,
} from "../data/related-videos";
import type { VideoType } from "../types/videos";

export type UseRelatedVideosOptions = {
  /** YouTube id of the video being watched. */
  videoId: string;
  /** First page of related videos from the server render. */
  initialVideos: VideoType[];
  /** Category labels for the watched video. */
  initialCategories: RelatedVideoCategory[];
  /** Category that claimed each initial video id. */
  initialCategoryByVideoId?: Record<string, RelatedVideoCategoryKey>;
  /** Whether the server said another page exists past the first. */
  initialHasMore?: boolean;
  /** Page size for follow-up requests. */
  pageSize?: number;
};

export type RelatedVideosFeed = {
  videos: VideoType[];
  categories: RelatedVideoCategory[];
  categoryByVideoId: Record<string, RelatedVideoCategoryKey>;
  /** Active filter; `null` means every pass (All). */
  category: RelatedVideoCategoryKey | null;
  setCategory: (category: RelatedVideoCategoryKey | null) => void;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
};

/**
 * Related videos under the player, with category filters and infinite scroll.
 *
 * @param options - Seeded first page plus the watched video's id.
 */
export function useRelatedVideos(options: UseRelatedVideosOptions): RelatedVideosFeed {
  const {
    videoId,
    initialVideos,
    initialCategories,
    initialCategoryByVideoId = {},
    initialHasMore = false,
    pageSize = RELATED_VIDEO_PAGE_SIZE,
  } = options;

  const [category, setCategoryState] = useState<RelatedVideoCategoryKey | null>(null);
  const [videos, setVideos] = useState<VideoType[]>(initialVideos);
  const [categories] = useState<RelatedVideoCategory[]>(initialCategories);
  const [categoryByVideoId, setCategoryByVideoId] =
    useState<Record<string, RelatedVideoCategoryKey>>(initialCategoryByVideoId);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const requestRef = useRef(0);
  const nextOffsetRef = useRef(initialVideos.length);
  const seenIdsRef = useRef(new Set(initialVideos.map((video) => video[0])));
  const categoryRef = useRef(category);
  categoryRef.current = category;

  // When the server hands a new first page (navigating to another watch URL),
  // reset to that seed rather than keeping the previous video's related rows.
  // Keyed only on `videoId`: the initial arrays/objects are fresh each parent
  // render, and depending on them re-seeded the list in a loop.
  useEffect(() => {
    setCategoryState(null);
    setVideos(initialVideos);
    setCategoryByVideoId(initialCategoryByVideoId);
    setHasMore(initialHasMore);
    setIsLoading(false);
    setIsLoadingMore(false);
    nextOffsetRef.current = initialVideos.length;
    seenIdsRef.current = new Set(initialVideos.map((video) => video[0]));
    requestRef.current += 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seed from the navigation's video id only
  }, [videoId]);

  const applyPage = useCallback((offset: number, page: RelatedVideosPage, replace: boolean) => {
    if (replace) seenIdsRef.current = new Set();
    const seen = seenIdsRef.current;
    const fresh: RelatedVideoEntry[] = [];
    for (const entry of page.videos) {
      const id = entry.video[0];
      if (!id || seen.has(id)) continue;
      seen.add(id);
      fresh.push(entry);
    }
    nextOffsetRef.current = offset + page.videos.length;
    setVideos((previous) => {
      const nextVideos = replace ? fresh.map((entry) => entry.video) : [...previous, ...fresh.map((entry) => entry.video)];
      return nextVideos;
    });
    setCategoryByVideoId((previous) => {
      const next = replace ? {} : { ...previous };
      for (const entry of fresh) {
        const id = entry.video[0];
        if (id && !next[id]) next[id] = entry.category;
      }
      return next;
    });
    setHasMore(page.hasMore && page.videos.length > 0);
  }, []);

  const fetchPage = useCallback(
    async (offset: number, replace: boolean) => {
      const requestId = ++requestRef.current;
      if (replace) setIsLoading(true);
      else setIsLoadingMore(true);

      try {
        const params: Record<string, string | number> = {
          videoId,
          limit: pageSize,
          offset,
        };
        const active = categoryRef.current;
        if (active) params.category = active;

        const data = (await grab("videos/related", {
          ...params,
          baseURL: "/api/",
        })) as RelatedVideosPage & { error?: string };

        if (requestId !== requestRef.current) return;
        if (!data || data.error || !Array.isArray(data.videos)) {
          throw new Error(data?.error || "Malformed related videos response");
        }
        applyPage(offset, data, replace);
      } catch (error) {
        if (requestId !== requestRef.current) return;
        console.error("Failed to load related videos", error);
        if (replace) {
          setVideos([]);
          setCategoryByVideoId({});
          setHasMore(false);
          nextOffsetRef.current = 0;
          seenIdsRef.current = new Set();
        }
      } finally {
        if (requestId === requestRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [videoId, pageSize, applyPage],
  );

  const setCategory = useCallback(
    (next: RelatedVideoCategoryKey | null) => {
      setCategoryState(next);
      categoryRef.current = next;
      // "All" with the SSR seed is already loaded; switching away and back
      // still re-fetches so a category filter cannot leave stale rows.
      nextOffsetRef.current = 0;
      seenIdsRef.current = new Set();
      void fetchPage(0, true);
    },
    [fetchPage],
  );

  const loadMore = useCallback(() => {
    if (isLoading || isLoadingMore || !hasMore) return;
    void fetchPage(nextOffsetRef.current, false);
  }, [isLoading, isLoadingMore, hasMore, fetchPage]);

  return {
    videos,
    categories,
    categoryByVideoId,
    category,
    setCategory,
    hasMore,
    isLoading,
    isLoadingMore,
    loadMore,
  };
}
