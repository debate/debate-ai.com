import { describe, expect, it } from "vite-plus/test";
import { tupleToVideoRow, type VideoRow } from "../src/data/video-rows";
import {
  applyWatchedClearsToNewBadgeCounts,
  clampPageSize,
  computeLectureCategories,
  computeVideoFacets,
  computeVideoSuggestions,
  countNewVideoBadgeFields,
  normalizeTournamentName,
  rankKeywordSuggestions,
  rankTournamentSuggestions,
  filterVideoRows,
  parseSeasonFilter,
  queryVideoRows,
  searchTokens,
  seasonKeys,
  sortVideoRows,
  DEFAULT_VIDEO_PAGE_SIZE,
  MAX_VIDEO_PAGE_SIZE,
} from "../src/data/video-query";

/** Builds a row from a compact spec, filling in the fields a test ignores. */
function row(spec: {
  id: string;
  title?: string;
  date: string;
  views?: number;
  style?: number | null;
  category?: string | null;
  source?: "round" | "lecture";
  topPick?: boolean;
  description?: string;
  tournament?: string | null;
  channel?: string;
}): VideoRow {
  return tupleToVideoRow(
    [
      spec.id,
      spec.title ?? spec.id,
      spec.date,
      spec.channel ?? "Channel",
      spec.views ?? 0,
      spec.description ?? "",
      spec.style ?? spec.category ?? null,
      spec.tournament ?? null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      spec.topPick ?? false,
    ],
    spec.source ?? (spec.category ? "lecture" : "round"),
  )!;
}

const ROWS: VideoRow[] = [
  row({ id: "policy-new", date: "2025-09-01", style: 1, views: 10, title: "Policy finals" }),
  row({ id: "pf-new", date: "2025-10-02", style: 2, views: 500, title: "PF octas" }),
  row({ id: "pf-old", date: "2013-02-02", style: 2, views: 50, title: "PF classic" }),
  row({ id: "legacy", date: "2008-01-01", style: 1, views: 5, title: "Ancient round" }),
  row({ id: "lecture-k", date: "2025-08-08", category: "Critique / Critical Theory", views: 200, title: "Critique lecture" }),
  row({ id: "lecture-demo", date: "2024-08-08", category: "Demo Debates", views: 900, title: "Demo debate" }),
  row({ id: "lecture-award", date: "2024-08-09", category: "Awards", views: 3, title: "Award ceremony" }),
  row({ id: "lecture-round", date: "2025-01-05", style: 4, source: "lecture", views: 7, title: "College round in lectures" }),
];

describe("searchTokens", () => {
  it("splits and lowercases the query", () => {
    expect(searchTokens("  TOC   Finals ")).toEqual(["toc", "finals"]);
  });

  it("returns nothing for a blank query", () => {
    expect(searchTokens("")).toEqual([]);
    expect(searchTokens(null)).toEqual([]);
  });
});

describe("parseSeasonFilter", () => {
  it("maps the legacy key to season 0", () => {
    expect(parseSeasonFilter("legacy")).toBe(0);
  });

  it("parses a year and ignores an empty filter", () => {
    expect(parseSeasonFilter("2026")).toBe(2026);
    expect(parseSeasonFilter("")).toBeNull();
    expect(parseSeasonFilter(undefined)).toBeNull();
  });
});

describe("clampPageSize", () => {
  it("defaults and caps the page size", () => {
    expect(clampPageSize(undefined)).toBe(DEFAULT_VIDEO_PAGE_SIZE);
    expect(clampPageSize(0)).toBe(DEFAULT_VIDEO_PAGE_SIZE);
    expect(clampPageSize(10_000)).toBe(MAX_VIDEO_PAGE_SIZE);
    expect(clampPageSize(25)).toBe(25);
  });
});

describe("seasonKeys", () => {
  it("counts down from the newest season to 2011", () => {
    const keys = seasonKeys(2026);
    expect(keys[0]).toBe("2026");
    expect(keys.at(-1)).toBe("2011");
  });
});

