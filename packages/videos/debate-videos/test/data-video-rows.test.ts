import { describe, expect, it } from "vite-plus/test";
import {
  buildVideoRows,
  canonicalCategoryLabel,
  categoryKeyAliases,
  formatSeasonLabel,
  isRecentlyPublished,
  seasonYearDigits,
  normalizeCategoryKey,
  NEW_VIDEO_WINDOW_MS,
  publishedMsForDate,
  seasonYearForDate,
  stripTournamentYear,
  tupleToVideoRow,
  videoRowToTuple,
  LEGACY_SEASON,
} from "../src/data/video-rows";

const ROUND_TUPLE = [
  "vid-round",
  "TOC FINALS - GBN CR vs MBA HL",
  "2026-04-14",
  "LASA Debate",
  3657,
  "Elimination round",
  1,
  "2026 TOC",
  "Finals",
  "GBN CR",
  "MBA HL",
  false,
  null,
  null,
  null,
  true,
  "https://example.com/docs",
];

const LECTURE_TUPLE = [
  "vid-lecture",
  "Critique basics",
  "2019-11-02",
  "Coach Channel",
  1200,
  "Intro to the K",
  "Critique / Critical Theory",
];

describe("seasonYearForDate", () => {
  it("puts a July-onward date in the next season", () => {
    expect(seasonYearForDate("2025-09-14")).toBe(2026);
    expect(seasonYearForDate("2025-07-01")).toBe(2026);
    expect(seasonYearForDate("2026-07-01")).toBe(2027);
    expect(seasonYearForDate("2026-08-03")).toBe(2027);
  });

  it("puts a pre-July date in the current season", () => {
    expect(seasonYearForDate("2026-04-14")).toBe(2026);
    expect(seasonYearForDate("2026-06-30")).toBe(2026);
  });

  it("marks pre-2010 content as legacy", () => {
    expect(seasonYearForDate("2009-12-31")).toBe(LEGACY_SEASON);
    expect(seasonYearForDate("2010-06-30")).toBe(LEGACY_SEASON);
  });

  it("falls back to legacy for unparseable dates", () => {
    expect(seasonYearForDate("not a date")).toBe(LEGACY_SEASON);
    expect(seasonYearForDate("")).toBe(LEGACY_SEASON);
  });
});

describe("stripTournamentYear", () => {
  it("drops a leading calendar year", () => {
    expect(stripTournamentYear("2026 TOC")).toBe("TOC");
    expect(stripTournamentYear("2019 Apple Valley")).toBe("Apple Valley");
  });

  it("drops a year wherever it sits in the name", () => {
    expect(stripTournamentYear("Wake Forest 2009")).toBe("Wake Forest");
    expect(stripTournamentYear("Harvard 2024 Invitational")).toBe("Harvard Invitational");
    expect(stripTournamentYear("2023-24 Glenbrooks")).toBe("Glenbrooks");
    expect(stripTournamentYear("Harvard (2024)")).toBe("Harvard");
    expect(stripTournamentYear("2024 - Bronx")).toBe("Bronx");
    expect(stripTournamentYear("Greenhill '24")).toBe("Greenhill");
  });

  it("drops a two-digit year glued to a championship code", () => {
    expect(stripTournamentYear("TOC21")).toBe("TOC");
    expect(stripTournamentYear("Nats 18")).toBe("Nats");
  });

  it("keeps other numbers and returns null when only a year was saved", () => {
    expect(stripTournamentYear("Blake 2")).toBe("Blake 2");
    expect(stripTournamentYear("2024")).toBeNull();
  });

  it("leaves a title with no leading year untouched", () => {
    expect(stripTournamentYear("TOC")).toBe("TOC");
  });

  it("passes through null", () => {
    expect(stripTournamentYear(null)).toBeNull();
  });
});

describe("formatSeasonLabel", () => {
  it("formats a season year as a two-digit range", () => {
    expect(formatSeasonLabel(2025)).toBe("24-25");
    expect(formatSeasonLabel(2020)).toBe("19-20");
  });

  it("labels the legacy sentinel", () => {
    expect(formatSeasonLabel(LEGACY_SEASON)).toBe("Legacy");
  });
});

