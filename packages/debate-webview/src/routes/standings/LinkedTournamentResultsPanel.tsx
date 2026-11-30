"use client"

/**
 * @fileoverview Reads `?result=` and hands it to the rankings package's
 * `TournamentResultsPanel`, which stays free of `next/navigation`.
 */
import { useSearchParams } from "next/navigation"
import { TournamentResultsPanel } from "@debate-ai/rankings/leaderboard"

/** URL parameter naming the result to highlight. */
export const TOURNAMENT_RESULT_LINK_PARAM = "result"

export function LinkedTournamentResultsPanel() {
  const searchParams = useSearchParams()
  const highlightId = searchParams?.get(TOURNAMENT_RESULT_LINK_PARAM)?.trim() || null
  return <TournamentResultsPanel highlightId={highlightId} />
}
