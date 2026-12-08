/**
 * @fileoverview Class-year row on a team profile: loads Freshman / Sophomore /
 * Junior / Senior (Fr / So / Jr / Sr) for each HS or college debater from
 * `/api/rankings/class-years` (D1 cache, with a live Extinction scan fallback)
 * and shows each grade in muted gray under that debater's name.
 * @module leaderboard/profile/DebaterClassYears
 */

"use client"

import { useEffect, useState } from "react"
import type { RankingEntry } from "../../types"
import {
  debaterClassYearParts,
  type HsClassYearGuess,
} from "../../hs-class-year"
import { entryDebaterNames } from "./hsClassYearScan"
import { teamDisplayParts } from "../../team-display"

const API = "/api/rankings/class-years"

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

  // Loaded with no usable years: hide the row (do not stick on "Looking up…").
  if (guesses !== null && !guesses.some((g) => g.classYear)) return null

  const display = teamDisplayParts({ school: entry.school, name: entry.name }).debaters ?? entry.name
  const parts = guesses ? debaterClassYearParts(display, guesses) : null

  return (
    <div className="mt-2 text-sm" aria-label="Debater class years">
      {parts ? (
        <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
          {parts.map((part, index) => (
            <span key={`${part.name}-${index}`} className="contents">
              {index > 0 ? (
                <span className="self-start pt-0.5 text-muted-foreground" aria-hidden="true">
                  &
                </span>
              ) : null}
              <span className="inline-flex flex-col items-start leading-tight">
                <span className="font-medium text-foreground">{part.name}</span>
                {part.classYear ? (
                  <span className="text-xs text-muted-foreground">{part.classYear}</span>
                ) : null}
              </span>
            </span>
          ))}
        </div>
      ) : error ? (
        <p className="text-xs text-muted-foreground">Class year unavailable</p>
      ) : (
        <p className="text-xs text-muted-foreground">Looking up class years…</p>
      )}
    </div>
  )
}
