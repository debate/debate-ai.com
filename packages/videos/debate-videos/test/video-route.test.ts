/**
 * @fileoverview The canonical video address: `/<topic code>/<tournament>/<round>/<teams>`
 * for a tagged round with a topic code, `/videos/<season>/<format>/<tournament>/<round>/<teams>`
 * for any other, `/videos/<season>/<event>/<matchup>` for anything else.
 *
 * What is pinned here is what a URL scheme has to guarantee to be worth
 * changing to:
 *   - the season comes from the *season*, not the upload date, or a March
 *     final files under the wrong year;
 *   - stale segments are detected, so a corrected title or tournament
 *     redirects instead of leaving two addresses for one video;
 *   - the matchup segment stays bounded, however many arguments a round has.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  eventSegment,
  parseFormatSegment,
  isCanonicalVideoRoute,
  legacyVideoRouteHref,
  previousVideoRouteHref,
  shortRoundSegment,
  matchupSegment,
  parseRoundTitle,
  parseSeasonSegment,
  parseVideoRouteMatchup,
  seasonSegment,
  teamsSegment,
  untitledVideoRouteHref,
  videoLibraryRouteHref,
  videoRouteHref,
  videoRouteParts,
  videoRouteSegments,
} from "../src/lib/video-route";
import type { VideoType } from "../src/types/videos";

/** A fully tagged college round, as the feed hands one over. */
const ndtFinal: VideoType = [
  "dQw4w9WgXcQ",
  "2006 NDT Finals — Northwestern vs Michigan State",
  "2006-03-27",
  "Debate Archive",
  48_000,
  "The final round of the 2006 National Debate Tournament.",
  4,
  "2006 NDT",
  "Finals",
  "Northwestern GW",
  "Michigan State BP",
  true,
  "4-1",
  null,
  null,
  true,
  null,
  2006,
];

