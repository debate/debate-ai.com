/**
 * @fileoverview Pins which library routes list lectures only.
 *
 * My Favorites (`/videos/favorites`) runs on the lectures view internally, and
 * once marked the whole listing lectures-only — so a starred round never
 * reached the page's Rounds table and only lectures showed up.
 */

import { describe, expect, it } from "vite-plus/test";
import { isLecturesOnlyListing, isRoundsListing } from "../src/panels/lectureRouteConfig";
import { favoritesFeedFilters } from "../src/hooks/useVideoFeed";

describe("isLecturesOnlyListing", () => {
  it("lists rounds and lectures on My Favorites", () => {
    expect(isLecturesOnlyListing("favorites", "lectures", "all", "")).toBe(false);
    expect(isLecturesOnlyListing("favoritedebates", "lectures", "all", "")).toBe(false);
  });

  it("keeps the lectures-only favorites route to lectures", () => {
    expect(isLecturesOnlyListing("favoritelectures", "lectures", "all", "")).toBe(true);
  });

  it("keeps All Lectures to lectures and All Videos to both", () => {
    expect(isLecturesOnlyListing("lectures", "lectures", "all", "")).toBe(true);
    expect(isLecturesOnlyListing(undefined, "lectures", "all", "")).toBe(false);
  });

  it("does not narrow a style filter or a non-lectures view", () => {
    expect(isLecturesOnlyListing("pf", "lectures", "all", 2)).toBe(false);
    expect(isLecturesOnlyListing("history", "history", "all", "")).toBe(false);
  });

  it("keeps skill lecture shelves lectures-only so leftover hybrid rounds stay off them", () => {
    expect(isLecturesOnlyListing("topic_lectures", "lectures", "topic_lectures", "")).toBe(true);
    expect(isLecturesOnlyListing("novice___introductory", "lectures", "novice___introductory", "")).toBe(
      true,
    );
    expect(isLecturesOnlyListing("mock_trial", "lectures", "mock_trial", "")).toBe(true);
    expect(isLecturesOnlyListing("mock_trial", "lectures", "all", 10)).toBe(false);
    expect(isLecturesOnlyListing("parli", "lectures", "parli", "")).toBe(true);
    expect(isLecturesOnlyListing("parli", "lectures", "all", 8)).toBe(false);
    expect(isLecturesOnlyListing("extemporaneous", "lectures", "extemporaneous", "")).toBe(true);
    expect(isLecturesOnlyListing("extemp", "lectures", "all", 11)).toBe(false);
  });

  it("keeps dual-shelf format collections listing rounds beside lectures", () => {
    expect(isLecturesOnlyListing("wsd", "lectures", "wsd", "")).toBe(false);
    expect(isLecturesOnlyListing("congress", "lectures", "congress", "")).toBe(false);
  });
});

describe("isParliRoundsPath", () => {
  it("recognises only the watch-videos Parli route", async () => {
    const { isParliRoundsPath } = await import("../src/panels/lectureRouteConfig");
    expect(isParliRoundsPath("parli", "/videos/parli")).toBe(true);
    expect(isParliRoundsPath("parli", "/videos/parli/")).toBe(true);
    expect(isParliRoundsPath("parli", "/lectures/parli")).toBe(false);
    expect(isParliRoundsPath("congress", "/videos/congress")).toBe(false);
    expect(isParliRoundsPath(undefined, "/videos/parli")).toBe(false);
  });
});

describe("isMockTrialRoundsPath", () => {
  it("recognises only the watch-videos Mock Trial route", async () => {
    const { isMockTrialRoundsPath } = await import("../src/panels/lectureRouteConfig");
    expect(isMockTrialRoundsPath("mock_trial", "/videos/mock_trial")).toBe(true);
    expect(isMockTrialRoundsPath("mock_trial", "/lectures/mock_trial")).toBe(false);
    expect(isMockTrialRoundsPath("congress", "/videos/congress")).toBe(false);
    expect(isMockTrialRoundsPath(undefined, "/videos/mock_trial")).toBe(false);
  });
});

describe("isExtempRoundsPath", () => {
  it("recognises only the watch-videos Extemp rounds routes", async () => {
    const { isExtempRoundsPath } = await import("../src/panels/lectureRouteConfig");
    expect(isExtempRoundsPath("extemp", "/videos/extemp")).toBe(true);
    expect(isExtempRoundsPath("extemp_rounds", "/videos/extemp_rounds")).toBe(true);
    expect(isExtempRoundsPath("extemp", "/lectures/extemp")).toBe(false);
    expect(isExtempRoundsPath("extemporaneous", "/lectures/extemporaneous")).toBe(false);
    expect(isExtempRoundsPath(undefined, "/videos/extemp")).toBe(false);
  });
});

describe("isRoundsListing", () => {
  it("marks only the Round Videos route as rounds-only", () => {
    expect(isRoundsListing("rounds")).toBe(true);
    expect(isRoundsListing("lectures")).toBe(false);
    expect(isRoundsListing(undefined)).toBe(false);
    expect(isLecturesOnlyListing("rounds", "lectures", "all", "")).toBe(false);
  });
});

describe("favoritesFeedFilters", () => {
  it("drops every library filter but keeps the favourites, order and paging", () => {
    const filters = favoritesFeedFilters({
      source: "round",
      topPicksOnly: true,
      categoryKey: "topic_lectures",
      style: 2,
      year: "2024",
      q: "nuclear",
      ids: ["a", "b"],
      excludeIds: ["b"],
      sort: "Views",
      pageSize: 50,
      withFacets: true,
      enabled: true,
    });
    expect(filters).toEqual({
      source: "all",
      lecturesOnly: undefined,
      ids: ["a", "b"],
      sort: "Views",
      pageSize: 50,
      withFacets: true,
      enabled: true,
    });
  });

  it("keeps the lectures-only favorites route to lectures", () => {
    expect(favoritesFeedFilters({ lecturesOnly: true, ids: ["a"] }).lecturesOnly).toBe(true);
  });
});