describe("filterVideoRows", () => {
  const ids = (params: Parameters<typeof filterVideoRows>[1]) =>
    filterVideoRows(ROWS, params).map((r) => r.videoId);

  it("filters by source", () => {
    expect(ids({ source: "lecture" })).toEqual([
      "lecture-k",
      "lecture-demo",
      "lecture-award",
      "lecture-round",
    ]);
  });

  it("keeps only style-less videos for the lectures tab", () => {
    expect(ids({ lecturesOnly: true })).toEqual(["lecture-k", "lecture-demo", "lecture-award"]);
  });

  it("filters by debate style across both sources", () => {
    expect(ids({ style: 2 })).toEqual(["pf-new", "pf-old"]);
    expect(ids({ style: 4 })).toEqual(["lecture-round"]);
  });

  it("filters by season, including the legacy bucket", () => {
    expect(ids({ year: "2026" })).toEqual(["policy-new", "pf-new", "lecture-k"]);
    expect(ids({ year: "legacy" })).toEqual(["legacy"]);
  });

  it("filters by lecture category slug", () => {
    expect(ids({ categoryKey: "demo_debates" })).toEqual(["lecture-demo"]);
  });

  it("filters by exact channel name, case-insensitively", () => {
    const rows = [
      row({ id: "a", date: "2025-09-01", style: 1, channel: "Victory Briefs" }),
      row({ id: "b", date: "2025-09-02", style: 1, channel: "victory briefs" }),
      row({ id: "c", date: "2025-09-03", style: 1, channel: "Other Channel" }),
      row({ id: "d", date: "2025-09-04", style: 1, title: "Victory Briefs mention", channel: "Elsewhere" }),
    ];
    expect(filterVideoRows(rows, { channel: "Victory Briefs" }).map((r) => r.videoId)).toEqual([
      "a",
      "b",
    ]);
    expect(filterVideoRows(rows, { channel: "  VICTORY BRIEFS " }).map((r) => r.videoId)).toEqual([
      "a",
      "b",
    ]);
  });

  it("lists a style's rounds under the collection that shares its name, as the SQL backend does", () => {
    const rows = [
      row({ id: "wsd-round", date: "2025-09-01", style: 5 }),
      row({ id: "wsd-lecture", date: "2025-09-02", category: "WSD" }),
      row({ id: "acc-round", date: "2025-09-03", style: 6 }),
      row({ id: "pf-round", date: "2025-09-04", style: 2 }),
    ];
    const keys = (categoryKey: string) => filterVideoRows(rows, { categoryKey }).map((r) => r.videoId);
    expect(keys("wsd")).toEqual(["wsd-round", "wsd-lecture"]);
    expect(keys("WSD")).toEqual(["wsd-round", "wsd-lecture"]);
    expect(keys("acc")).toEqual(["acc-round"]);
    // A category with no style twin still matches only its own lectures.
    expect(keys("demo_debates")).toEqual([]);
  });

  it("keeps Mock Trial lectures and style-10 rounds on separate shelves", () => {
    const mtRound = row({ id: "mt-round", date: "2025-09-01", style: 10 });
    const mtLecture = row({ id: "mt-lecture", date: "2025-09-02", category: "Mock Trial" });
    // Legacy dual-shelf rows kept style 10 and category Mock Trial together.
    const legacy = {
      ...mtRound,
      videoId: "mt-round-with-old-category",
      category: "Mock Trial",
      categoryKey: "mock_trial",
    };
    const rows = [mtRound, mtLecture, legacy];
    // Without lecturesOnly, a legacy row still matches the category key — the
    // `/lectures/mock_trial` page forces lecturesOnly so those drop out.
    expect(filterVideoRows(rows, { categoryKey: "mock_trial" }).map((r) => r.videoId)).toEqual([
      "mt-lecture",
      "mt-round-with-old-category",
    ]);
    // `/videos/mock_trial` filters by style 10 only (no dual-shelf lecture OR).
    expect(filterVideoRows(rows, { style: 10 }).map((r) => r.videoId)).toEqual([
      "mt-round",
      "mt-round-with-old-category",
    ]);
    expect(filterVideoRows(rows, { categoryKey: "mock_trial" }).map((r) => r.videoId)).not.toContain(
      "mt-round",
    );
    expect(
      filterVideoRows(rows, { categoryKey: "mock_trial", lecturesOnly: true }).map((r) => r.videoId),
    ).toEqual(["mt-lecture"]);
  });

  it("keeps Parli lectures and style-8 rounds on separate shelves", () => {
    const parliRound = row({
      id: "parli-round",
      date: "2025-09-01",
      style: 8,
      title: "2024 NPDA Parliamentary Final: UoP GG vs Saint Marys MP",
    });
    const parliLectures = [
      row({ id: "parli-lec-1", date: "2025-08-20", category: "Parli", title: "Lay Debate Lecture | Aarav Motivala" }),
      row({ id: "parli-lec-2", date: "2025-08-19", category: "Parli", title: "Prepping in Parliamentary Debate | Siona Belawat" }),
      row({ id: "parli-lec-3", date: "2025-08-18", category: "Parli", title: "Lay Debate in Parliamentary Debate | Siona Belawat" }),
      row({ id: "parli-lec-4", date: "2025-08-17", category: "Parli", title: "Introduction to Speeches in Parliamentary Debate | Siona Belawat" }),
      row({ id: "parli-lec-5", date: "2025-08-16", category: "Parli", title: "Structure of Parliamentary Debate | Siona Belawat" }),
      row({ id: "parli-lec-6", date: "2025-08-15", category: "Parli", title: "Lay Debate Lecture | Sudeep Vattikuti" }),
    ];
    const legacy = {
      ...parliRound,
      videoId: "parli-round-with-old-category",
      category: "Parli",
      categoryKey: "parli",
    };
    const rows = [parliRound, ...parliLectures, legacy];

    // `/videos/parli` filters by style 8 only (no dual-shelf lecture OR).
    expect(filterVideoRows(rows, { style: 8 }).map((r) => r.videoId)).toEqual([
      "parli-round",
      "parli-round-with-old-category",
    ]);
    // `/lectures/parli` forces lecturesOnly so style-8 rounds stay off it.
    expect(
      filterVideoRows(rows, { categoryKey: "parli", lecturesOnly: true }).map((r) => r.videoId),
    ).toEqual(parliLectures.map((r) => r.videoId));
    expect(filterVideoRows(rows, { categoryKey: "parli" }).map((r) => r.videoId)).not.toContain(
      "parli-round",
    );
  });

  it("requires every search token to match", () => {
    expect(ids({ q: "pf" })).toEqual(["pf-new", "pf-old"]);
    expect(ids({ q: "pf classic" })).toEqual(["pf-old"]);
    expect(ids({ q: "pf nonexistent" })).toEqual([]);
  });

  it("restricts to an explicit id list", () => {
    expect(ids({ ids: ["legacy", "pf-old"] })).toEqual(["pf-old", "legacy"]);
  });

  it("drops an explicit id deny-list", () => {
    expect(ids({ excludeIds: ["legacy", "pf-old"] })).toEqual([
      "policy-new",
      "pf-new",
      "lecture-k",
      "lecture-demo",
      "lecture-award",
      "lecture-round",
    ]);
  });

  it("drops hidden debate styles while keeping lectures", () => {
    expect(ids({ excludeStyles: [2] })).not.toContain("pf-new");
    expect(ids({ excludeStyles: [2] })).not.toContain("pf-old");
    expect(ids({ excludeStyles: [2] })).toContain("lecture-k");
    expect(ids({ excludeStyles: [2] })).toContain("policy-new");
  });

  it("drops hidden lecture categories while keeping rounds and other lectures", () => {
    expect(ids({ excludeCategories: ["critique___critical_theory"] })).not.toContain("lecture-k");
    expect(ids({ excludeCategories: ["critique___critical_theory"] })).toContain("lecture-demo");
    expect(ids({ excludeCategories: ["critique___critical_theory"] })).toContain("pf-new");
    expect(ids({ excludeCategories: ["demo_debates"] })).not.toContain("lecture-demo");
    expect(ids({ excludeCategories: ["demo_debates"] })).toContain("lecture-k");
  });

  it("keeps a hidden lecture category when browsing its own page", () => {
    expect(ids({ categoryKey: "critique___critical_theory", excludeCategories: ["critique___critical_theory"] })).toEqual([
      "lecture-k",
    ]);
  });

  it("ignores an empty deny-list", () => {
    expect(ids({ excludeIds: [] })).toEqual(ROWS.map((r) => r.videoId));
  });

  it("combines filters", () => {
    expect(ids({ style: 2, year: "2026", q: "octas" })).toEqual(["pf-new"]);
  });

  it("matches the tournament field case-insensitively, unlike q's free-text scan", () => {
    const rows: VideoRow[] = [
      row({ id: "toc-final", date: "2025-09-01", tournament: "TOC" }),
      row({ id: "toc-semis", date: "2025-08-30", tournament: "TOC" }),
      row({
        id: "unrelated-mentions-toc",
        date: "2025-08-01",
        tournament: "Blake",
        description: "A recap discussing last year's TOC results.",
      }),
    ];
    const tournamentIds = (params: Parameters<typeof filterVideoRows>[1]) =>
      filterVideoRows(rows, params).map((r) => r.videoId);

    // The dedicated `tournament` filter only matches the tournament column.
    expect(tournamentIds({ tournament: "TOC" })).toEqual(["toc-final", "toc-semis"]);
    expect(tournamentIds({ tournament: "toc" })).toEqual(["toc-final", "toc-semis"]);

    // The generic `q` filter, by contrast, also pulls in a video that merely
    // mentions the tournament in its description — the false positive
    // `tournament` exists to avoid.
    expect(tournamentIds({ q: "toc" })).toEqual(["toc-final", "toc-semis", "unrelated-mentions-toc"]);
  });

  it("drops rows with no tournament when a tournament filter is set", () => {
    const rows: VideoRow[] = [
      row({ id: "with-tournament", date: "2025-09-01", tournament: "TOC" }),
      row({ id: "without-tournament", date: "2025-09-01" }),
    ];
    expect(filterVideoRows(rows, { tournament: "TOC" }).map((r) => r.videoId)).toEqual([
      "with-tournament",
    ]);
  });
});

