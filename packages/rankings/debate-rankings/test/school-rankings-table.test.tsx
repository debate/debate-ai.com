/**
 * @fileoverview Pins the Schools table: one row per school with its best
 * rating, top entry and events, under matching headers.
 */

import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { SchoolRankingsTable } from "../src/leaderboard/SchoolRankingsTable";
import type { SchoolRanking } from "../src/leaderboard/leaderboardTypes";

const rows: SchoolRanking[] = [
  {
    rank: 1,
    school: "Strake Jesuit",
    bestRating: 83.1,
    bestEntry: "Doe & Roe",
    bestEvent: "PF",
    avgRating: 71.2,
    balancedScore: 77.6,
    teams: 4,
    events: ["PF", "LD"],
  },
];

describe("SchoolRankingsTable", () => {
  const html = renderToStaticMarkup(
    createElement(SchoolRankingsTable, { rows, legendary: 0, sort: { key: "rank", dir: "asc" }, onToggleSort: () => {} }),
  );

  it("renders one header per cell", () => {
    expect(html.match(/<th[\s>]/g)).toHaveLength(7);
    expect(html.match(/<td[\s>]/g)).toHaveLength(7);
    for (const label of ["School", "Best Rating", "Top Entry", "Balanced", "Teams", "Events"]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain("Avg Rating");
  });

  it("shows the school's ratings, top entry and events", () => {
    expect(html).toContain('href="/@strake-jesuit-college-preparatory-tx"');
    expect(html).toContain('aria-label="8.3"');
    expect(html).toContain('aria-label="7.8"');
    expect(html).not.toContain('aria-label="7.1"');
    expect(html).toContain("Doe &amp; Roe");
    expect(html).toContain("PF, LD");
    expect(html).toContain('aria-sort="ascending"');
  });
});
