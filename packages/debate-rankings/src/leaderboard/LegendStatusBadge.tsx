/**
 * @fileoverview The LEGEND STATUS badge, the one component every place that shows a
 * team's rating uses (rankings tables, team profile, hover cards). Which tier a
 * rating earns comes from `legendTier` in `rating-tier.ts`; the wording is the
 * same on both, and the tiers differ only by styling: a solid gold background
 * for a 10.0, a solid silver one for 8.0 through 9.9. Both pair a dark text color
 * with a light solid background (about 9:1 and 11:1 contrast), so they read the
 * same in light and dark mode.
 * @module leaderboard/LegendStatusBadge
 */

import { Crown, Medal } from "lucide-react"
import { LEGEND_STATUS_LABEL, displayedRating, legendTier, type LegendTier } from "../rating-tier"
import { formatSiteRating } from "../rating-offset"

/** Classes per tier: solid background, dark text, a darker border of the same hue. */
export const LEGEND_STATUS_CLASS: Record<LegendTier, string> = {
  gold: "border-amber-600 bg-amber-400 text-amber-950 dark:border-amber-300 dark:bg-amber-400 dark:text-amber-950",
  silver: "border-slate-500 bg-slate-300 text-slate-900 dark:border-slate-200 dark:bg-slate-300 dark:text-slate-900",
}

/** Spoken and hover label for a tier at a site-scale rating, e.g. "Legend status (gold), rating 10.0". */
export function legendStatusTitle(tier: LegendTier, rating: number): string {
  return `Legend status (${tier}), rating ${formatSiteRating(rating)}`
}

/**
 * The badge for a site-scale (0–100) rating, or nothing when the rating earns no
 * tier. Pass the same rating the digits next to it show.
 */
export function LegendStatusBadge({ rating, className = "" }: { rating: number | null | undefined; className?: string }) {
  const tier = legendTier(rating)
  if (tier === null || typeof rating !== "number") return null
  const Icon = tier === "gold" ? Crown : Medal
  return (
    <span
      data-legend-status={tier}
      data-rating={displayedRating(rating)}
      title={legendStatusTitle(tier, rating)}
      aria-label={legendStatusTitle(tier, rating)}
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-sm border px-1 py-px align-middle text-[9px] font-bold uppercase leading-tight tracking-wide ${LEGEND_STATUS_CLASS[tier]} ${className}`.trim()}
    >
      <Icon className="h-2.5 w-2.5" aria-hidden />
      {LEGEND_STATUS_LABEL}
    </span>
  )
}