describe("seasonYearDigits", () => {
  it("names both halves and which one is active", () => {
    expect(seasonYearDigits(2027, 2026)).toMatchObject({
      startDigits: "26",
      endDigits: "27",
      emphasize: "start",
    });
    expect(seasonYearDigits(2027, 2027).emphasize).toBe("end");
  });
});

describe("publishedMsForDate", () => {
  it("parses long-form dates so they sort with the ISO ones", () => {
    expect(publishedMsForDate("May 14, 2013")).toBe(Date.parse("May 14, 2013"));
    expect(publishedMsForDate("2013-05-14")).toBeGreaterThan(0);
  });

  it("returns 0 for unparseable dates", () => {
    expect(publishedMsForDate("whenever")).toBe(0);
  });
});

describe("normalizeCategoryKey", () => {
  it("slugifies a category label", () => {
    expect(normalizeCategoryKey("Critique / Critical Theory")).toBe("critique___critical_theory");
    expect(normalizeCategoryKey("Demo Debates")).toBe("demo_debates");
  });

  it("is idempotent, so an already-slugged value passes through", () => {
    expect(normalizeCategoryKey("demo_debates")).toBe("demo_debates");
  });
});

describe("tupleToVideoRow", () => {
  it("maps a round tuple onto its columns", () => {
    const row = tupleToVideoRow(ROUND_TUPLE, "round")!;
    expect(row).toMatchObject({
      videoId: "vid-round",
      source: "round",
      style: 1,
      category: null,
      categoryKey: null,
      tournament: "TOC",
      roundLevel: "Finals",
      affTeam: "GBN CR",
      negTeam: "MBA HL",
      affWin: false,
      isTopPick: true,
      speechDocsUrl: "https://example.com/docs",
      seasonYear: 2026,
    });
    expect(row.searchText).toContain("toc finals");
    expect(row.searchText).toContain("lasa debate");
  });

  it("files an ACC Debate Tournament round under ACC and keeps its style", () => {
    const row = tupleToVideoRow(
      ["vid-acc", "2024 ACC Debate Tournament - Notre Dame vs Georgia Tech", "2024-03-02", "ACC Debate", 900, "", 4],
      "round",
    )!;
    expect(row).toMatchObject({ style: 4, category: "ACC", categoryKey: "acc" });
  });

  it("files Super Debate lectures under Open Super Debates, and rounds keep their style", () => {
    const lecture = tupleToVideoRow(
      ["vid-sd", "Chicago Super Debate Night 1 Recap", "2026-03-02", "SuperDebate", 10, "", "Documentaries & Culture"],
      "lecture",
    )!;
    expect(lecture).toMatchObject({ style: null, category: "Open Super Debates", categoryKey: "open_super_debates" });
    const round = tupleToVideoRow(["vid-sd2", "Night 2: A vs B", "2026-03-02", "Super Debater", 10, "", 2], "round")!;
    expect(round).toMatchObject({ style: 2, category: "Open Super Debates", categoryKey: "open_super_debates" });
  });

  it("files a Congressional Debate lecture under Congress, but leaves a US Congress topic lecture alone", () => {
    const congress = tupleToVideoRow(
      ["vid-cg", "Congressional Debate: writing legislation", "2026-03-02", "Victory Briefs", 10, "", "Novice & Introductory"],
      "lecture",
    )!;
    expect(congress).toMatchObject({ style: null, category: "Congress", categoryKey: "congress" });
    const topic = tupleToVideoRow(
      ["vid-cg2", "Should Congress ban TikTok? Topic analysis", "2026-03-02", "Victory Briefs", 10, "", "Topic Lectures"],
      "lecture",
    )!;
    expect(topic).toMatchObject({ category: "Topic Lectures" });
  });

  it("maps a lecture tuple's category and leaves the style unset", () => {
    const row = tupleToVideoRow(LECTURE_TUPLE, "lecture")!;
    expect(row.style).toBeNull();
    expect(row.category).toBe("Critique / Critical Theory");
    expect(row.categoryKey).toBe("critique___critical_theory");
    expect(row.isTopPick).toBe(false);
  });

  it("flags videos listed in the top-picks asset", () => {
    const row = tupleToVideoRow(LECTURE_TUPLE, "lecture", new Set(["vid-lecture"]))!;
    expect(row.isTopPick).toBe(true);
  });

  it("skips tuples with no video id", () => {
    expect(tupleToVideoRow([], "round")).toBeNull();
    expect(tupleToVideoRow(["   "], "round")).toBeNull();
  });
});

