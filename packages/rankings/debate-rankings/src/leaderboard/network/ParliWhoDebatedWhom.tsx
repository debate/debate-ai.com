/**
 * @fileoverview The Parli tab's "Who debated whom" column: the same network
 * graph the other four formats draw (`HeadToHeadNetworkChart`), fed from the
 * synced Tabroom pairings.
 *
 * The graph shows the top teams as nodes and each pair that met as a link.
 * Tabroom hides round results behind a login, so only elimination rounds have
 * a result (inferred from advancement, marked *); every other round is drawn
 * as a link with an unknown result, and W-L counts come from known results
 * only. When the season has no usable rounds the graph is left out and the
 * card's empty state shows in place of the graph.
 *
 * The graph's season select offers the ten seasons before the current one
 * too; those (and a shown season the snapshot has no rounds for) come from
 * the synced history files (`HeadToHeadSeasonGraph`).
 * @module @debate-ai/rankings/leaderboard/network/ParliWhoDebatedWhom
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import type { NpdlSeasonRankings } from "../../sync/sync-npdl-rankings"
import type { ParliRoundsSeason } from "../../sync/parli-tabroom-rounds"
import { HeadToHeadNetworkChart, useNarrowScreen, type NetworkColorMode } from "./HeadToHeadNetworkChart"
import { HeadToHeadSeasonGraph } from "./HeadToHeadSeasonGraph"
import { HeadToHeadSeasonSelect } from "./HeadToHeadSeasonSelect"
import { headToHeadSeasonYear, headToHeadSeasonYears } from "./headToHeadSeasons"
import { currentSeasonYear } from "../leaderboardUtils"
import { headToHeadSeasonsWithData, type LoadHeadToHeadSeason } from "./loadHeadToHeadSeason"
import { HeadToHeadNetworkEmpty } from "./HeadToHeadNetworkEmpty"
import { loadParliRounds } from "./loadParliRounds"
import { buildParliNetwork } from "./parliHeadToHead"
import { parliTeamHref } from "../../parli-profile"

type LoadRounds = (season: string) => Promise<ParliRoundsSeason | null>

/** Teams drawn in the graph (the other formats' default is 50 too). */
const PARLI_GRAPH_LIMIT = 50

/** Fewest teams that make a graph worth drawing. */
const MIN_NODES = 2

/** Caches one load per season so a season's snapshot is read once. */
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
  /** Replaces the lazy snapshot loader (tests). */
  loadRounds?: LoadRounds
  /** Replaces the past-season loader (tests). */
  loadSeason?: LoadHeadToHeadSeason
  /** The current season year (default {@link currentSeasonYear}). */
  currentSeason?: number
  className?: string
}

/** The graph card, or its empty state. */
export function ParliWhoDebatedWhom({
  rankings,
  loadRounds = loadParliRounds,
  loadSeason,
  currentSeason,
  className = "",
}: ParliWhoDebatedWhomProps) {
  const load = useMemo(() => once(loadRounds), [loadRounds])
  const season = rankings?.season ?? null
  const [data, setData] = useState<{ season: string; rounds: ParliRoundsSeason | null } | null>(null)
  const narrow = useNarrowScreen()
  const current = currentSeason ?? currentSeasonYear()
  const seasons = useMemo(() => headToHeadSeasonYears(current), [current])
  const [withData, setWithData] = useState<Set<number>>(() => new Set())
  useEffect(() => {
    let live = true
    headToHeadSeasonsWithData("parli")
      .then((next) => {
        if (live) setWithData(next)
      })
      .catch(() => {
        if (live) setWithData(new Set())
      })
    return () => {
      live = false
    }
  }, [])
  const shownYear = season ? headToHeadSeasonYear(season) : null
  /** The season picked in the graph's select; `null` follows the page's season. */
  const [picked, setPicked] = useState<number | null>(null)
  const [colorMode, setColorMode] = useState<NetworkColorMode>("rank")
  useEffect(() => setPicked(null), [season])
  const graphYear = picked ?? shownYear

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

  const snapshotLoaded = !!rankings && !!data && data.season === rankings.season
  /**
   * The page's season with snapshot rounds draws from the snapshot; a picked
   * season, or the page's when only the synced history has its rounds, reads
   * the history. The page's season with neither leaves the graph out.
   */
  const fromSnapshot = graphYear !== null && graphYear === shownYear && !!graph
  const fromHistory =
    graphYear !== null &&
    !fromSnapshot &&
    (picked !== null ? picked !== shownYear || snapshotLoaded : snapshotLoaded && withData.has(graphYear))
  const controls =
    graphYear !== null ? (
      <HeadToHeadSeasonSelect
        value={graphYear}
        seasons={seasons.includes(graphYear) ? seasons : [graphYear, ...seasons]}
        current={current}
        withData={withData}
        onChange={setPicked}
      />
    ) : null

  return (
    <>
      {fromHistory && graphYear !== null && (
        <HeadToHeadSeasonGraph
          format="parli"
          season={graphYear}
          controls={controls}
          colorMode={colorMode}
          onColorModeChange={setColorMode}
          loadSeason={loadSeason}
        />
      )}
      {rankings && graph && fromSnapshot && (
        <HeadToHeadNetworkChart
          key={`${rankings.season}-${graph.network.width}`}
          network={graph.network}
          controls={controls}
          colorMode={colorMode}
          onColorModeChange={setColorMode}
          formatLabel="HS Parli"
          entryDetail={(entry) => `${entry.adjustedRating} points`}
          entryHref={(entry) => parliTeamHref(entry.school, entry.name, "hs")}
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
      {!fromSnapshot && !fromHistory && (
        <HeadToHeadNetworkEmpty
          message={
            rankings === undefined || (rankings && !snapshotLoaded)
              ? "Loading Tabroom rounds…"
              : rankings
                ? `No Tabroom rounds for the top HS Parli teams in ${rankings.season} yet. The league publishes points per team, not the ballots or pairings behind them; the graph appears here once its Tabroom tournaments are synced.`
                : undefined
          }
        />
      )}
    </>
  )
}
