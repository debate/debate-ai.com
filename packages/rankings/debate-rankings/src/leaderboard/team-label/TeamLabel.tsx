/**
 * @fileoverview How the site names a team: a bordered pill holding the
 * school (its logo from `debate-icons` when there is one, else its name)
 * followed by the debaters (their last names when known, else the initials
 * of the team's code). With a logo, the debaters sit on a second row under
 * it; without one, the school name and debaters share one line. The border
 * is blue for the aff and red for the neg;
 * a team with no side in view (rankings, profiles) uses the aff blue.
 *
 * Last names wrap rather than truncate, so they always show in full. A
 * ranked team can carry its rank inside the pill as a small badge
 * ({@link TeamRankBadge}) whose hover tooltip lists the team's stats. The
 * badge scales with the rank ({@link rankBadgeScale}): #1 is the largest, in
 * the side's full color with a crown; lower ranks shrink and fade toward gray. A row
 * from a past college season's table carries its `season`, and its tooltip
 * names that season and its debatedata rating.
 *
 * Hovering or focusing a label with `stats` (every {@link TeamCodeLabel}
 * unless `hoverCard={false}`) opens the team's stats card
 * ({@link TeamHoverCard}): badges, this season's rank and win rates, and its
 * all-time NDT and high school records, loaded on first open.
 *
 * `teamDisplayParts` in `@debate-ai/rankings` decides the two parts;
 * this file only draws them.
 * @module leaderboard/team-label/TeamLabel
 */

import { lazy, Suspense, useContext, useState, type CSSProperties, type ReactNode } from "react"
import Link from "next/link"
import { Crown } from "lucide-react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import { formatSiteRating, ratingBadgeTier, teamDisplayParts, type RankingEntry } from "../../index"
import { useSchoolLogo } from "../lib/school-art-settings"
import { RatingBadge } from "../RatingBadge"
import { SchoolTypeMark } from "../SchoolTypeMark"
import { cn } from "../ui/lib/utils"
import { Tooltip, TooltipContent, TooltipProvider, TooltipScopeContext, TooltipTrigger } from "../ui/primitives/tooltip"
import type { TeamHoverQuery } from "./teamHoverStats"

/** The card's contents and the all-time tables they read, fetched on first hover. */
const TeamStatsCardBody = lazy(() => import("./TeamStatsCardBody"))

/** The side a team debated, which colors its border. */
export type TeamSide = "aff" | "neg"

/** Border and text classes for each side; no side uses the aff colors. */
export const TEAM_SIDE_CLASS: Record<TeamSide, string> = {
  aff: "border-blue-500/80 dark:border-blue-400/80",
  neg: "border-red-500/80 dark:border-red-400/80",
}

/**
 * Background and text for a team on a known side: mostly white with a faint
 * blue (aff) or red (neg) tint, so school logos read cleanly. Dark mode keeps
 * a softened white rather than a glaring one. Used by the label pill itself
 * and by the card and watch-page aff/neg badges that hold a bare label.
 */
export const TEAM_SIDE_SURFACE_CLASS: Record<TeamSide, string> = {
  aff: "bg-blue-50/95 text-blue-950 dark:bg-blue-50/85 dark:text-blue-950",
  neg: "bg-red-50/95 text-red-950 dark:bg-red-50/85 dark:text-red-950",
}

/**
 * The school part: its logo when `debate-icons` has one and the "Show school
 * logos" setting is on, else its name.
 */
function SchoolMark({ school, schoolType = false }: { school: string; schoolType?: boolean }) {
  const logo = useSchoolLogo(school)
  if (!logo) return <span className="truncate">{school}</span>
  // The logo is decorative; the name stays in the text (visually hidden) so
  // screen readers, find-in-page and text search still see the school.
  const name = <span className="sr-only">{school}</span>
  const type = schoolType ? <SchoolTypeMark school={school} onLight /> : null
  if (typeof logo === "function") {
    const Logo = logo
    return (
      <>
        <Logo aria-hidden className="h-4 w-auto shrink-0" />
        {type}
        {name}
      </>
    )
  }
  const src = typeof logo === "string" ? logo : logo.src
  return (
    <>
      <img src={src} alt="" aria-hidden title={school} className="h-4 w-auto shrink-0 object-contain" />
      {type}
      {name}
    </>
  )
}