describe("sortVideoRows", () => {
  it("sorts by recency by default", () => {
    const sorted = sortVideoRows([...ROWS]).map((r) => r.videoId);
    expect(sorted[0]).toBe("pf-new");
    expect(sorted.at(-1)).toBe("legacy");
  });

  it("sorts by view count when asked", () => {
    const sorted = sortVideoRows([...ROWS], "Views").map((r) => r.videoId);
    expect(sorted[0]).toBe("lecture-demo");
    expect(sorted[1]).toBe("pf-new");
  });

  it("breaks ties by id so paging stays stable", () => {
    const tied = [
      row({ id: "b", date: "2025-01-01", views: 1 }),
      row({ id: "a", date: "2025-01-01", views: 1 }),
    ];
    expect(sortVideoRows([...tied]).map((r) => r.videoId)).toEqual(["a", "b"]);
    expect(sortVideoRows([...tied], "Views").map((r) => r.videoId)).toEqual(["a", "b"]);
  });
});

describe("queryVideoRows", () => {
  it("returns one page plus the unpaginated total", () => {
    const first = queryVideoRows(ROWS, { limit: 3, offset: 0 });
    expect(first.rows.map((r) => r.videoId)).toEqual(["pf-new", "policy-new", "lecture-k"]);
    expect(first.total).toBe(ROWS.length);

    const second = queryVideoRows(ROWS, { limit: 3, offset: 3 });
    expect(second.total).toBe(ROWS.length);
    expect(second.rows.map((r) => r.videoId)).not.toContain("pf-new");
  });

  it("pages through every match exactly once", () => {
    const seen: string[] = [];
    for (let offset = 0; offset < ROWS.length; offset += 2) {
      seen.push(...queryVideoRows(ROWS, { limit: 2, offset }).rows.map((r) => r.videoId));
    }
    expect(new Set(seen).size).toBe(ROWS.length);
  });
});

