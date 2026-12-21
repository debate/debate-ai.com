/**
 * @fileoverview Event tab switcher, Teams/Schools toggle, and season year selector
 * (with "All time" at the top, plus an icon-only trophy shortcut beside the
 * season stepper) for the leaderboard panel.
 * Shown only when the parent does not supply controlled division/year values.
 * @module leaderboard/LeaderboardFilterBar
 */

"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/primitives/select"
import { Tabs, TabsList, TabsTrigger } from "./ui/primitives/tabs"
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react"
import { Button } from "./ui/primitives/button"
import { LEADERBOARD_TABS, seasonLabel, stepSeason } from "./leaderboardUtils"
import type { Division, LeaderboardView } from "./leaderboardTypes"
import { ALL_TIME_SEASON } from "./AllTimeRankingsView"

/** Tab value of the HS Parli tab, after Individual; it shows the NPDL rankings instead of a division. */
export const PARLI_TAB = "PARLI"
/** Alias kept for callers that still name the high-school tab `PARLI`. */
export const HS_PARLI_TAB = PARLI_TAB
/** Tab value of the College Parli tab. */
export const COLLEGE_PARLI_TAB = "COLLEGE-PARLI"

/** Which extra rankings tab is active, if any. */
export type ParliTab = "hs" | "college"

/** Props for the {@link LeaderboardFilterBar} component. */
interface LeaderboardFilterBarProps {
  /** Currently active division. */
  division: Division
  /** Whether individual teams or school roll-ups are shown for the active division. */
  view: LeaderboardView
  /** Currently selected season year string (e.g. `"2026"`), or {@link ALL_TIME_SEASON}. */
  year: string
  /** Ordered list of selectable year strings, newest first. */
  years: string[]
  /** Called when the user switches division tabs. */
  onChangeDivision: (val: Division) => void
  /**
   * Whether an HS Parli or College Parli tab is active. The Teams/Schools
   * toggle and the season select (including "All time") drive those sections too.
   */
  parli?: boolean
  /** Which extra tab is showing when {@link parli} is true. Defaults to HS Parli. */
  parliTab?: ParliTab
  /** Called when the user picks the HS Parli tab. Omitted hides the tab. */
  onSelectParli?: () => void
  /** Called when the user picks the College Parli tab. Omitted hides the tab. */
  onSelectCollegeParli?: () => void
  /** Called when the user toggles between Teams and Schools. */
  onChangeView: (val: LeaderboardView) => void
  /** Called when the user picks a new year, or {@link ALL_TIME_SEASON}. */
  onChangeYear: (val: string) => void
}

function steppedSeason(years: string[], year: string, direction: "older" | "newer"): string | null {
  const next = stepSeason(years, year, direction, ALL_TIME_SEASON)
  return next === year ? null : next
}

/**
 * Renders a responsive row with the four event tabs (plus HS Parli and College Parli), a Teams/Schools toggle,
 * and a season `<Select>` whose first option, "All time", shows the greatest
 * of all time for the division in place of a season; an icon-only trophy
 * button beside the season stepper jumps to the same All time view. The
 * Teams/Schools toggle then picks the greatest teams or the greatest schools.
 * On `/rank` the panel keeps this bar outside the scrolling rankings (and
 * sticky) so the controls stay put while the list moves.
 *
 * @param props - See {@link LeaderboardFilterBarProps}.
 */
export function LeaderboardFilterBar({
  division,
  view,
  year,
  years,
  onChangeDivision,
  onChangeView,
  onChangeYear,
  parli = false,
  parliTab = "hs",
  onSelectParli,
  onSelectCollegeParli,
}: LeaderboardFilterBarProps) {
  /** Neighbouring seasons (wrapping); `null` when stepping would not change the selection. */
  const olderSeason = steppedSeason(years, year, "older")
  const newerSeason = steppedSeason(years, year, "newer")
  const onAllTime = year === ALL_TIME_SEASON
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Tabs
        value={parli ? (parliTab === "college" ? COLLEGE_PARLI_TAB : PARLI_TAB) : division}
        onValueChange={(val) =>
          val === PARLI_TAB
            ? onSelectParli?.()
            : val === COLLEGE_PARLI_TAB
              ? onSelectCollegeParli?.()
              : onChangeDivision(val as Division)
        }
        className="w-auto"
      >
        <TabsList className="h-9" aria-label="Debate event">
          {LEADERBOARD_TABS.map((d) => (
            <TabsTrigger key={d.value} value={d.value} className="px-3 text-xs">
              {d.label}
            </TabsTrigger>
          ))}
          {onSelectParli && (
            <TabsTrigger value={PARLI_TAB} className="px-3 text-xs">
              HS Parli
            </TabsTrigger>
          )}
          {onSelectCollegeParli && (
            <TabsTrigger value={COLLEGE_PARLI_TAB} className="px-3 text-xs">
              College Parli
            </TabsTrigger>
          )}
        </TabsList>
      </Tabs>

      <Tabs
        value={view}
        onValueChange={(val) => onChangeView(val as LeaderboardView)}
        className="w-auto"
      >
        <TabsList className="h-9" aria-label="Rankings view">
          <TabsTrigger value="teams" className="px-3 text-xs">
            Teams
          </TabsTrigger>
          <TabsTrigger value="schools" className="px-3 text-xs">
            Schools
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex items-center gap-1" role="group" aria-label="Season stepper">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9"
          aria-label="Previous season"
          title="Previous season"
          disabled={!olderSeason}
          onClick={() => olderSeason && onChangeYear(olderSeason)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Select value={year} onValueChange={onChangeYear}>
          <SelectTrigger className="w-[130px] h-9" aria-label="Season">
            <SelectValue placeholder="Select year" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_TIME_SEASON}>
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                All time
              </span>
            </SelectItem>
            {years.map((y) => (
              <SelectItem key={y} value={y}>
                {seasonLabel(y)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9"
          aria-label="Next season"
          title="Next season"
          disabled={!newerSeason}
          onClick={() => newerSeason && onChangeYear(newerSeason)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-9"
          aria-label="All time rankings"
          title="All time rankings"
          aria-pressed={onAllTime}
          onClick={() => onChangeYear(ALL_TIME_SEASON)}
        >
          <Trophy className="text-amber-500" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
