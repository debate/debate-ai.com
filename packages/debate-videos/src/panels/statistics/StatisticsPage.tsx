/**
 * @fileoverview The Topics page (`/topics`) — stacked sections over the same
 * subject: the debate topics by year (first, from `topics` plus the pre-2000
 * legacy seasons) and one combined resolutions section. YouTube channel
 * statistics live in the video results controls modal, not here.
 * @module panels/statistics/StatisticsPage
 */

"use client";

import { useMemo, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DebateTopicsExplorer, type YearVideoStats } from "../../components/topic-explorer/DebateTopicsExplorer";
import { TopicAreasExplorer } from "../../components/topic-explorer/TopicAreasExplorer";
import { ValueResolutionsExplorer } from "../../components/topic-explorer/ValueResolutionsExplorer";
import { CRITIQUE_RESOLUTIONS } from "../../lib/critique-resolutions/critique-resolutions";
import { POLICY_RESOLUTIONS } from "../../lib/policy-resolutions/policy-resolutions";
import { TOPIC_RESOLUTIONS } from "../../lib/topic-areas/topic-areas";
import { VALUE_RESOLUTIONS } from "../../lib/value-resolutions/value-resolutions";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";
import { withLegacyTopicYears } from "@debate-ai/rankings/src/topics/legacy-topics";

export interface StatisticsPageProps {
  /** Every season's resolutions, from `LecturesPage`'s own `/api/videos/meta`
   *  fetch — passed down rather than fetched again here. */
  topics: DebateTopicYear[] | undefined;
  /** `/api/youtube-stats` response, or `null` while loading/unavailable —
   *  only `byYear` is read here for the topics timeline. Channel charts open
   *  from the video results controls modal. */
  youtubeStats: unknown | null;
  /**
   * The research-area topic explorer, rendered right after the topics by year.
   *
   * A slot rather than a direct import: the 44 research-area definitions and
   * their resolutions live in `debate-webview`, which depends on this package,
   * not the reverse — so `debate-videos` cannot import the explorer itself.
   * The host page mounts it and hands the element down, the same way `dockSlot`
   * carries the app dock into the video library.
   */
  topicAreasSlot?: ReactNode;
}

export function StatisticsPage({ topics, youtubeStats, topicAreasSlot }: StatisticsPageProps) {
  // Same one-boundary cast as elsewhere: the timeline only reads `byYear`.
  const videoStatsByYear = (youtubeStats as { byYear?: YearVideoStats[] } | null)?.byYear;
  // The pre-2000 policy and LD seasons are listed here too: the Topic Starters
  // dropdown stops at 2015 and sends readers here for anything older.
  const allTopics = useMemo(() => (topics ? withLegacyTopicYears(topics) : undefined), [topics]);

  return (
    <div className="min-h-screen bg-background p-3 sm:p-6 flex flex-col justify-between">
      <div>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/videos"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-border bg-background hover:bg-accent text-sm font-medium text-foreground transition-colors"
              aria-label="Back to videos"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </div>
        </div>

        <div className="mb-10">
          <DebateTopicsExplorer topics={allTopics} videoStatsByYear={videoStatsByYear} />
        </div>

        {topicAreasSlot ? (
          <div className="mb-10">{topicAreasSlot}</div>
        ) : null}

        <section id="value-resolutions">
          <h2 className="mb-4 text-lg font-semibold">
            {`Resolutions by Research Domain (${VALUE_RESOLUTIONS.length + CRITIQUE_RESOLUTIONS.length + POLICY_RESOLUTIONS.length + TOPIC_RESOLUTIONS.length})`}
          </h2>
          <div className="flex flex-col gap-6">
            <ValueResolutionsExplorer />
            <TopicAreasExplorer />
          </div>
        </section>
      </div>
    </div>
  );
}
