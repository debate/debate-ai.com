/**
 * @fileoverview Lets the watch-page predicted-winner chrome keep its Details
 * dialog while the Details control itself lives in the toolbar button strip.
 * `WatchTeamStats` (bar presentation) registers an opener when matchup
 * content exists; `WatchMatchupDetailsButton` opens it from the controls row.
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

type MatchupBarApi = {
  /** Register (or clear) the Details dialog opener from the bar chrome. */
  registerDetails: (open: (() => void) | null) => void
  openDetails: () => void
  detailsAvailable: boolean
}

const WatchMatchupBarContext = createContext<MatchupBarApi | null>(null)

/**
 * Wraps the watch header row so predicted-winner chrome and the toolbar
 * Details control share one dialog opener.
 */
export function WatchMatchupBarProvider({ children }: { children: ReactNode }) {
  const openerRef = useRef<(() => void) | null>(null)
  const [detailsAvailable, setDetailsAvailable] = useState(false)

  const registerDetails = useCallback((open: (() => void) | null) => {
    openerRef.current = open
    const next = open !== null
    setDetailsAvailable((prev) => (prev === next ? prev : next))
  }, [])

  const openDetails = useCallback(() => {
    openerRef.current?.()
  }, [])

  const value = useMemo(
    () => ({ registerDetails, openDetails, detailsAvailable }),
    [registerDetails, openDetails, detailsAvailable],
  )

  return <WatchMatchupBarContext.Provider value={value}>{children}</WatchMatchupBarContext.Provider>
}

/** Hook for the bar chrome to publish its Details opener. */
export function useWatchMatchupBarRegistration(): MatchupBarApi | null {
  return useContext(WatchMatchupBarContext)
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
