/**
 * @fileoverview The Parli tab's "Who debated whom" column: the same network
 * graph the other four formats draw (`HeadToHeadNetworkChart`), fed from the
 * synced Tabroom pairings, with the per-team record sheets kept below it.
 *
 * The graph shows the top teams as nodes and each pair that met as a link.
 * Tabroom hides round results behind a login, so only elimination rounds have
 * a result (inferred from advancement, marked *); every other round is drawn
 * as a link with an unknown result, and W-L counts come from known results
 * only. When the season has no usable rounds the graph is left out and the
 * sheets card (or its empty state) shows alone, under the "Who debated whom"
 * title.
 * @module @debate-ai/rankings/leaderboard/network/ParliWhoDebatedWhom
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import type { NpdlRankingRow, NpdlSeasonRankings } from "../../sync/sync-npdl-rankings"
import type { ParliRoundsSeason } from "../../sync/parli-tabroom-rounds"
import { HeadToHeadNetworkChart, useNarrowScreen } from "./HeadToHeadNetworkChart"
import { loadParliRounds } from "./loadParliRounds"
import { ParliRecordSheets } from "./ParliRecordSheets"
import { buildParliNetwork } from "./parliHeadToHead"

type LoadRounds = (season: string) => Promise<ParliRoundsSeason | null>

/** Teams drawn in the graph (the other formats' default is 50 too). */
const PARLI_GRAPH_LIMIT = 50

/** Fewest teams that make a graph worth drawing. */
const MIN_NODES = 2

/** Caches one load per season so the graph and the sheets read the snapshot once. */
function once(load: LoadRounds): LoadRounds {
  const cache = new Map<string, Promise<ParliRoundsSeason | null>>()
  return (season) => {
    let hit = cache.get(season)
    if (!hit) {
      hit = load(season)
      cache.set(season, hit)
    }
    return hit
  }
}

/** Props for {@link ParliWhoDebatedWhom}. */
export interface ParliWhoDebatedWhomProps {
  /** The season's rankings: `undefined` while loading, `null` when unavailable. */
  rankings: NpdlSeasonRankings | null | undefined
  /** A team's own page, when it has one (Parli teams have none yet). */
  teamHref?: (row: NpdlRankingRow) => string | null
  /** Replaces the lazy snapshot loader (tests). */
  loadRounds?: LoadRounds
  className?: string
}

/** The graph card, then the record sheets. */
export function ParliWhoDebatedWhom({ rankings, teamHref, loadRounds = loadParliRounds, className = "" }: ParliWhoDebatedWhomProps) {
  const load = useMemo(() => once(loadRounds), [loadRounds])
  const season = rankings?.season ?? null
  const [data, setData] = useState<{ season: string; rounds: ParliRoundsSeason | null } | null>(null)
  const narrow = useNarrowScreen()

  useEffect(() => {
    if (!season) return
    let cancelled = false
    setData(null)
    load(season)
      .then((rounds) => !cancelled && setData({ season, rounds }))
      .catch(() => !cancelled && setData({ season, rounds: null }))
    return () => {
      cancelled = true
    }
  }, [season, load])

  const graph = useMemo(() => {
    if (!rankings || !data || data.season !== rankings.season || !data.rounds) return null
    // A short, wide box keeps the graph low on the page; phones get a squarer one so it is not a thin strip.
    const box = narrow ? { width: 420, height: 480 } : { width: 800, height: 380 }
    const built = buildParliNetwork(rankings.teams, data.rounds, { limit: PARLI_GRAPH_LIMIT, ...box })
    return built.network.nodes.length >= MIN_NODES ? built : null
  }, [rankings, data, narrow])

  return (
    <>
      {rankings && graph && (
        <HeadToHeadNetworkChart
          key={`${rankings.season}-${graph.network.width}`}
          network={graph.network}
          formatLabel="Parli"
          entryDetail={(entry) => `${entry.adjustedRating} points`}
          entryHref={() => null}
          footnote={
            <span data-testid="parli-graph-note">
              Top {graph.network.nodes.length} {rankings.season} teams that met, from {graph.pairings.toLocaleString("en-US")} Tabroom pairings at{" "}
              {graph.tournaments} NPDL tournaments.{" "}
              {data?.rounds?.results === "ballots"
                ? "Results are from each round's ballots."
                : `Tabroom hides round results behind a login, so only ${graph.known.toLocaleString("en-US")} of them have a known result (elimination rounds, inferred from who advanced, marked *); the rest are shown as unknown and left out of W–L.`}
            </span>
          }
        />
      )}
      <ParliRecordSheets rankings={rankings} teamHref={teamHref} loadRounds={load} title={graph ? "Record sheets" : undefined} />
    </>
  )
}