describe("computeVideoFacets", () => {
  it("counts seasons while ignoring the active season filter", () => {
    const facets = computeVideoFacets(ROWS, { year: "2026" });
    expect(facets.yearCounts["2026"]).toBe(3);
    expect(facets.yearCounts["2013"]).toBe(1);
    expect(facets.yearCounts.legacy).toBe(1);
  });

  it("applies the style filter to the season counts", () => {
    const facets = computeVideoFacets(ROWS, { style: 2 });
    expect(facets.yearCounts["2026"]).toBe(1);
    expect(facets.yearCounts.legacy).toBeUndefined();
  });

  it("counts styles while ignoring the active style filter", () => {
    const facets = computeVideoFacets(ROWS, { style: 1 });
    expect(facets.styleCounts[1]).toBe(2);
    expect(facets.styleCounts[2]).toBe(2);
  });

  it("applies the season filter to the style counts", () => {
    const facets = computeVideoFacets(ROWS, { year: "2026" });
    expect(facets.styleCounts).toEqual({ 1: 1, 2: 1 });
  });

  it("ignores the search term, so dropdowns keep showing library totals", () => {
    expect(computeVideoFacets(ROWS, { q: "octas" })).toEqual(computeVideoFacets(ROWS, {}));
  });

  it("deducts hidden videos from both dimensions' counts", () => {
    // "pf-new" (style 2, season 2026) hidden: the style-2 and 2026 counts
    // must each drop by exactly one, everything else stays put.
    const withoutHidden = computeVideoFacets(ROWS, {});
    const withHidden = computeVideoFacets(ROWS, { excludeIds: ["pf-new"] });
    expect(withHidden.yearCounts["2026"]).toBe((withoutHidden.yearCounts["2026"] ?? 0) - 1);
    expect(withHidden.styleCounts[2]).toBe((withoutHidden.styleCounts[2] ?? 0) - 1);
    expect(withHidden.yearCounts["2013"]).toBe(withoutHidden.yearCounts["2013"]);
    expect(withHidden.styleCounts[1]).toBe(withoutHidden.styleCounts[1]);
  });
});

