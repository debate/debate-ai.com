/**
 * @fileoverview Class-year row on a team profile: loads F / P / J / S for each
 * debater from `/api/rankings/class-years` (D1 cache, with a live Extinction
 * scan fallback) and shows them next to the names.
 * @module leaderboard/profile/DebaterClassYears
 */

"use client"

import { useEffect, useState } from "react"
import type { RankingEntry } from "../../types"
import {
  formatDebatersWithClassYears,
  type HsClassAbbrev,
  type HsClassYearGuess,
} from "../../hs-class-year"
import { entryDebaterNames } from "./hsClassYearScan"
import { teamDisplayParts } from "../../team-display"

const API = "/api/rankings/class-years"

function abbrevTitle(abbrev: HsClassAbbrev): string {
  switch (abbrev) {
    case "F":
      return "Freshman"
    case "P":
      return "Sophomore"
    case "J":
      return "Junior"
    case "S":
      return "Senior"
  }
}

/**
 * Fetches and renders inferred class years for the entry's debaters.
 */
export function DebaterClassYears({ entry }: { entry: Pick<RankingEntry, "school" | "name" | "debaters"> }) {
  const names = entryDebaterNames(entry)
  const [guesses, setGuesses] = useState<HsClassYearGuess[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const namesKey = names.join("|")

  useEffect(() => {
    if (names.length === 0) return
    let cancelled = false
    const params = new URLSearchParams({
      school: entry.school,
      names: namesKey,
      live: "1",
    })
    void fetch(`${API}?${params}`, { credentials: "include" })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { guesses?: HsClassYearGuess[]; error?: string }
        if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`)
        if (!cancelled) setGuesses(body.guesses ?? [])
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [entry.school, namesKey, names.length])

  if (names.length === 0) return null

  const display = teamDisplayParts({ school: entry.school, name: entry.name }).debaters ?? entry.name
  const withYears =
    guesses && guesses.some((g) => g.abbrev)
      ? formatDebatersWithClassYears(display, guesses)
      : null

  return (
    <div className="mt-2 text-sm text-muted-foreground" aria-label="Debater class years">
      {withYears ? (
        <p>
          <span className="font-medium text-foreground">{withYears}</span>
          <span className="ml-2 text-xs uppercase tracking-wide">
            {guesses
              ?.filter((g) => g.abbrev)
              .map((g) => `${g.abbrev}=${abbrevTitle(g.abbrev!)}`)
              .join(" · ")}
          </span>
        </p>
      ) : error ? (
        <p className="text-xs">Class year unavailable</p>
      ) : (
        <p className="text-xs">Looking up class years…</p>
      )}
    </div>
  )
}
