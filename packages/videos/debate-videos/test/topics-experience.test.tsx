/** @vitest-environment jsdom */
/**
 * @fileoverview `TopicsExperience` is the Topics catalog Practice Debates
 * mounts on its Topics tab: it loads video meta and YouTube year stats, then
 * renders the same `StatisticsPage` `/topics` uses.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement } from "react";
import { mount, type Mounted } from "./helpers/mount";

vi.mock("../src/hooks/useVideoFeed", () => ({
  useVideoMeta: () => ({
    meta: {
      topics: [{ year: 2024, policy_topic_name: "Healthcare", policy_topic: "Healthcare resolution text." }],
    },
  }),
}));

vi.mock("../src/hooks/useYouTubeStats", () => ({
  useYouTubeStats: () => ({ byYear: [] }),
}));

vi.mock("../src/panels/statistics/StatisticsPage", () => ({
  StatisticsPage: ({
    topics,
    youtubeStats,
  }: {
    topics?: { policy_topic_name?: string }[];
    youtubeStats: unknown;
  }) =>
    createElement(
      "div",
      { "data-topics-catalog": "true" },
      `${topics?.[0]?.policy_topic_name ?? "empty"}:${youtubeStats ? "stats" : "none"}`,
    ),
}));

import { TopicsExperience } from "../src/panels/statistics/TopicsExperience";

let view: Mounted | null = null;

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("TopicsExperience", () => {
  it("passes video meta topics and YouTube stats into the Topics catalog", async () => {
    view = await mount(<TopicsExperience />);
    await vi.waitFor(() => {
      expect(view!.container.querySelector("[data-topics-catalog]")?.textContent).toBe("Healthcare:stats");
    });
  });
});