describe("computeLectureCategories", () => {
  it("returns one card per category, most popular first", () => {
    const categories = computeLectureCategories(ROWS);
    expect(categories.map((c) => c.key)).toEqual(["demo_debates", "critique___critical_theory"]);
    expect(categories[0]).toMatchObject({ label: "Demo Debates", count: 1, newCount: 0, maxViews: 900 });
  });

  it("leaves out rounds and the hidden Awards category", () => {
    const labels = computeLectureCategories(ROWS).map((c) => c.label);
    expect(labels).not.toContain("Awards");
    expect(labels).toHaveLength(2);
  });

  it("counts videos published in the last two weeks as newCount", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    const recent = row({
      id: "demo-new",
      date: "2026-12-05",
      category: "Demo Debates",
      views: 50,
      title: "Fresh demo",
    });
    // 22 days ago — outside the two-week window.
    const midMonth = row({
      id: "demo-mid",
      date: "2026-11-20",
      category: "Demo Debates",
      views: 60,
      title: "Mid-month demo",
    });
    const older = row({
      id: "demo-old",
      date: "2026-11-01",
      category: "Demo Debates",
      views: 80,
      title: "Older demo",
    });
    const cards = computeLectureCategories([...ROWS, recent, midMonth, older], now);
    const demos = cards.find((c) => c.key === "demo_debates");
    expect(demos).toMatchObject({ count: 4, newCount: 1 });
  });

  it("drops watched videos from newCount while keeping the total", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    const recent = row({
      id: "demo-new",
      date: "2026-12-05",
      category: "Demo Debates",
      views: 50,
      title: "Fresh demo",
    });
    const alsoRecent = row({
      id: "demo-new-2",
      date: "2026-12-01",
      category: "Demo Debates",
      views: 40,
      title: "Also fresh",
    });
    const cards = computeLectureCategories([...ROWS, recent, alsoRecent], now, {
      excludeVideoIds: new Set(["demo-new"]),
    });
    const demos = cards.find((c) => c.key === "demo_debates");
    expect(demos).toMatchObject({ count: 3, newCount: 1 });
  });
});

