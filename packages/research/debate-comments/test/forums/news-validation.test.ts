import { describe, expect, it } from "vite-plus/test";

import { forumNewsFeedHref } from "../../src/forums/format";
import {
  DEFAULT_FORUM_NEWS_SORT,
  DEFAULT_FORUM_NEWS_TOPIC,
  DEFAULT_NEWS_FEED_LIMIT,
  MAX_NEWS_FEED_LIMIT,
  MAX_NEWS_SEARCH_LENGTH,
  MAX_NEWS_SOURCE_LENGTH,
  MAX_NEWS_SUMMARY_LENGTH,
  MAX_NEWS_TITLE_LENGTH,
  deriveSourceName,
  forumNewsTopicLabel,
  storyTrendingScore,
  voteCountLabel,
} from "../../src/forums/news-types";
import {
  parseNewsFeedLimit,
  parseNewsFeedSort,
  parseNewsFeedTopic,
  parseNewsSearchQuery,
  parseNewsSourceName,
  parseNewsStoryId,
  parseNewsSummary,
  parseNewsTitle,
  parseNewsTopic,
  parseNewsUrl,
} from "../../src/forums/news-validation";

describe("Forums News Feed validation and helpers", () => {
  it("validates story headlines with trimming and max length", () => {
    expect(parseNewsTitle("  New Policy topic memo  ")).toEqual({ ok: true, value: "New Policy topic memo" });
    expect(parseNewsTitle("   ").ok).toBe(false);
    expect(parseNewsTitle(null).ok).toBe(false);
    expect(parseNewsTitle("a".repeat(MAX_NEWS_TITLE_LENGTH)).ok).toBe(true);
    expect(parseNewsTitle("a".repeat(MAX_NEWS_TITLE_LENGTH + 1)).ok).toBe(false);
  });

  it("validates story summaries with trimming and max length", () => {
    expect(parseNewsSummary("  Key arguments for the season.  ")).toEqual({
      ok: true,
      value: "Key arguments for the season.",
    });
    expect(parseNewsSummary("").ok).toBe(false);
    expect(parseNewsSummary("s".repeat(MAX_NEWS_SUMMARY_LENGTH + 1)).ok).toBe(false);
  });

  it("permits only http(s) URLs and safe single-slash internal paths", () => {
    expect(parseNewsUrl(null)).toEqual({ ok: true, value: null });
    expect(parseNewsUrl("   ")).toEqual({ ok: true, value: null });
    expect(parseNewsUrl("https://www.brookings.edu/article/policy")).toEqual({
      ok: true,
      value: "https://www.brookings.edu/article/policy",
    });
    expect(parseNewsUrl("http://example.org/brief")).toEqual({
      ok: true,
      value: "http://example.org/brief",
    });
    expect(parseNewsUrl("/topics")).toEqual({ ok: true, value: "/topics" });

    // Unsafe or malformed values must be rejected.
    expect(parseNewsUrl("javascript:alert(1)").ok).toBe(false);
    expect(parseNewsUrl("data:text/html,<h1>x</h1>").ok).toBe(false);
    expect(parseNewsUrl("//evil.example/phish").ok).toBe(false);
    expect(parseNewsUrl("/topics with spaces").ok).toBe(false);
    expect(parseNewsUrl("not a url").ok).toBe(false);
    expect(parseNewsUrl(123).ok).toBe(false);
  });

  it("derives readable source names and validates custom labels", () => {
    expect(deriveSourceName("https://www.congress.gov/bill/123")).toBe("congress.gov");
    expect(deriveSourceName("/rank")).toBe("Debate AI");
    expect(deriveSourceName(null)).toBe("Community");
    expect(deriveSourceName("https://example.org", "  Circuit Digest  ")).toBe("Circuit Digest");

    expect(parseNewsSourceName("", "https://www.nytimes.com/story")).toEqual({
      ok: true,
      value: "nytimes.com",
    });
    expect(parseNewsSourceName("a".repeat(MAX_NEWS_SOURCE_LENGTH + 1), null).ok).toBe(false);
    expect(parseNewsSourceName(42, null).ok).toBe(false);
  });

  it("validates topics, sorts, limits, search queries and story UUIDs", () => {
    expect(parseNewsTopic(undefined)).toEqual({ ok: true, value: DEFAULT_FORUM_NEWS_TOPIC });
    expect(parseNewsTopic("tournaments")).toEqual({ ok: true, value: "tournaments" });
    expect(parseNewsTopic("bogus").ok).toBe(false);

    expect(parseNewsFeedTopic(null)).toEqual({ ok: true, value: null });
    expect(parseNewsFeedTopic("all")).toEqual({ ok: true, value: null });
    expect(parseNewsFeedTopic("research")).toEqual({ ok: true, value: "research" });
    expect(parseNewsFeedTopic("unknown").ok).toBe(false);

    expect(parseNewsFeedSort("top")).toBe("top");
    expect(parseNewsFeedSort("invalid")).toBe(DEFAULT_FORUM_NEWS_SORT);

    expect(parseNewsFeedLimit(undefined)).toBe(DEFAULT_NEWS_FEED_LIMIT);
    expect(parseNewsFeedLimit("0")).toBe(1);
    expect(parseNewsFeedLimit("999")).toBe(MAX_NEWS_FEED_LIMIT);
    expect(parseNewsFeedLimit("abc")).toBe(DEFAULT_NEWS_FEED_LIMIT);

    expect(parseNewsSearchQuery("  policy   topic  ")).toBe("policy topic");
    expect(parseNewsSearchQuery("   ")).toBeNull();
    expect(parseNewsSearchQuery("x".repeat(MAX_NEWS_SEARCH_LENGTH + 20))?.length).toBe(MAX_NEWS_SEARCH_LENGTH);

    expect(parseNewsStoryId("10000000-0000-4000-8000-000000000001").ok).toBe(true);
    expect(parseNewsStoryId("not-a-uuid").ok).toBe(false);
  });

  it("ranks stories with time-decayed trending score and formats labels/hrefs", () => {
    const now = 1_766_800_000;
    const recentVoted = storyTrendingScore(8, now - 3600, now);
    const recentUnvoted = storyTrendingScore(0, now - 3600, now);
    const staleVoted = storyTrendingScore(8, now - 7 * 24 * 3600, now);

    expect(recentVoted).toBeGreaterThan(recentUnvoted);
    expect(recentVoted).toBeGreaterThan(staleVoted);

    expect(voteCountLabel(0)).toBe("0 votes");
    expect(voteCountLabel(1)).toBe("1 vote");
    expect(voteCountLabel(12)).toBe("12 votes");
    expect(forumNewsTopicLabel("tournaments")).toBe("Tournaments");
    expect(forumNewsTopicLabel("unknown")).toBe("unknown");

    expect(forumNewsFeedHref()).toBe("/news?section=forums&view=news");
    expect(forumNewsFeedHref("research", "top")).toBe("/news?section=forums&view=news&topic=research&storySort=top");
    expect(forumNewsFeedHref(null, "trending")).toBe("/news?section=forums&view=news");
  });
});
