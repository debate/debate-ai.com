/**
 * @fileoverview Finds a team's curated GOAT (top-pick) round for the team
 * hover card trophy link. Uses `/api/videos` with `topPicks=1` so the lookup
 * stays in this package — `@debate-ai/videos` depends on rankings, and a
 * reverse import would cycle.
 * @module leaderboard/team-label/teamGoatRound
 */

import { parseTeamLabel, teamSearchNames } from "../../team-lookup"
import { teamHoverCode, type TeamHoverQuery } from "./teamHoverStats"

/** A GOAT round the hover trophy can link to. */
export interface TeamGoatRound {
  /** YouTube video id. */
  videoId: string
  /** Watch URL (`/videos/watch/<id>` redirects to the canonical path). */
  href: string
  /** Round title when the API returned one. */
  title: string | null
}

/**
 * Competitor phrases for `/api/videos?competitors=…`: the hover code and its
 * reversed-initials twin, plus ranking search names when a row is present.
 */
export function teamGoatCompetitors(query: TeamHoverQuery): string[] {
  const names: string[] = []
  const push = (value: string | null | undefined) => {
    const trimmed = (value ?? "").trim()
    if (trimmed && !names.includes(trimmed)) names.push(trimmed)
  }

  const code = teamHoverCode(query)
  push(code)
  if (code) {
    const parsed = parseTeamLabel(code)
    if (parsed && parsed.code.length >= 2) {
      const reversed = [...parsed.code].reverse().join("")
      if (reversed !== parsed.code) push(`${parsed.school} ${reversed}`)
    }
  }

  if (query.ranking?.school && query.ranking?.name) {
    for (const name of teamSearchNames(query.ranking).slice(0, 6)) push(name)
  }

  return names
}

/**
 * The team's newest GOAT round, or `null` when none match / the API is down.
 * Safe to call from a hover-card effect: failures settle as `null`.
 */
export async function loadTeamGoatRound(
  query: TeamHoverQuery,
  fetchImpl: typeof fetch = fetch,
): Promise<TeamGoatRound | null> {
  const competitors = teamGoatCompetitors(query)
  if (competitors.length === 0) return null

  const params = new URLSearchParams({
    source: "round",
    topPicks: "1",
    competitors: competitors.join("|"),
    limit: "1",
    sort: "Recency",
  })

  try {
    const response = await fetchImpl(`/api/videos?${params.toString()}`)
    if (!response.ok) return null
    const data = (await response.json()) as {
      videos?: unknown[]
      error?: string
    }
    if (data.error || !Array.isArray(data.videos) || data.videos.length === 0) return null

    const row = data.videos[0]
    if (!Array.isArray(row) || typeof row[0] !== "string" || !row[0]) return null
    const videoId = row[0]
    const title = typeof row[1] === "string" ? row[1] : null
    return {
      videoId,
      href: `/videos/watch/${encodeURIComponent(videoId)}`,
      title,
    }
  } catch {
    return null
  }
}