export interface TeamLabelProps {
  /** The school, shown as its logo when there is one. */
  school?: string | null
  /** Last names (`"Le & Luo"`) or initials (`"LL"`). */
  debaters?: string | null
  /** Colors the border: blue aff, red neg. Defaults to the aff blue. */
  side?: TeamSide | null
  /** Makes the debaters a link, usually to the team's profile. */
  href?: string
  /** Makes the school a link, usually to the school's profile. */
  schoolHref?: string
  /** Hover text for the whole pill. */
  title?: string
  /**
   * Leaves out the pill's own border and padding, for a badge that already
   * draws the side's border (the card and watch-page aff/neg badges).
   */
  bare?: boolean
  /**
   * Whether a known school's public/private mark shows beside its logo. Off by
   * default: the mark belongs on the school's profile header, not on cards.
   */
  schoolType?: boolean
  /** Drawn inside the pill after the debaters, e.g. a {@link TeamRankBadge}. */
  badge?: ReactNode
  /**
   * The team's current site-scale (0-100) rating. A rating that earns a tier
   * ({@link ratingBadgeTier}) draws its {@link RatingBadge} at the bottom of the
   * pill, below the last names; no rating or no tier draws nothing.
   */
  rating?: number | null
  /**
   * What the hover card knows about the team; given, hovering the pill opens
   * its {@link TeamHoverCard}. The label's own school and debaters fill in
   * what it leaves out.
   */
  stats?: TeamHoverQuery
  className?: string
}

/**
 * A team as a bordered pill: school logo or name, then debaters. Renders
 * nothing when neither part is known.
 */
export function TeamLabel({
  school,
  debaters,
  side,
  href,
  schoolHref,
  title,
  bare,
  badge,
  rating,
  schoolType,
  stats,
  className,
}: TeamLabelProps) {
  if (!school && !debaters) return null
  const schoolPart = school ? <SchoolMark school={school} schoolType={schoolType} /> : null
  const schoolNode =
    schoolPart &&
    (schoolHref ? (
      <Link href={schoolHref} className="inline-flex min-w-0 items-center hover:underline underline-offset-4">
        {schoolPart}
      </Link>
    ) : (
      schoolPart
    ))
  // School name on the first row, debaters on the second row.
  const stacked = Boolean(debaters && school)
  const ratingBadge = ratingBadgeTier(rating) !== null
  const rows = ratingBadge || stacked
  const names = (
    <>
      {schoolNode}
      {schoolPart && debaters ? " " : null}
      {(debaters || badge) && (
        <span className={cn("inline-flex min-w-0 items-center gap-1", stacked && "justify-center")}>
          {debaters &&
            (href ? (
              <Link href={href} className="min-w-0 whitespace-normal break-words font-medium hover:underline underline-offset-4">
                {debaters}
              </Link>
            ) : (
              <span className="min-w-0 whitespace-normal break-words font-medium">{debaters}</span>
            ))}
          {badge}
        </span>
      )}
    </>
  )
  const pill = (
    <span
      data-team-label=""
      data-side={side ?? undefined}
      data-stacked={stacked ? "" : undefined}
      title={title ?? [school, debaters].filter(Boolean).join(" ")}
      className={cn(
        "inline-flex max-w-full min-w-0 align-middle leading-tight",
        rows ? "flex-col items-center gap-0.5 text-center" : "items-center gap-1.5",
        !bare && "rounded-md border px-1.5 py-0.5",
        !bare && TEAM_SIDE_CLASS[side ?? "aff"],
        !bare && side && TEAM_SIDE_SURFACE_CLASS[side],
        className,
      )}
    >
      {ratingBadge && !stacked ? <span className="inline-flex min-w-0 items-center gap-1.5">{names}</span> : names}
      {ratingBadge && <RatingBadge rating={rating} />}
    </span>
  )
  if (!stats) return pill
  return (
    <TeamHoverCard query={{ school, debaters, ...stats }} side={side} href={href}>
      {pill}
    </TeamHoverCard>
  )
}

/** How long the pointer rests on a label before its card opens, so sweeping a list doesn't flash cards. */
const HOVER_CARD_DELAY_MS = 350

/**
 * One shared tooltip provider for every {@link TeamHoverCard} in a list.
 * Mount once around a rankings table — a provider per row freezes `/rank`
 * when thousands of teams paint. Uses the shared {@link TooltipProvider} so
 * nested bid/info tooltips do not each spawn another provider.
 */
export function TeamHoverProvider({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={HOVER_CARD_DELAY_MS} skipDelayDuration={150}>
      {children}
    </TooltipProvider>
  )
}

/**
 * Wraps a team label so hovering, focusing, or clicking it opens a card with
 * the team's key stats ({@link TeamStatsCardBody}). Clicking the card opens
 * the team page. Nothing is loaded until the card first opens; the card's
 * code and the all-time tables arrive then.
 *
 * Prefer a parent {@link TeamHoverProvider} (or any Radix tooltip provider)
 * so lists do not create one provider per row.
 */