describe("videoRowToTuple", () => {
  it("round-trips a round back into its tuple form, minus the tournament year plus the trailing season", () => {
    const row = tupleToVideoRow(ROUND_TUPLE, "round")!;
    expect(videoRowToTuple(row)).toEqual([
      ...ROUND_TUPLE.slice(0, 7),
      "TOC",
      ...ROUND_TUPLE.slice(8),
      2026,
    ]);
  });

  it("keeps the trailing season slot so trimming stops there", () => {
    const row = tupleToVideoRow(LECTURE_TUPLE, "lecture")!;
    const tuple = videoRowToTuple(row);
    expect(tuple).toHaveLength(18);
    expect(tuple[6]).toBe("Critique / Critical Theory");
    expect(tuple[17]).toBe(2020);
  });
});

describe("buildVideoRows", () => {
  const assets = {
    rounds: [{ data: [ROUND_TUPLE] }],
    lectures: { data: [LECTURE_TUPLE, ROUND_TUPLE] },
    topPicks: { data: ["vid-lecture"] },
  };

  it("merges the assets into one row per video id", () => {
    const rows = buildVideoRows(assets);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.videoId)).toEqual(["vid-round", "vid-lecture"]);
  });

  it("keeps the round metadata for a video that appears in both assets", () => {
    const rows = buildVideoRows(assets);
    expect(rows.find((r) => r.videoId === "vid-round")?.source).toBe("round");
  });

  it("applies the top-picks list", () => {
    const rows = buildVideoRows(assets);
    expect(rows.find((r) => r.videoId === "vid-lecture")?.isTopPick).toBe(true);
  });
});

describe("isRecentlyPublished", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");

  it("uses a two-week window", () => {
    expect(NEW_VIDEO_WINDOW_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(isRecentlyPublished(publishedMsForDate("2026-12-01"), now)).toBe(true);
    // 22 days ago — outside two weeks (was inside the brief 30-day window).
    expect(isRecentlyPublished(publishedMsForDate("2026-11-20"), now)).toBe(false);
    expect(isRecentlyPublished(publishedMsForDate("2026-11-01"), now)).toBe(false);
    expect(isRecentlyPublished(0, now)).toBe(false);
  });
});

describe("merged lecture categories", () => {
  it("folds Topic Analysis into Topic Lectures", () => {
    expect(normalizeCategoryKey("Topic Analysis")).toBe("topic_lectures");
    expect(normalizeCategoryKey("topic_analysis")).toBe("topic_lectures");
    expect(canonicalCategoryLabel("Topic Analysis")).toBe("Topic Lectures");
    expect(canonicalCategoryLabel("Demo Debates")).toBe("Demo Debates");
  });

  it("folds Lincoln-Douglas into LD Lectures", () => {
    expect(normalizeCategoryKey("Lincoln-Douglas")).toBe("ld_lectures");
    expect(normalizeCategoryKey("lincoln-douglas")).toBe("ld_lectures");
    expect(canonicalCategoryLabel("Lincoln-Douglas")).toBe("LD Lectures");
    expect(categoryKeyAliases("ld_lectures")).toEqual(
      expect.arrayContaining(["ld_lectures", "lincoln-douglas", "lincoln_douglas"]),
    );
  });

  it("matches old stored keys when filtering on the merged key", () => {
    expect(categoryKeyAliases("topic_lectures")).toEqual(["topic_lectures", "topic_analysis"]);
    expect(categoryKeyAliases("topic_analysis")).toEqual(["topic_lectures", "topic_analysis"]);
    expect(categoryKeyAliases("demo_debates")).toEqual(["demo_debates"]);
  });

  it("builds rows for old Topic Analysis tuples under the merged category", () => {
    const row = tupleToVideoRow(["vid-topic", "2024 Topic Analysis", "2024-08-01", "Champion Briefs", 10, "", "Topic Analysis"], "lecture");
    expect(row?.category).toBe("Topic Lectures");
    expect(row?.categoryKey).toBe("topic_lectures");
  });
});
