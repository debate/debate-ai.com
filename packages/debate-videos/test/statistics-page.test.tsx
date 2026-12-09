/**
 * @fileoverview Guards `StatisticsPage`'s composition: it shows the
 * research-area topic explorer passed in from the host page, puts the per-
 * season topics timeline first, and only shows the YouTube stats charts once
 * that fetch has actually resolved — the same "furniture, not a hard
 * dependency" rule `useYouTubeStats` already documents for the modal this
 * page replaces.
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { StatisticsPage } from "../src/panels/statistics/StatisticsPage";
import { TOPIC_AREAS, TOPIC_RESOLUTIONS, groupTopicResolutions } from "../src/lib/topic-areas/topic-areas";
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
    expect(html).toContain("1928");
    expect(html).toContain("1980");
  });

  it("shows the topics explorer without a youtube stats fetch", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain("Healthcare");
    expect(html).not.toContain("YouTube Channel Statistics");
  });

  it("shows the youtube stats charts once the fetch resolves", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html).toContain("Healthcare");
    expect(html).toContain("YouTube Channel Statistics");
    expect(html).toContain("Test Channel");
  });

  it("always shows its own combined resolutions section, even with no host slot", () => {
    // The explorer lives in this package and renders directly, so the
    // section no longer depends on the host passing `topicAreasSlot`.
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain(
      "700 Philosophical, 20 Critique &amp; 32 Policy Resolutions &amp; Topic Areas by Research Domain",
    );
  });

  it("merges the philosophical and topic-area sections into one", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    // One heading for both, and no separate topic-areas section above it.
    expect(html.split("Topic Areas by Research Domain")).toHaveLength(2);
    expect(html.split('id="value-resolutions"')).toHaveLength(2);
  });

  it("keeps the research-domain totals and the philosophical counts in one summary", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    const summary = html.slice(
      html.indexOf("Value resolutions</strong>"),
      html.indexOf('aria-label="All resolutions"'),
    );
    expect(summary).toContain("High-volume topic areas have been split into focused research domains");
    expect(summary).toMatch(/>700<\/div><div class="text-sm text-muted-foreground">Resolutions</);
    expect(summary).toMatch(/>28<\/div><div class="text-sm text-muted-foreground">Categories</);
    expect(summary).toMatch(/>20<\/div><div class="text-sm text-muted-foreground">Resolutions</);
    expect(summary).toMatch(/>32<\/div><div class="text-sm text-muted-foreground">Resolutions</);
    expect(summary).toContain("Critique resolutions");
    expect(summary).toContain("Public policy resolutions");
    expect(summary).toMatch(
      new RegExp(`>${TOPIC_RESOLUTIONS.length}</div><div class="text-sm text-muted-foreground">Total resolutions<`),
    );
    expect(summary).toMatch(
      new RegExp(`>${TOPIC_AREAS.length}</div><div class="text-sm text-muted-foreground">Detailed topic areas<`),
    );
    expect(summary).toMatch(/>4<\/div><div class="text-sm text-muted-foreground">Debate formats</);
  });

  it("lists the topic-area resolutions in the same list, grouped under their research domain", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    const first = groupTopicResolutions(TOPIC_RESOLUTIONS)[0];
    expect(html).toContain("Nuke.1");
    expect(html).toContain(`(research domain · ${first.resolutions.length})`);
    expect(html).toContain(first.area.name.replace(/&/g, "&amp;"));
    expect(html.indexOf(`(research domain · ${first.resolutions.length})`)).toBeGreaterThan(html.indexOf("Nuke.1"));
    expect(html).toContain("Research domains");
    expect(html).toContain("Philosophical categories");
  });

  it("shows critique and public-policy resolution counts from the docs pages", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: null }),
    );
    expect(html).toContain("Critique resolutions");
    expect(html).toContain("Public policy resolutions");
    expect(html).toContain("Crit.1");
    expect(html).toContain("Pol.1");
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
    // Stacked order: the per-season topics and video numbers first, then the
    // areas explorer, then the channel charts.
    expect(html.indexOf("1000 Topics 100 Years 10 Formats 1 Winner")).toBeLessThan(html.indexOf("Areas slot here"));
  });

  it("puts the year timeline at the top, above the charts", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html.indexOf("1000 Topics 100 Years 10 Formats 1 Winner")).toBeLessThan(
      html.indexOf("YouTube Channel Statistics"),
    );
  });

  it("lays the four totals charts out in a four-column grid", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html).toContain("xl:grid-cols-4");
  });

  it("lays the channel ranking table out in two compact columns", () => {
    const manyChannels = {
      ...YOUTUBE_STATS,
      byChannel: Array.from({ length: 6 }, (_, i) => ({
        channel: `Channel ${i + 1}`,
        totalViews: 100 - i,
        videoCount: 10 - i,
        avgViewsPerVideo: 10 - i,
      })),
    };
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: manyChannels }),
    );
    const channelSection = html.slice(
      html.indexOf("YouTube Channel Statistics"),
      html.indexOf("Views Over Time"),
    );
    expect(channelSection).toContain("sm:grid-cols-2");
    expect(channelSection).toContain("text-xs");
    expect(channelSection).toContain("Channel 1");
    expect(channelSection).toContain("Channel 6");
    // Same ranked data, split across two tables (ranks continue in the second).
    expect(channelSection).toContain(">4</td>");
    expect(channelSection).toContain(">6</td>");
  });

  it("does not show the championship side bias section at the bottom", () => {
    const html = renderToStaticMarkup(
      createElement(StatisticsPage, { topics: TOPICS, youtubeStats: YOUTUBE_STATS }),
    );
    expect(html).not.toContain("Side Bias at the Championships");
    expect(html).not.toContain("side-bias-section");
  });
});
