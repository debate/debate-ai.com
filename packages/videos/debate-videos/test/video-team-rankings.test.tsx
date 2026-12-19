/**
 * @fileoverview The rankings in the list layout's Aff and Neg cells: a round's
 * team label resolves to its current-season rankings row, which turns the
 * name into a link to the team page and puts the team's rating beside it.
 * A team the rankings do not know keeps the old behaviour — its name
 * searches the library for that team's videos.
 *
 * Also pins the watch page's search box, which runs a library search.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import type { RankingDataset, RankingEntry } from "@debate-ai/rankings";
import type { VideoType } from "../src/types/videos";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  useParams: () => ({}),
  usePathname: () => "/videos",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

const { findVideoTeamRanking, videoStyleDatasetId } = await import(
  "@debate-ai/rankings/src/leaderboard/profile/rankingProfileHelpers"
);
const { isRankedSeasonRound, pastCollegeSeason, pastHsSeason } = await import("../src/hooks/useVideoTeamRankings");
const { teamRankStats } = await import("@debate-ai/rankings/src/leaderboard/team-label/TeamLabel");
const { VideoListRow } = await import("../src/components/videos/grid/VideoListRow");
const { WatchSearchBox } = await import("../src/components/videos/watch/WatchSearchBox");
const { TooltipProvider } = await import("../src/ui/primitives/tooltip");

function entry(rank: number, school: string, name: string): RankingEntry {
  return {
    rank,
    school,
    name,
    adjustedRating: 72.4,
    deviation: 3,
    matches: 20,
    rating: 80,
    hash: `${school}-${name}`,
    affWinRate: 50,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: null,
  };
}

function dataset(id: RankingDataset["id"], entries: RankingEntry[]): RankingDataset {
  return { id, label: id, tournaments: [], majors: [], entries, field: null };
}

const harker = entry(4, "Harker", "Lee & Liu");
const datasets = [dataset("hspf", [harker]), dataset("hscx", [entry(1, "Harker", "Kim & Park")])];

/** A PF round from the 2026-27 season (season year 2027). */
const round: VideoType = [
  "vid-1", "Harker LL vs Gunn AB", "2026-09-20", "Channel", 10, "",
  2, "Yale", "Finals", "Harker LL", "Gunn AB", true, "3-0", null, null, false, null, 2027,
];

describe("findVideoTeamRanking", () => {
  it("matches a team label in the dataset for the round's style", () => {
    expect(findVideoTeamRanking(datasets, 2, "Harker LL")).toBe(harker);
    // Same school and initials in Policy are different people.
    expect(findVideoTeamRanking(datasets, 1, "Harker LL")).toBeNull();
  });

  it("finds nothing for a lecture, a missing dataset or an empty label", () => {
    expect(findVideoTeamRanking(datasets, "Theory", "Harker LL")).toBeNull();
    expect(findVideoTeamRanking(datasets, 3, "Harker LL")).toBeNull();
    expect(findVideoTeamRanking(datasets, 2, "  ")).toBeNull();
    expect(videoStyleDatasetId(3)).toBe("hsld");
    expect(videoStyleDatasetId("Theory")).toBeNull();
  });
});

describe("isRankedSeasonRound", () => {
  const october2026 = new Date("2026-10-06T12:00:00Z");

  it("accepts only a ranked style from the current season", () => {
    expect(isRankedSeasonRound(round, october2026)).toBe(true);
    const lastSeason = [...round] as VideoType;
    lastSeason[17] = 2026;
    expect(isRankedSeasonRound(lastSeason, october2026)).toBe(false);
    const lecture = [...round] as VideoType;
    lecture[6] = "Theory";
    expect(isRankedSeasonRound(lecture, october2026)).toBe(false);
  });
});

describe("pastCollegeSeason", () => {
  const october2026 = new Date("2026-10-06T12:00:00Z");
  const college = (season: number | undefined, date = "2018-03-30"): VideoType => {
    const video = [
      "vid-2", "NDT 2018 - Finals - Kansas KR vs Harvard MS", date, "Channel", 10, "",
      4, "NDT", "Finals", "Kansas KR", "Harvard MS", true, "3-2", null, null, false, null,
    ] as VideoType;
    if (season !== undefined) video[17] = season;
    return video;
  };

  it("names the season of a college round from before this one", () => {
    expect(pastCollegeSeason(college(2018), october2026)).toBe(2018);
    // Without a season year, the publish date decides.
    expect(pastCollegeSeason(college(undefined, "2017-11-02"), october2026)).toBe(2018);
  });

  it("is null this season, before the history starts, and outside college policy", () => {
    expect(pastCollegeSeason(college(2027), october2026)).toBeNull();
    expect(pastCollegeSeason(college(2005), october2026)).toBeNull();
    const hsPolicy = college(2018);
    hsPolicy[6] = 1;
    expect(pastCollegeSeason(hsPolicy, october2026)).toBeNull();
  });
});

