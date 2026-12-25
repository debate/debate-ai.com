/**
 * @fileoverview The links to the all-time (GOAT) rankings of each of the four
 * event tabs: College Policy, HS Policy, Forum and Individual. They sit inside
 * the All Time Greatest Legends banner on each of those rankings All time
 * pages, two on each side of the trophy (College Policy and HS Policy on the
 * left, Forum and Individual on the right), and stack under the trophy on
 * narrow screens. Each goes to the rankings page's "All time" season
 * (`/rank/<format>?season=all-time`) and is labelled as that page's event tab
 * is. Each side is its own `<nav>` with an accessible name listing its two
 * events; the links have touch-sized targets.
 *
 * @module components/category-gallery/GoatRankingsLinks
 */

import React from "react";
import Link from "next/link";
import { ALL_TIME_SEASON } from "@debate-ai/rankings/src/leaderboard/AllTimeRankingsView";
import { LEADERBOARD_TABS } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils";
import { rankingsHref } from "@debate-ai/rankings/src/leaderboard/rankingsUrl";

/** The all-time rankings address for one rankings format (`VCX`, `NDT` → `college-policy`, …). */
export function goatRankingsHref(format: string): string {
  return rankingsHref(format, new URLSearchParams({ season: ALL_TIME_SEASON }));
}

export type GoatRankingsSide = "left" | "right";

/** The event tabs shown on one side of the trophy: the first two, then the rest. */
export function goatRankingsTabsForSide(side: GoatRankingsSide) {
  const half = Math.ceil(LEADERBOARD_TABS.length / 2);
  return side === "left" ? LEADERBOARD_TABS.slice(0, half) : LEADERBOARD_TABS.slice(half);
}

export function GoatRankingsLinks({
  side,
  className = "",
}: {
  side: GoatRankingsSide;
  className?: string;
}) {
  const tabs = goatRankingsTabsForSide(side);
  return (
    <nav
      aria-label={`Greatest of all time rankings: ${tabs.map((tab) => tab.label).join(" and ")}`}
      className={`flex flex-wrap items-center justify-center gap-2 text-sm ${
        side === "left" ? "sm:justify-end" : "sm:justify-start"
      } ${className}`.trim()}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.value}
          href={goatRankingsHref(tab.value)}
          className="inline-flex min-h-9 items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-white transition-colors hover:border-amber-500/60 hover:bg-amber-500/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