export function TeamHoverCard({
  query,
  side,
  href,
  children,
}: {
  query: TeamHoverQuery
  side?: TeamSide | null
  href?: string
  children: ReactNode
}) {
  const inScope = useContext(TooltipScopeContext)
  const [open, setOpen] = useState(false)
  // Stays mounted after the first open so reopening is instant.
  const [opened, setOpened] = useState(false)
  const card = (
    <TooltipPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setOpened(true)
      }}
    >
      <TooltipPrimitive.Trigger
        asChild
        onClick={(event) => {
          // A click on the name shows the card. It must not also activate a
          // parent control, such as a bracket matchup that opens on click.
          event.stopPropagation()
          setOpen(true)
          setOpened(true)
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          event.stopPropagation()
          setOpen(true)
          setOpened(true)
        }}
      >
        {children}
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side="top"
          sideOffset={6}
          collisionPadding={8}
          data-team-hover-card=""
          className={cn(
            "z-50 w-72 max-w-[calc(100vw-16px)] rounded-lg border bg-popover p-3 text-left text-xs text-popover-foreground shadow-lg",
            "animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
            side === "neg" ? "border-t-2 border-t-red-500/80" : "border-t-2 border-t-blue-500/80",
          )}
          // Clicks inside the card (its links) must not reach a row or card behind the label.
          onClick={(e) => e.stopPropagation()}
        >
          {opened && (
            <Suspense fallback={<p className="animate-pulse text-[11px] text-muted-foreground">Loading stats…</p>}>
              <TeamStatsCardBody query={query} side={side} href={href} />
            </Suspense>
          )}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  )
  // Standalone labels get their own provider; list rows inherit {@link TeamHoverProvider}.
  return inScope ? card : <TeamHoverProvider>{card}</TeamHoverProvider>
}

/**
 * A team's rankings row as the label reads it: the current season's
 * `RankingEntry`, or a past college season's row, which has a `season` and
 * a rating on debatedata's own scale.
 */
export type TeamRankingRow = Pick<RankingEntry, "school" | "name"> & Partial<RankingEntry> & { season?: number }

export interface TeamCodeLabelProps extends Omit<TeamLabelProps, "school" | "debaters"> {
  /** The team as a video or tournament names it, e.g. `"Harker LL"`. */
  label?: string | null
  /** The team's rankings row, when found: supplies the school and last names. */
  ranking?: TeamRankingRow | null
  /** Shows the ranking's rank inside the pill as a {@link TeamRankBadge}. */
  showRank?: boolean
  /**
   * Hovering opens the team's stats card ({@link TeamHoverCard}). On by
   * default; turn it off where the label already sits inside a tooltip.
   */
  hoverCard?: boolean
  /** Year of the round the team is shown for, so the card's all-time records find the right pair. */
  year?: number | null
  /**
   * Whether the ranking's current rating earns a {@link RatingBadge} at the
   * bottom of the pill. On by default. A past college season's row has only
   * debatedata's own rating, which carries no tier, so it never shows one.
   */
  ratingBadge?: boolean
}

/**
 * {@link TeamLabel} for a team code such as a video's aff or neg team: the
 * rankings row's school and last names when there is one, else the code's
 * school and initials.
 */
export function TeamCodeLabel({ label, ranking, showRank, hoverCard = true, year, ratingBadge = true, rating, ...rest }: TeamCodeLabelProps) {
  const parts = teamDisplayParts({ label, school: ranking?.school, name: ranking?.name })
  const badge =
    showRank && ranking && typeof ranking.rank === "number" ? (
      // The hover card already lists the badge's stats, so the badge drops its own tooltip.
      <TeamRankBadge ranking={ranking} side={rest.side} tooltip={!hoverCard} />
    ) : undefined
  const stats = hoverCard ? { label, ranking, year } : undefined
  const currentRating = rating ?? (ratingBadge && ranking && typeof ranking.season !== "number" ? ranking.adjustedRating : null)
  return <TeamLabel {...parts} badge={badge} rating={currentRating} stats={stats} {...rest} />
}

/** Full-strength fill for the rank badge, matching the pill's border color. */
const RANK_BADGE_COLOR: Record<TeamSide, string> = {
  aff: "#2563eb", // blue-600
  neg: "#dc2626", // red-600
}

/** The gray a low rank's badge fades toward (gray-500, still legible under white text). */
const RANK_BADGE_GRAY = "#6b7280"

/** Ranks at or below this are drawn at the smallest, grayest step. */
const RANK_BADGE_FLOOR = 50

/**
 * How a rank's badge is drawn: `t` runs from 0 at #1 to 1 at
 * {@link RANK_BADGE_FLOOR} and beyond on a log scale, so the top ten spread
 * out and the long tail settles. `colorPercent` is how much of the side's
 * color is mixed into the gray (100 at #1, 30 at the floor), `fontSize` the
 * badge's text size in px (12 at #1, 11 at #2 down to 9), and `crown` marks #1.
 */
