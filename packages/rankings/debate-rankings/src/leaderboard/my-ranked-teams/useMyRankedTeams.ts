/**
 * @fileoverview React state for {@link MyRankedTeams}: this browser's copy at
 * once, then the account's when signed in, kept current across tabs and
 * across components on the page.
 * @module leaderboard/my-ranked-teams/useMyRankedTeams
 */

"use client"

import { useCallback, useEffect, useState } from "react"
import {
  EMPTY_MY_RANKED_TEAMS,
  MY_RANKED_TEAMS_EVENT,
  getMyRankedTeams,
  saveMyRankedTeams,
  type MyRankedTeams,
} from "./my-ranked-teams"
import { loadMyRankedTeams, syncMyRankedTeams, type MyRankedTeamsSaveResult } from "./myRankedTeamsAccount"

/** Return value of {@link useMyRankedTeams}. */
export interface UseMyRankedTeams {
  value: MyRankedTeams
  /** Saves locally at once and to the account in the background; resolves to how the account save ended. */
  save: (next: MyRankedTeams) => Promise<MyRankedTeamsSaveResult>
}

/** The viewer's team per division. Starts empty on the server render. */
export function useMyRankedTeams(): UseMyRankedTeams {
  const [value, setValue] = useState<MyRankedTeams>(EMPTY_MY_RANKED_TEAMS)

  useEffect(() => {
    const sync = () => setValue(getMyRankedTeams())
    sync()
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === "myRankedTeams") sync()
    }
    window.addEventListener(MY_RANKED_TEAMS_EVENT, sync)
    window.addEventListener("storage", onStorage)
    // Announces what it settles on through MY_RANKED_TEAMS_EVENT.
    void loadMyRankedTeams()
    return () => {
      window.removeEventListener(MY_RANKED_TEAMS_EVENT, sync)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const save = useCallback((next: MyRankedTeams) => {
    saveMyRankedTeams(next)
    return syncMyRankedTeams(next)
  }, [])

  return { value, save }
}
