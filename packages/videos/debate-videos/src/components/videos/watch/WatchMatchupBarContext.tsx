/**
 * @fileoverview Lets the watch-page matchup chrome keep its Details dialog
 * while the Details control lives in the toolbar, and while the predicted
 * win % sits under the Aff or Neg team badge (not a separate name + % chip).
 * `WatchTeamStats` (bar presentation) registers an opener and the favored
 * side's rounded %; `WatchMatchupDetailsButton` opens the modal;
 * `WatchPredictedWinPct` renders under that team's box.
 * @module components/watch/WatchMatchupBarContext
 */

"use client"

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { BarChart3 } from "lucide-react"
import { PlayerIconButton } from "../player/PlayerIconButton"
import { cn } from "../../../ui/lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../ui/primitives/tooltip"

/** Rounded win % for the Aff or Neg badge the simulation favors. */
export type PredictedWinChrome = {
  side: "aff" | "neg"
  /** Whole-number percent, e.g. `"56%"`. */
  pct: string
  /** Hover copy: season-ratings basis and round stage. */
  tooltip: string
}

type MatchupBarApi = {
  /** Register (or clear) the Details dialog opener from the bar chrome. */
  registerDetails: (open: (() => void) | null) => void
  openDetails: () => void
  detailsAvailable: boolean
  /** Publish (or clear) the favored side's win % for under-badge placement. */
  registerPredictedWin: (chrome: PredictedWinChrome | null) => void
  predictedWin: PredictedWinChrome | null
}

const WatchMatchupBarContext = createContext<MatchupBarApi | null>(null)

/**
 * Wraps the watch header row so predicted-win % under a team badge and the
 * toolbar Details control share one dialog opener and one prediction.
 */
export function WatchMatchupBarProvider({ children }: { children: ReactNode }) {
  const openerRef = useRef<(() => void) | null>(null)
  const [detailsAvailable, setDetailsAvailable] = useState(false)
  const [predictedWin, setPredictedWin] = useState<PredictedWinChrome | null>(null)

  const registerDetails = useCallback((open: (() => void) | null) => {
    openerRef.current = open
    const next = open !== null
    setDetailsAvailable((prev) => (prev === next ? prev : next))
  }, [])

  const registerPredictedWin = useCallback((chrome: PredictedWinChrome | null) => {
    setPredictedWin((prev) => {
      if (prev === chrome) return prev
      if (
        prev &&
        chrome &&
        prev.side === chrome.side &&
        prev.pct === chrome.pct &&
        prev.tooltip === chrome.tooltip
      ) {
        return prev
      }
      return chrome
    })
  }, [])

  const openDetails = useCallback(() => {
    openerRef.current?.()
  }, [])

  const value = useMemo(
    () => ({
      registerDetails,
      openDetails,
      detailsAvailable,
      registerPredictedWin,
      predictedWin,
    }),
    [registerDetails, openDetails, detailsAvailable, registerPredictedWin, predictedWin],
  )

  return <WatchMatchupBarContext.Provider value={value}>{children}</WatchMatchupBarContext.Provider>
}

/** Hook for the bar chrome to publish its Details opener and predicted %. */
export function useWatchMatchupBarRegistration(): MatchupBarApi | null {
  return useContext(WatchMatchupBarContext)
}

/**
 * Rounded win % under the Aff or Neg team box when that side is the
 * simulation favorite. Renders nothing for the other side, or when the
 * matchup is too close to call / not yet registered.
 */
export function WatchPredictedWinPct({ side }: { side: "aff" | "neg" }) {
  const ctx = useContext(WatchMatchupBarContext)
  const win = ctx?.predictedWin
  if (!win || win.side !== side) return null
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "cursor-help text-xs font-semibold tabular-nums leading-tight",
            side === "aff" ? "text-blue-400" : "text-red-400",
          )}
          aria-label="Predicted win chance"
          data-testid="watch-predicted-pct"
          data-side={side}
        >
          {win.pct}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-xs text-balance">
        {win.tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * Toolbar control that opens the matchup Details modal. Renders nothing until
 * the bar chrome has registered (teams/stats available).
 */
export function WatchMatchupDetailsButton() {
  const ctx = useContext(WatchMatchupBarContext)
  if (!ctx?.detailsAvailable) return null
  return (
    <PlayerIconButton
      size="md"
      icon={BarChart3}
      label="Details"
      tooltip="Matchup details: simulation, rankings, and judges"
      onClick={ctx.openDetails}
      data-testid="watch-matchup-details"
      aria-haspopup="dialog"
    />
  )
}