describe("applyWatchedClearsToNewBadgeCounts", () => {
  it("reduces newTopPicks and category newCount for watched recent videos", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    const freshTop = row({
      id: "goat-new",
      date: "2026-12-01",
      style: 1,
      topPick: true,
      views: 100,
      title: "Fresh GOAT",
      source: "round",
    });
    const freshDemo = row({
      id: "demo-new",
      date: "2026-12-05",
      category: "Demo Debates",
      views: 50,
      title: "Fresh demo",
    });
    const pool = [...ROWS, freshTop, freshDemo];
    const baseCategories = computeLectureCategories(pool, now);
    const baseNew = countNewVideoBadgeFields(pool, now);
    expect(baseNew.newTopPicks).toBeGreaterThanOrEqual(1);
    expect(baseCategories.find((c) => c.key === "demo_debates")?.newCount).toBeGreaterThanOrEqual(1);

    const cleared = applyWatchedClearsToNewBadgeCounts(
      {
        total: pool.length,
        rounds: 0,
        lectures: 0,
        lecturesOnly: 0,
        topPicks: 1,
        byStyle: {},
        newTopPicks: baseNew.newTopPicks,
        newByStyle: baseNew.newByStyle,
      },
      baseCategories,
      pool,
      new Set(["goat-new", "demo-new"]),
      now,
    );

    expect(cleared.counts.newTopPicks).toBe(baseNew.newTopPicks - 1);
    expect(cleared.lectureCategories.find((c) => c.key === "demo_debates")?.newCount).toBe(
      (baseCategories.find((c) => c.key === "demo_debates")?.newCount ?? 0) - 1,
    );
    expect(cleared.lectureCategories.find((c) => c.key === "demo_debates")?.count).toBe(
      baseCategories.find((c) => c.key === "demo_debates")?.count,
    );
  });

  it("leaves counts alone when the library rows are unavailable", () => {
    const counts = {
      total: 10,
      rounds: 5,
      lectures: 5,
      lecturesOnly: 1,
      topPicks: 2,
      byStyle: { 1: 3 },
      newTopPicks: 2,
      newByStyle: { 1: 1 },
    };
    const categories = [{ key: "demo_debates", label: "Demo Debates", count: 3, newCount: 2, maxViews: 1 }];
    expect(applyWatchedClearsToNewBadgeCounts(counts, categories, null, new Set(["x"]))).toEqual({
      counts,
      lectureCategories: categories,
    });
  });

  it("zeros new counts without rows when Clear all stamped a near-now watermark", () => {
    const now = Date.parse("2026-12-13T12:00:00Z");
    const counts = {
      total: 10,
      rounds: 5,
      lectures: 5,
      lecturesOnly: 1,
      topPicks: 2,
      byStyle: { 1: 3 },
      newTopPicks: 4,
      newByStyle: { 1: 2 },
    };
    const categories = [{ key: "demo_debates", label: "Demo Debates", count: 3, newCount: 2, maxViews: 1 }];
    const cleared = applyWatchedClearsToNewBadgeCounts(
      counts,
      categories,
      null,
      new Set(),
      now,
      now,
    );
    expect(cleared.counts.newTopPicks).toBe(0);
    expect(cleared.counts.newByStyle).toEqual({});
    expect(cleared.lectureCategories[0]?.newCount).toBe(0);
    expect(cleared.lectureCategories[0]?.count).toBe(3);
  });

  it("drops recent rows at or before the Clear-all watermark from newCount", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    const freshDemo = row({
      id: "demo-new",
      date: "2026-12-05",
      category: "Demo Debates",
      views: 50,
      title: "Fresh demo",
    });
    const pool = [...ROWS, freshDemo];
    const baseCategories = computeLectureCategories(pool, now);
    const baseNew = countNewVideoBadgeFields(pool, now);
    expect(baseCategories.find((c) => c.key === "demo_debates")?.newCount).toBeGreaterThanOrEqual(1);

    const cleared = applyWatchedClearsToNewBadgeCounts(
      {
        total: pool.length,
        rounds: 0,
        lectures: 0,
        lecturesOnly: 0,
        topPicks: 0,
        byStyle: {},
        newTopPicks: baseNew.newTopPicks,
        newByStyle: baseNew.newByStyle,
      },
      baseCategories,
      pool,
      new Set(),
      now,
      now,
    );
    expect(cleared.counts.newTopPicks).toBe(0);
    expect(cleared.lectureCategories.find((c) => c.key === "demo_debates")?.newCount).toBe(0);
  });
});

