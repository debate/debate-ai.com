/**
 * @fileoverview Guards `StatisticsPage`'s composition: it shows the
 * research-area topic explorer passed in from the host page, puts the per-
 * season topics timeline first, and does not embed YouTube channel charts
 * (those open from the video results controls modal).
 */

import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { StatisticsPage } from "../src/panels/statistics/StatisticsPage";
import { TOPIC_RESOLUTIONS } from "../src/lib/topic-areas/topic-areas";
import type { DebateTopicYear } from "@debate-ai/rankings/src/topics/debate-topics";

const TOPICS: DebateTopicYear[] = [
  { year: 2024, policy_topic_name: "Healthcare", policy_topic: "Healthcare resolution text." },
];

const YOUTUBE_STATS = {
  summary: { totalViews: 100, totalVideos: 10, totalChannels: 2, totalDebateStyles: 4 },
  byChannel: [{ channel: "Test Channel", totalViews: 100, videoCount: 10, avgViewsPerVideo: 10 }],
  byDebateStyle: [],
  byYear: [{ year: "2024", totalViews: 100, videoCount: 10, avgViewsPerVideo: 10 }],
};

describe("StatisticsPage", () => {
  it("lists the pre-2000 legacy seasons the Topic Starters dropdown no longer shows", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain("1922");
    expect(html).toContain("1928");
    expect(html).toContain("1980");
  });

  it("shows the topics explorer without a youtube stats fetch", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain("Healthcare");
    expect(html).not.toContain("Top Channels Stats");
    expect(html).not.toContain("YouTube Channel Statistics");
  });

  it("still omits channel charts when youtube stats resolve (modal-only now)", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html).toContain("Healthcare");
    expect(html).not.toContain("Top Channels Stats");
    expect(html).not.toContain("YouTube Channel Statistics");
    expect(html).not.toContain("Test Channel");
    expect(html).not.toContain("Views Over Time");
  });

  it("always shows its own combined resolutions section, even with no host slot", () => {
    // The explorer lives in this package and renders directly, so the
    // section no longer depends on the host passing `topicAreasSlot`.
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    const total = 700 + 20 + 32 + TOPIC_RESOLUTIONS.length;
    expect(html).toContain(`Resolutions by Research Domain (${total})`);
  });

  it("merges the philosophical and topic-area sections into one", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html.split("Resolutions by Research Domain")).toHaveLength(2);
    expect(html.split('id="value-resolutions"')).toHaveLength(2);
  });

  it("shows only the heading count — no intro copy or research-domain stats strip", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    const total = 700 + 20 + 32 + TOPIC_RESOLUTIONS.length;
    expect(html).toContain(`Resolutions by Research Domain (${total})`);
    expect(html).not.toContain("ought to believe, value or regard as legitimate");
    expect(html).not.toContain("Overlapping philosophical, critique and public-policy lists are merged into");
    expect(html).not.toContain("Total resolutions");
    expect(html).not.toContain('aria-label="Research domains"');
    expect(html).not.toContain("Debate formats");
    expect(html).not.toContain("Philosophical resolutions");
    expect(html).not.toContain("Critique resolutions");
    expect(html).not.toContain("Public policy resolutions");
  });

  it("lists resolutions under research domains only", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain("Research domains");
    expect(html).not.toContain("Philosophical categories");
    expect(html).not.toContain("Critique questions");
    expect(html).toContain("Edu.1");
    expect(html).toContain("School Funding &amp; Education Policy");
  });

  it("still carries critique and public-policy resolutions in the merged list data", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    // First page is domain sections; chips and totals cover the full merge.
    expect(html).toContain("Nuclear Policy");
    expect(html).toContain(`${700 + 20 + 32 + TOPIC_RESOLUTIONS.length} resolutions across`);
  });

  it("renders the host's topic areas section, below the year timeline", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, {
        topics: TOPICS,
        youtubeStats: null,
        topicAreasSlot: createElement("div", null, "Areas slot here"),
      }),
    );
    expect(html).toContain("Areas slot here");
    expect(html.indexOf("1000 Topics 100 Years 10 Formats 1 Winner")).toBeLessThan(html.indexOf("Areas slot here"));
  });

  it("does not show the championship side bias section at the bottom", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html).not.toContain("Side Bias at the Championships");
    expect(html).not.toContain("side-bias-section");
  });
});