describe("videoRouteSegments", () => {
  it("files a round under its season, format, tournament, round and teams", () => {
    expect(videoRouteSegments(videoRouteParts(ndtFinal))).toEqual({
      code: "cpd06",
      season: "05-06",
      format: "cpd",
      event: "ndt",
      matchup: "finals",
      teams: "northwestern-gw-michigan-state-bp",
    });
  });

  it("builds the whole path from a tuple, starting with the topic code", () => {
    expect(videoRouteHref(ndtFinal)).toBe("/cpd06/ndt/finals/northwestern-gw-michigan-state-bp");
  });

  it("keeps the /videos path a round had before topic codes", () => {
    expect(videoLibraryRouteHref(ndtFinal)).toBe("/videos/05-06/cpd/ndt/finals/northwestern-gw-michigan-state-bp");
  });

  it("rebuilds the path with the bare-year season links used before", () => {
    expect(videoRouteHref(ndtFinal, "year", false)).toBe(
      "/videos/2006/ndt/finals/northwestern-gw-michigan-state-bp",
    );
  });

  it("rebuilds the path from before the format segment", () => {
    expect(videoRouteHref(ndtFinal, "season", false)).toBe(
      "/videos/05-06/ndt/finals/northwestern-gw-michigan-state-bp",
    );
  });

  it("spells each format the way debaters name the division", () => {
    const formatOf = (style: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9) =>
      videoLibraryRouteHref({ videoId: "x", title: "t", seasonYear: 2027, style, tournament: "Trevian", roundLevel: "Octafinals", affTeam: "New Trier MY" }).split("/")[3];
    expect(([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map(formatOf)).toEqual(["vcx", "pf", "ld", "cpd", "wsd", "acc", "misc", "parli", "congress"]);
    expect(parseFormatSegment("CPD")).toBe(4);
    expect(parseFormatSegment("ndt")).toBeNull();
  });

  it("falls back to the format for a round with no tournament", () => {
    expect(
      videoRouteHref({
        videoId: "abcdefghijk",
        title: "t",
        seasonYear: 2022,
        style: 4,
        roundLevel: "Semifinals",
        affTeam: "Dartmouth SV",
      }),
    ).toBe("/videos/21-22/cpd/semifinals/dartmouth-sv");
  });

  it("keeps the /videos path for a round with no tournament, which has no short address", () => {
    expect(
      videoRouteSegments({
        videoId: "abcdefghijk",
        title: "t",
        seasonYear: 2022,
        style: 4,
        roundLevel: "Semifinals",
        affTeam: "Dartmouth SV",
      }).code,
    ).toBeUndefined();  });

  it("keeps three segments for a video with no round or no teams", () => {
    expect(
      videoRouteHref({
        videoId: "abcdefghijk",
        title: "How to give a 2NR",
        seasonYear: 2019,
        style: "Critique / Critical Theory",
      }),
    ).toBe("/videos/18-19/critique-critical-theory/how-to-give-a-2nr");
    expect(
      videoRouteHref({
        videoId: "abcdefghijk",
        title: "t",
        seasonYear: 2022,
        style: 4,
        tournament: "NDT",
        affTeam: "Dartmouth SV",
        negTeam: "Michigan PR",
      }),
    ).toBe("/videos/21-22/cpd/ndt/dartmouth-sv-vs-michigan-pr");
  });
});

describe("parseRoundTitle", () => {
  it("reads year, tournament, round and teams out of a title", () => {
    expect(
      parseRoundTitle(
        "2022 NDT Finals - Dartmouth SV vs Michigan PR  - Round Analysis Infographic for Classrooms",
      ),
    ).toEqual({
      season: "2022",
      tournament: "NDT",
      round: "Finals",
      affTeam: "Dartmouth SV",
      negTeam: "Michigan PR",
    });
  });

  it("handles bracketed years, pipes and side labels", () => {
    expect(parseRoundTitle("[2026] Tournament of Champions Round 6 - Lynbrook BZ vs Peninsula SU [1/2]")).toMatchObject({
      tournament: "Tournament of Champions",
      round: "Round 6",
      affTeam: "Lynbrook BZ",
      negTeam: "Peninsula SU",
    });
    expect(
      parseRoundTitle(
        "Round Analysis | Glenbrooks 2016 Quarters Ardrey Kell KM (Aff) vs Mission KM | Public Forum Debate",
      ),
    ).toMatchObject({ season: "2016", tournament: "Glenbrooks", affTeam: "Ardrey Kell KM", negTeam: "Mission KM" });
    expect(
      parseRoundTitle("2015 Tournament of Champions LD Quarters Sacred Heart AT vs. University DB Round Analysis"),
    ).toMatchObject({ negTeam: "University DB" });
  });

  it("leaves a lecture alone", () => {
    expect(parseRoundTitle("DDI 2020 - Cap K vs Critical Affs - Garrett")).toBeNull();
    expect(parseRoundTitle("Non-Framework Strategies vs K Affs")).toBeNull();
    expect(parseRoundTitle("2019 November December Practice Round Pranav (Aff) vs Elijah (Neg)")).toBeNull();
  });
});

describe("videoRouteHref for untagged videos", () => {
  it("gives a lecture whose title is a round the round's shape, marked with its category", () => {
    expect(
      videoRouteHref({
        videoId: "Afl7_hl-H0c",
        title: "2022 NDT Finals - Dartmouth SV vs Michigan PR  - Round Analysis Infographic for Classrooms",
        seasonYear: 2027,
        style: "Round Analysis",
      }),
    ).toBe("/videos/21-22/ndt/finals/dartmouth-sv-michigan-pr/analysis");
  });

  it("gives each part of a round uploaded in pieces its own address", () => {
    const part = (n: number) =>
      videoRouteHref({
        videoId: "abcdefghijk",
        title: `2025 Shirley - Finals - Emory GS vs Kansas LS - Part ${n}`,
        seasonYear: 2025,
        style: 4,
        tournament: "Shirley",
        roundLevel: "Finals",
        affTeam: "Emory GS",
        negTeam: "Kansas LS",
      });
    expect(part(1)).toBe("/cpd25/shirley/finals/emory-gs-kansas-ls/part-1");
    expect(part(2)).toBe("/cpd25/shirley/finals/emory-gs-kansas-ls/part-2");
  });

  it("drops a year trailing the tournament name", () => {
    expect(
      videoRouteHref({
        videoId: "abcdefghijk",
        title: "t",
        seasonYear: 2026,
        style: 4,
        tournament: "NDT 2026",
        roundLevel: "Octafinals",
        affTeam: "Michigan State GL",
        negTeam: "Dartmouth CG",
      }),
    ).toBe("/cpd26/ndt/octafinals/michigan-state-gl-dartmouth-cg");
  });
});

describe("shortRoundSegment", () => {
  it("shortens a numbered prelim and leaves elims alone", () => {
    expect(shortRoundSegment("round-3")).toBe("r3");
    expect(shortRoundSegment("rd-12")).toBe("r12");
    expect(shortRoundSegment("finals")).toBe("finals");
    expect(shortRoundSegment("round-robin")).toBe("round-robin");
  });

  it("spells a tagged prelim's round segment as r3", () => {
    expect(
      videoRouteHref({
        videoId: "abcdefghijk",
        title: "t",
        seasonYear: 2027,
        style: 4,
        tournament: "Kentucky",
        roundLevel: "Round 3",
        affTeam: "Michigan GV",
        negTeam: "Dartmouth CG",
      }),
    ).toBe("/cpd27/kentucky/r3/michigan-gv-dartmouth-cg");
  });
});

describe("legacyVideoRouteHref", () => {
  it("rebuilds the three-segment path a round had before", () => {
    expect(legacyVideoRouteHref(ndtFinal)).toBe(
      "/videos/05-06/college-ndt/northwestern-gw-vs-michigan-state-bp-finals",
    );
  });
});

describe("previousVideoRouteHref", () => {
  it("rebuilds the four-segment path whose teams carried vs and the variant", () => {
    expect(previousVideoRouteHref(ndtFinal)).toBe(
      "/videos/05-06/ndt/finals/northwestern-gw-vs-michigan-state-bp",
    );
    expect(
      previousVideoRouteHref({
        videoId: "Afl7_hl-H0c",
        title: "2022 NDT Finals - Dartmouth SV vs Michigan PR  - Round Analysis Infographic for Classrooms",
        seasonYear: 2027,
        style: "Round Analysis",
      }),
    ).toBe("/videos/21-22/ndt/finals/dartmouth-sv-vs-michigan-pr-round-analysis");
    expect(
      previousVideoRouteHref({ videoId: "x", title: "How to give a 2NR", style: "Critique" }),
    ).toBeNull();
  });
});

describe("teamsSegment", () => {
  it("names both teams, or the one recorded", () => {
    expect(teamsSegment({ videoId: "x", title: "t", affTeam: "Dartmouth SV", negTeam: "Michigan PR" })).toBe(
      "dartmouth-sv-michigan-pr",
    );
    expect(teamsSegment({ videoId: "x", title: "t", negTeam: "Michigan PR" })).toBe("michigan-pr");
    expect(teamsSegment({ videoId: "x", title: "t" })).toBe("");
  });
});

describe("parseSeasonSegment", () => {
  it("reads the year a season ends from either spelling", () => {
    expect(parseSeasonSegment("26-27")).toBe(2027);
    expect(parseSeasonSegment("2027")).toBe(2027);
    expect(parseSeasonSegment("99-00")).toBe(2000);
  });

  it("rejects anything that is not one season", () => {
    expect(parseSeasonSegment("26-28")).toBeNull();
    expect(parseSeasonSegment("archive")).toBeNull();
    expect(parseSeasonSegment("policy")).toBeNull();
    expect(parseSeasonSegment(null)).toBeNull();
  });
});

describe("seasonSegment", () => {
  it("prefers the season over the publish date", () => {
    // A round debated in March 2006 belongs to the 2005-06 season, and an
    // upload posted months later still does.
    expect(seasonSegment({ videoId: "x", title: "t", date: "2007-01-04", seasonYear: 2006 })).toBe(
      "05-06",
    );
  });

  it("spells a season as the two years it spans, across centuries", () => {
    expect(seasonSegment({ videoId: "x", title: "t", seasonYear: 2027 })).toBe("26-27");
    expect(seasonSegment({ videoId: "x", title: "t", seasonYear: 2000 })).toBe("99-00");
  });

  it("falls back to the season of the publish date when no season is recorded", () => {
    expect(seasonSegment({ videoId: "x", title: "t", date: "2019-11-02" })).toBe("19-20");
    expect(seasonSegment({ videoId: "x", title: "t", date: "2019-04-02" })).toBe("18-19");
  });

  it("rebuilds the bare year older paths used", () => {
    expect(seasonSegment({ videoId: "x", title: "t", seasonYear: 2027 }, "year")).toBe("2027");
    expect(seasonSegment({ videoId: "x", title: "t", date: "2019-11-02" }, "year")).toBe("2019");
  });

  it("files an unparseable date under the archive", () => {
    expect(seasonSegment({ videoId: "x", title: "t", date: "sometime" })).toBe("archive");
    expect(seasonSegment({ videoId: "x", title: "t" })).toBe("archive");
  });
});

describe("eventSegment", () => {
  it("drops the year a tournament name repeats", () => {
    expect(
      eventSegment({ videoId: "x", title: "t", style: 2, tournament: "2026 Tournament of Champions" }),
    ).toBe("pf-tournament-of-champions");
  });

  it("stands on the format alone when there is no tournament", () => {
    expect(eventSegment({ videoId: "x", title: "t", style: 3 })).toBe("ld");
  });

  it("has a word for the WSD, ACC and Misc styles", () => {
    expect(eventSegment({ videoId: "x", title: "t", style: 5 })).toBe("wsd");
    expect(eventSegment({ videoId: "x", title: "t", style: 6, tournament: "2024 ACC Debate Tournament" })).toBe(
      "acc-acc-debate-tournament",
    );
    expect(eventSegment({ videoId: "x", title: "t", style: 7 })).toBe("misc");
  });

  it("files a lecture under its category", () => {
    expect(eventSegment({ videoId: "x", title: "t", style: "Critique / Critical Theory" })).toBe(
      "critique-critical-theory",
    );
  });

  it("has a segment for a video with nothing recorded at all", () => {
    expect(eventSegment({ videoId: "x", title: "t" })).toBe("library");
  });
});

describe("matchupSegment", () => {
  it("names both teams and the round", () => {
    expect(
      matchupSegment({
        videoId: "abcdefghijk",
        title: "Anything",
        affTeam: "Michigan KM",
        negTeam: "Kentucky BC",
        roundLevel: "Octafinals",
      }),
    ).toBe("michigan-km-vs-kentucky-bc-octafinals");
  });

  it("adds the arguments that were run when there is room", () => {
    expect(
      matchupSegment({
        videoId: "abcdefghijk",
        title: "Anything",
        affTeam: "Emory",
        negTeam: "Harvard",
        arg1ac: "Antitrust",
        arg2nr: "Cap K",
      }),
    ).toBe("emory-vs-harvard-antitrust-cap-k");
  });

  it("stops adding pieces rather than growing without bound", () => {
    const segment = matchupSegment({
      videoId: "abcdefghijk",
      title: "Anything",
      affTeam: "A very long university team name that keeps going",
      negTeam: "Another extremely long university team name as well",
      roundLevel: "Quarterfinals",
      arg1ac: "An argument with a name nobody would ever shorten",
    });
    expect(segment.length).toBeLessThanOrEqual(90);
  });

  it("falls back to the title for a video with no teams", () => {
    expect(
      matchupSegment({ videoId: "abcdefghijk", title: "How to give a 2NR" }),
    ).toBe("how-to-give-a-2nr");
  });
});

describe("a video whose tags name no team", () => {
  const untaggedFinal = {
    videoId: "abcdefghijk",
    title: "Greenhill vs Westminster",
    seasonYear: 2027,
    style: 1,
    roundLevel: "Finals",
  } as const;

  it("adds the title after the round, so the address names one video", () => {
    expect(videoRouteHref(untaggedFinal)).toBe("/videos/26-27/vcx/finals-greenhill-vs-westminster");
  });

  it("uses the title alone when it already says the round", () => {
    expect(matchupSegment({ ...untaggedFinal, title: "Policy Finals Highlights" })).toBe(
      "policy-finals-highlights",
    );
  });

  it("keeps the old partial address so it can redirect", () => {
    expect(untitledVideoRouteHref(untaggedFinal)).toBe("/videos/26-27/policy/finals");
    expect(untitledVideoRouteHref(untaggedFinal, "year")).toBe("/videos/2027/policy/finals");
    expect(untitledVideoRouteHref({ videoId: "x", title: "How to give a 2NR" })).toBeNull();
    expect(untitledVideoRouteHref(ndtFinal)).toBeNull();
  });
});

describe("parseVideoRouteMatchup", () => {
  it("returns the segment as-is", () => {
    expect(parseVideoRouteMatchup("northwestern-vs-michigan-state-finals")).toBe(
      "northwestern-vs-michigan-state-finals",
    );
    expect(parseVideoRouteMatchup("emory-vs-harvard-a-b_c-d1234")).toBe(
      "emory-vs-harvard-a-b_c-d1234",
    );
  });

  it("returns null for empty input", () => {
    expect(parseVideoRouteMatchup("finals")).toBe("finals");
    expect(parseVideoRouteMatchup("")).toBeNull();
  });
});

describe("isCanonicalVideoRoute", () => {
  const parts = videoRouteParts(ndtFinal);
  const canonical = videoRouteSegments(parts);

  it("accepts the address it builds", () => {
    expect(isCanonicalVideoRoute(parts, canonical)).toBe(true);
  });

  it("ignores case, so an uppercased link is not bounced through a redirect", () => {
    expect(
      isCanonicalVideoRoute(parts, { ...canonical, event: canonical.event.toUpperCase() }),
    ).toBe(true);
  });

  it("rejects a segment left over from before a correction", () => {
    // The tournament was re-tagged, so the old link has to be sent onward.
    expect(isCanonicalVideoRoute(parts, { ...canonical, event: "college-ceda" })).toBe(false);
    expect(isCanonicalVideoRoute(parts, { ...canonical, season: "2007" })).toBe(false);
    expect(isCanonicalVideoRoute(parts, { ...canonical, teams: undefined })).toBe(false);
  });
});