describe("Miscellaneous (unsorted lectures)", () => {
  const unsorted = row({ id: "no-category", date: "2025-02-02", source: "lecture", views: 40, title: "Untagged talk" });
  const unknown = row({ id: "odd-category", date: "2025-02-03", source: "lecture", views: 60, title: "Odd talk" });
  unknown.category = "Brand New";
  unknown.categoryKey = "brand_new";
  const filed = row({ id: "filed", date: "2025-02-04", category: "Demo Debates", views: 10, title: "Filed demo" });
  const explicit = row({ id: "explicit", date: "2025-02-05", category: "Miscellaneous", views: 5, title: "Explicit misc" });
  const legacy = row({ id: "legacy-cat", date: "2025-02-06", category: "Critical Theory", views: 8, title: "Old label" });
  const pool = [...ROWS, unsorted, unknown, filed, explicit, legacy];

  it("lists lectures with no or an unknown category under /lectures/miscellaneous", () => {
    expect(unsorted.category).toBeNull();
    const ids = filterVideoRows(pool, { categoryKey: "miscellaneous" }).map((r) => r.videoId);
    expect(ids.sort()).toEqual(["explicit", "no-category", "odd-category"]);
  });

  it("does not take rounds, known shelves or legacy labels", () => {
    const ids = filterVideoRows(pool, { categoryKey: "miscellaneous" }).map((r) => r.videoId);
    for (const id of ["policy-new", "lecture-round", "lecture-k", "filed", "legacy-cat", "lecture-award"]) {
      expect(ids).not.toContain(id);
    }
  });

  it("counts them in one Miscellaneous card", () => {
    const misc = computeLectureCategories(pool).find((c) => c.key === "miscellaneous");
    expect(misc).toMatchObject({ label: "Miscellaneous", count: 3, newCount: 0, maxViews: 60 });
    expect(computeLectureCategories(pool).map((c) => c.label)).not.toContain("Brand New");
  });
});

/** Builds a round row carrying a tournament name and a searchable title. */
function tournamentRow(id: string, tournament: string | null, title = id): VideoRow {
  return tupleToVideoRow(
    [id, title, "2025-01-01", "Channel", 0, "", 1, tournament, null, null, null, null, null, null, null, false],
    "round",
  )!;
}

describe("normalizeTournamentName", () => {
  it("folds every edition of a tournament onto one name", () => {
    expect(normalizeTournamentName("NDT 2018")).toBe("NDT");
    expect(normalizeTournamentName("2019 NDT")).toBe("NDT");
    expect(normalizeTournamentName("NDT 24")).toBe("NDT");
    expect(normalizeTournamentName("Dartmouth RR")).toBe("Dartmouth RR");
  });

  it("drops empty, too-short and placeholder values", () => {
    expect(normalizeTournamentName(null)).toBeNull();
    expect(normalizeTournamentName("2019")).toBeNull();
    expect(normalizeTournamentName("N/A")).toBeNull();
  });
});

describe("rankTournamentSuggestions", () => {
  it("sums the editions of a tournament and orders by size", () => {
    const ranked = rankTournamentSuggestions([
      { tournament: "NDT 2018", count: 3 },
      { tournament: "NDT", count: 4 },
      { tournament: "Shirley 2019", count: 5 },
      { tournament: null, count: 99 },
    ]);
    expect(ranked).toEqual([
      { label: "NDT", count: 7, kind: "tournament" },
      { label: "Shirley", count: 5, kind: "tournament" },
    ]);
  });

  it("keeps at most the requested number of chips", () => {
    const entries = ["Texas", "Harvard", "Emory"].map((t) => ({ tournament: t, count: 1 }));
    expect(rankTournamentSuggestions(entries, 2)).toHaveLength(2);
  });
});