export function rankBadgeScale(rank: number) {
  const r = Math.max(1, Math.floor(rank))
  const t = r <= 1 ? 0 : Math.min(1, Math.log(r) / Math.log(RANK_BADGE_FLOOR))
  return {
    t,
    colorPercent: Math.round(100 - 70 * t),
    fontSize: r === 1 ? 12 : Math.round((11 - 2 * t) * 2) / 2,
    crown: r === 1,
  }
}

/** Inline fill and size for a rank's badge on a side (see {@link rankBadgeScale}). */
export function rankBadgeStyle(rank: number, side?: TeamSide | null): CSSProperties {
  const { colorPercent, fontSize } = rankBadgeScale(rank)
  const color = RANK_BADGE_COLOR[side ?? "aff"]
  return {
    backgroundColor:
      colorPercent >= 100 ? color : `color-mix(in oklab, ${color} ${colorPercent}%, ${RANK_BADGE_GRAY})`,
    fontSize: `${fontSize}px`,
    lineHeight: `${Math.round(fontSize * 1.4)}px`,
  }
}

/** Win rates arrive as percentages (`54.5`), as on the team profile. */
const percent = (rate?: number | null) =>
  typeof rate === "number" ? `${Math.round(rate)}%` : "—"

/** The tooltip's stat lines for a ranked team, also used as its spoken label. */
export function teamRankStats(ranking: TeamRankingRow) {
  if (typeof ranking.season === "number") {
    const end = ranking.season
    const lines: [string, string][] = [
      ["Season", `${end - 1}-${String(end % 100).padStart(2, "0")}`],
      ["Rank", `#${ranking.rank}`],
    ]
    if (typeof ranking.rating === "number") lines.push(["Rating", ranking.rating.toFixed(2)])
    return lines
  }
  const lines: [string, string][] = [["Rank", `#${ranking.rank}`]]
  if (typeof ranking.adjustedRating === "number") lines.push(["Rating", formatSiteRating(ranking.adjustedRating)])
  if (typeof ranking.matches === "number") lines.push(["Rounds", String(ranking.matches)])
  if (ranking.affWinRate != null || ranking.negWinRate != null)
    lines.push(["Win % aff / neg", `${percent(ranking.affWinRate)} / ${percent(ranking.negWinRate)}`])
  if (ranking.affElimWinRate != null || ranking.negElimWinRate != null)
    lines.push(["Elim win % aff / neg", `${percent(ranking.affElimWinRate)} / ${percent(ranking.negElimWinRate)}`])
  return lines
}

/**
 * A team's rank ("#7") as a small badge in its side's color, scaled by
 * {@link rankBadgeScale}: #1 is biggest, fully colored and crowned, and lower
 * ranks get smaller and grayer. Hovering or
 * focusing it opens a tooltip with the school, debaters, rating, rounds and
 * aff/neg win rates. Renders as a span so it can sit inside a link.
 */
export function TeamRankBadge({
  ranking,
  side,
  tooltip = true,
}: {
  ranking: TeamRankingRow
  side?: TeamSide | null
  /** `false` drops the badge's own tooltip, inside a label whose hover card covers it. */
  tooltip?: boolean
}) {
  const stats = teamRankStats(ranking)
  const rank = ranking.rank ?? 0
  const { crown } = rankBadgeScale(rank)
  const chip = (
        <span
          data-team-rank=""
          data-rank-top={crown ? "" : undefined}
          aria-label={`${ranking.school} ${ranking.name}: ${stats.map(([k, v]) => `${k} ${v}`).join(", ")}`}
          className={cn(
            "inline-flex shrink-0 cursor-help items-center gap-0.5 rounded font-semibold tabular-nums text-white",
            // Fallback fill for browsers without color-mix; the inline style wins otherwise.
            crown ? "px-1.5 font-bold shadow-sm ring-1 ring-amber-300/80" : "bg-gray-500 px-1",
          )}
          style={rankBadgeStyle(rank, side)}
        >
          {crown && <Crown aria-hidden className="size-3 shrink-0 fill-amber-300 text-amber-300" />}
          #{ranking.rank}
        </span>
  )
  if (!tooltip) return chip
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {chip}
      </TooltipTrigger>
      <TooltipContent side="top" className="text-left">
        <div className="font-semibold">{ranking.school}</div>
        <div className="mb-1 opacity-80">{ranking.name}</div>
        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          {stats.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="opacity-70">{k}</dt>
              <dd className="text-right tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </TooltipContent>
    </Tooltip>
  )
}
