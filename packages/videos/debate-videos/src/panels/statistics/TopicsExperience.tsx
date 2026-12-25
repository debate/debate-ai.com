/**
 * @fileoverview The Topics experience used by Practice Debates' Topics tab
 * and by the standalone `/topics` page: season resolutions, research domains,
 * and the topic poll. Loads the same `/api/videos/meta` topics and optional
 * YouTube year stats that `LecturesPage` passes into {@link StatisticsPage}.
 *
 * @module panels/statistics/TopicsExperience
 */

"use client";

import { Suspense, lazy } from "react";
import { useVideoMeta } from "../../hooks/useVideoFeed";
import { useYouTubeStats } from "../../hooks/useYouTubeStats";

const StatisticsPage = lazy(() =>
  import("./StatisticsPage").then((m) => ({ default: m.StatisticsPage })),
);

/** Self-contained Topics & Statistics body for a host page that is not `LecturesPage`. */
export function TopicsExperience() {
  const { meta } = useVideoMeta();
  const youtubeStats = useYouTubeStats();
  return (
    <Suspense fallback={null}>
      <StatisticsPage topics={meta?.topics} youtubeStats={youtubeStats} />
    </Suspense>
  );
}

export default TopicsExperience;