describe("pastHsSeason", () => {
  const october2026 = new Date("2026-10-06T12:00:00Z");
  const round = (style: number, season?: number): VideoType => {
    const video = [
      "vid-3", "Harvard 2025 PF Final", "2024-12-31", "Channel", 10, "",
      style, "Harvard", "Finals", "Lincoln-Sudbury KH", "Plano West AB", true, "3-0", null, null, false, null,
    ] as VideoType;
    if (season !== undefined) video[17] = season;
    return video;
  };

  it("names a past high school round's season", () => {
    expect(pastHsSeason(round(2, 2025), october2026)).toBe(2025);
    expect(pastHsSeason(round(1, 2016), october2026)).toBe(2016);
  });

  it("is null this season, before 2015-16, without a season, and for college", () => {
    expect(pastHsSeason(round(2, 2027), october2026)).toBeNull();
    expect(pastHsSeason(round(2, 2015), october2026)).toBeNull();
    expect(pastHsSeason(round(2), october2026)).toBeNull();
    expect(pastHsSeason(round(4, 2025), october2026)).toBeNull();
  });
});

const pastKansas = { rank: 1, school: "University of Kansas", name: "Katz & Robinson", rating: 43.11, mu: 46.74, sigma: 1.21, season: 2018 };

describe("teamRankStats for a past season", () => {
  it("names the season and debatedata's rating", () => {
    expect(teamRankStats(pastKansas)).toEqual([
      ["Season", "2017-18"],
      ["Rank", "#1"],
      ["Rating", "43.11"],
    ]);
  });
});

function renderRow(
  affRanking: RankingEntry | typeof pastKansas | null,
  negRanking: RankingEntry | null,
): string {
  const noop = () => {};
  return renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(
        "table",
        null,
        createElement(
          "tbody",
          null,
          createElement(VideoListRow, {
            video: round,
            depth: 0,
            stackVideos: [round],
            stackIndex: 0,
            onStackSelect: noop,
            isHidden: false,
            isTopPick: false,
            isRoundMode: true,
            showThumbnails: false,
            onHideVideo: noop,
            onUnhideVideo: noop,
            onSearch: noop,
            affRanking,
            negRanking,
          }),
        ),
      ),
    ),
  );
}

describe("VideoListRow team cells", () => {
  it("links a ranked team to its team page without showing rating", () => {
    const html = renderRow(harker, null);
    expect(html).toContain('href="/@harker-lee-liu"');
    // Rating is no longer displayed in team cells (replaced by row index in first column)
    expect(html).not.toContain(">72<");
  });

  it("links an unranked team to its school-and-initials team page, not a search", () => {
    const html = renderRow(harker, null);
    expect(html).toContain('href="/@gunn-ab"');
    expect(html).toContain('title="Gunn AB — team page"');
    expect(html).not.toContain('title="Search for Gunn AB"');
    expect(renderRow(null, null)).not.toContain("/teams/");
    expect(renderRow(null, null)).toContain('href="/@harker-ll"');
  });
});

describe("VideoListRow rating badges", () => {
  const rated = (rating: number) => ({ ...harker, adjustedRating: rating });
  const tiers = (html: string) => [...html.matchAll(/data-rating-tier="(\w+)"/g)].map((match) => match[1]);

  it("puts each ranked team's tier badge at the bottom of its label, below the last names", () => {
    const html = renderRow(rated(95), { ...entry(9, "Gunn", "Ada & Bo"), adjustedRating: 85 });
    expect(tiers(html)).toEqual(["gold", "silver"]);
    expect(html.indexOf("data-rating-tier")).toBeGreaterThan(html.indexOf("Lee &amp; Liu"));
    expect(renderRow(rated(100), null)).toContain('data-rating-tier="diamond"');
  });

  it("shows nothing for a team with no rating tier, no rankings row, or a past season's row", () => {
    // 72.4 prints 7.2 and earns bronze Elite; use a below-6.0 rating for the no-tier case.
    expect(tiers(renderRow({ ...harker, adjustedRating: 50 }, null))).toEqual([]);
    expect(tiers(renderRow(null, null))).toEqual([]);
    expect(tiers(renderRow(pastKansas, null))).toEqual([]);
  });
});

describe("VideoListRow past-season team cells", () => {
  it("shows the season's last names and rank, linked to the past team's page", () => {
    const html = renderRow(pastKansas, null);
    expect(html).toContain("Katz &amp; Robinson");
    expect(html).toContain("#1");
    expect(html).toContain('href="/@kansas-katz-robinson"');
    expect(html).not.toContain('title="Search for Harker LL"');
  });
});

describe("WatchSearchBox", () => {
  it("renders a search form", () => {
    const html = renderToStaticMarkup(createElement(WatchSearchBox, { onSearch: () => {} }));
    expect(html).toContain('role="search"');
    expect(html).toContain('aria-label="Search videos"');
  });
});
