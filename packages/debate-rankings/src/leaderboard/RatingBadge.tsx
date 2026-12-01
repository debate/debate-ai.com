/**
 * @fileoverview The rating badge, the one component every place that shows a
 * team's rating uses (rankings tables, team profile, hover cards). Which tier a
 * rating earns comes from `ratingBadgeTier` in `rating-tier.ts`: a silver "Elite"
 * badge for 7.5 through 8.9, a gold "Legend" badge for 9.0 through 9.9 and a
 * diamond "Perfect 10" badge for 10.0. A "Master" mark for 6.0 through 7.4 is
 * plain text (no fill, border or icon) in a smaller font. The three badges pair
 * a dark text color with a light solid background (about 9:1 contrast or better), so they read the same
 * in light and dark mode; the diamond uses an icy cyan-to-violet gradient and a
 * gem icon so it stands apart from the metals.
 * @module leaderboard/RatingBadge
 */

import { Crown, Gem, Medal } from "lucide-react"
import { RATING_BADGE_LABEL, displayedRating, ratingBadgeTier, type RatingBadgeTier } from "../rating-tier"
import { formatSiteRating } from "../rating-offset"

/** Classes per tier: solid background, dark text, a darker border of the same hue (Master: text color only). */
export const RATING_BADGE_CLASS: Record<RatingBadgeTier, string> = {
  bronze: "text-slate-700 dark:text-slate-300",
  silver: "border-slate-500 bg-slate-300 text-slate-900 dark:border-slate-200 dark:bg-slate-300 dark:text-slate-900",
  gold: "border-amber-600 bg-amber-400 text-amber-950 dark:border-amber-300 dark:bg-amber-400 dark:text-amber-950",
  diamond:
    "border-cyan-600 bg-gradient-to-r from-cyan-200 via-sky-200 to-violet-300 text-slate-950 shadow-[0_0_6px_rgb(34_211_238/0.6)] dark:border-cyan-200 dark:from-cyan-200 dark:via-sky-200 dark:to-violet-300 dark:text-slate-950 dark:shadow-[0_0_8px_rgb(103_232_249/0.7)]",
}

const BADGE_BOX =
  "inline-flex items-center gap-0.5 whitespace-nowrap rounded-sm border px-1 py-px align-middle text-[9px] font-bold uppercase leading-tight tracking-wide"

const RATING_BADGE_ICON = { silver: Medal, gold: Crown, diamond: Gem } as const

/** Badge box and font per tier; Master is bare text, a step smaller than the 9px badges. */
const RATING_BADGE_BASE: Record<RatingBadgeTier, string> = {
  bronze: "inline-flex items-center whitespace-nowrap align-middle text-[8px] font-semibold uppercase leading-tight tracking-wide",
  silver: BADGE_BOX,
  gold: BADGE_BOX,
  diamond: BADGE_BOX,
}

/** Spoken and hover label for a tier at a site-scale rating, e.g. "Perfect 10 (diamond), rating 10.0". */
export function ratingBadgeTitle(tier: RatingBadgeTier, rating: number): string {
  return `${RATING_BADGE_LABEL[tier]} (${tier}), rating ${formatSiteRating(rating)}`
}

/**
 * The badge for a site-scale (0–100) rating, or nothing when the rating earns no
 * tier. Pass the same rating the digits next to it show.
 */
export function RatingBadge({ rating, className = "" }: { rating: number | null | undefined; className?: string }) {
  const tier = ratingBadgeTier(rating)
  if (tier === null || typeof rating !== "number") return null
  const Icon = tier === "bronze" ? null : RATING_BADGE_ICON[tier]
  return (
    <span
      data-rating-tier={tier}
      data-rating={displayedRating(rating)}
      title={ratingBadgeTitle(tier, rating)}
      aria-label={ratingBadgeTitle(tier, rating)}
      className={`${RATING_BADGE_BASE[tier]} ${RATING_BADGE_CLASS[tier]} ${className}`.trim()}
    >
      {Icon && <Icon className="h-2.5 w-2.5" aria-hidden />}
      {RATING_BADGE_LABEL[tier]}
    </span>
  )
}