describe("rankKeywordSuggestions", () => {
  it("drops keywords the library has no videos for, keeping the curated order", () => {
    const ranked = rankKeywordSuggestions({ Final: 4, Critique: 9, Novice: 0 });
    expect(ranked).toEqual([
      { label: "Final", count: 4, kind: "keyword" },
      { label: "Critique", count: 9, kind: "keyword" },
    ]);
  });

  it("keeps at most the requested number of chips", () => {
    expect(rankKeywordSuggestions({ Final: 1, Critique: 1, Topicality: 1 }, 2)).toHaveLength(2);
  });
});

describe("computeVideoSuggestions", () => {
  const SUGGESTION_ROWS: VideoRow[] = [
    tournamentRow("a", "2019 NDT", "NDT Finals — Critique on the flow"),
    tournamentRow("b", "NDT 2020", "NDT Semis"),
    tournamentRow("c", "TOC", "TOC Finals"),
    tournamentRow("d", null, "Lecture on flowing"),
  ];

  it("suggests only keywords that match, counted like the search box", () => {
    const { keywords } = computeVideoSuggestions(SUGGESTION_ROWS);
    const byLabel = Object.fromEntries(keywords.map((k) => [k.label, k.count]));
    expect(byLabel.Final).toBe(2);
    expect(byLabel.Critique).toBe(1);
    expect(byLabel.Semis).toBe(1);
    expect(keywords.every((k) => k.count > 0)).toBe(true);
    expect(byLabel.Topicality).toBeUndefined();
  });

  it("suggests the tournaments in the library, biggest first", () => {
    const { tournaments } = computeVideoSuggestions(SUGGESTION_ROWS);
    expect(tournaments).toEqual([
      { label: "NDT", count: 2, kind: "tournament" },
      { label: "TOC", count: 1, kind: "tournament" },
    ]);
  });
});

describe("Extemp rounds and Extemp lectures separation", () => {
  const EXTEMP_ROWS: VideoRow[] = [
    row({
      id: "extemp-round-1",
      title: "Tournament of Champions Extemporaneous Speaking Final Round - 2025",
      date: "2025-07-15",
      style: 11,
      source: "round",
      tournament: "TOC 2025",
    }),
    row({
      id: "extemp-round-2",
      title: "USX Semi 1 - Room 7001",
      date: "2021-06-18",
      style: 11,
      source: "round",
      tournament: "NSDA Nationals 2021",
    }),
    row({
      id: "extemp-lec-1",
      title: "Nationals Final Round International Extemp Speech Analysis w/ Anthony Babu",
      date: "2024-10-27",
      category: "Extemporaneous",
      source: "lecture",
    }),
    row({
      id: "extemp-lec-2",
      title: "Developing an Extemp Outline",
      date: "2020-03-29",
      category: "Extemporaneous",
      source: "lecture",
    }),
  ];

  it("places style-11 Extemp rounds in Watch (source=round) and /videos/extemp (style=11), excluding lectures", () => {
    const watchRounds = filterVideoRows(EXTEMP_ROWS, { source: "round" });
    expect(watchRounds.map((r) => r.videoId)).toEqual(["extemp-round-1", "extemp-round-2"]);

    const extempRounds = filterVideoRows(EXTEMP_ROWS, { style: 11 });
    expect(extempRounds.map((r) => r.videoId)).toEqual(["extemp-round-1", "extemp-round-2"]);
  });

  it("places Extemp lectures on /lectures/extemporaneous and lecturesOnly feeds, excluding rounds", () => {
    const extempLectures = filterVideoRows(EXTEMP_ROWS, {
      categoryKey: "extemporaneous",
      lecturesOnly: true,
    });
    expect(extempLectures.map((r) => r.videoId)).toEqual(["extemp-lec-1", "extemp-lec-2"]);

    const allLectures = filterVideoRows(EXTEMP_ROWS, { lecturesOnly: true });
    expect(allLectures.map((r) => r.videoId)).toEqual(["extemp-lec-1", "extemp-lec-2"]);

    const facets = computeLectureCategories(EXTEMP_ROWS);
    expect(facets.find((f) => f.key === "extemporaneous")?.count).toBe(2);
  });
});
