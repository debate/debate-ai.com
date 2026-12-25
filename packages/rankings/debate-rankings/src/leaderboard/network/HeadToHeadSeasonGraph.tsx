/**
 * @fileoverview A past season of the "Who debated whom" graph: loads that
 * season's synced file (`data/head-to-head/<format>/<season>.json`) and draws
 * it with the same chart as the current season, or says why there is nothing
 * to draw.
 * @module @debate-ai/rankings/leaderboard/network/HeadToHeadSeasonGraph
 */

"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import type { VideoDebateStyle as DebateStyle } from "../../topics/debate-topics"
import { HeadToHeadNetworkChart, useNarrowScreen } from "./HeadToHeadNetworkChart"
import { HeadToHeadNetworkEmpty } from "./HeadToHeadNetworkEmpty"
import { buildHeadToHeadNetwork } from "./headToHeadNetwork"
import {
  decodeHeadToHeadSeason,
  HEAD_TO_HEAD_FORMAT_LABELS,
  headToHeadSeasonLabel,
  type HeadToHeadFormat,
  type HeadToHeadSeasonFile,
} from "./headToHeadSeasons"
import { loadHeadToHeadSeason, type LoadHeadToHeadSeason } from "./loadHeadToHeadSeason"
import type { EntryState } from "./networkStateColors"
import type { NetworkColorMode } from "./HeadToHeadNetworkChart"
import { parliTeamHref } from "../../parli-profile"

/** Fewest entries that make a graph worth drawing. */
const MIN_NODES = 2

/** Why a season has no graph, from what its sync recorded. */
function emptyMessage(format: HeadToHeadFormat, season: number, file: HeadToHeadSeasonFile | null): string {
  const what = `${HEAD_TO_HEAD_FORMAT_LABELS[format]} ${headToHeadSeasonLabel(season)}`
  if (!file) return `No head-to-head rounds have been synced for ${what} yet.`
  const { tournaments, loginRequired } = file.coverage
  const behindLogin = loginRequired
    ? ` ${loginRequired} of the ${tournaments} tournaments checked show their pairings only to a signed-in Tabroom session.`
    : ""
  return `No rounds between two of ${what}'s top-ranked entries were found on Tabroom.${behindLogin}`
}

/** The graph's note: where the teams and rounds came from, and how much of it has results. */
function seasonFootnote(file: HeadToHeadSeasonFile, nodes: number, pairings: number, known: number): string {
  const label = headToHeadSeasonLabel(file.season)
  const base = `Top ${nodes} ${label} entries that met (ranked by ${file.rankedBy}), from ${pairings.toLocaleString("en-US")} pairings at ${file.tournaments.length} tournaments.`
  if (file.results === "ballots") return `${base} Results are from each round's ballots.`
  const unknown = pairings - known
  return unknown
    ? `${base} ${known.toLocaleString("en-US")} have a known result; Tabroom hides the rest behind a login, so they are shown as unknown and left out of W–L (* = inferred from who advanced).`
    : `${base} Results are from ballots and from who advanced (*).`
}

export function HeadToHeadSeasonGraph({
  format,
  season,
  controls,
  videoStyles = [],
  entryState,
  colorMode,
  onColorModeChange,
  loadSeason = loadHeadToHeadSeason,
  className = "",
}: {
  format: HeadToHeadFormat
  /** Season year (the year it ends in). */
  season: number
  /** The season select, shown in the card's title row. */
  controls?: ReactNode
  videoStyles?: readonly DebateStyle[]
  entryState?: EntryState
  colorMode?: NetworkColorMode
  onColorModeChange?: (mode: NetworkColorMode) => void
  /** Replaces the bundled loader (tests). */
  loadSeason?: LoadHeadToHeadSeason
  className?: string
}) {
  const [data, setData] = useState<{ key: string; file: HeadToHeadSeasonFile | null } | null>(null)
  const key = `${format}/${season}`
  const narrow = useNarrowScreen()

  useEffect(() => {
    let live = true
    loadSeason(format, season).then(
      (file) => live && setData({ key, file }),
      () => live && setData({ key, file: null }),
    )
    return () => {
      live = false
    }
  }, [format, season, key, loadSeason])

  const file = data?.key === key ? data.file : undefined
  const graph = useMemo(() => {
    if (!file) return null
    const decoded = decodeHeadToHeadSeason(file)
    // A short, wide box keeps the graph low on the page; phones get a squarer one so it is not a thin strip.
    const box = narrow ? { width: 420, height: 480 } : { width: 800, height: 380 }
    const network = buildHeadToHeadNetwork(decoded.entries, decoded.rounds, { ...box, keyOf: (entry) => entry.hash })
    const ids = new Set(network.nodes.map((node) => node.id))
    const inGraph = decoded.rounds.filter((round) => ids.has(round.aff) && ids.has(round.neg))
    const known = inGraph.filter((round) => round.winner !== null).length
    return network.nodes.length >= MIN_NODES ? { network, pairings: inGraph.length, known } : null
  }, [file, narrow])

  if (file === undefined) {
    return (
      <HeadToHeadNetworkEmpty
        className={className}
        controls={controls}
        message={`Loading ${HEAD_TO_HEAD_FORMAT_LABELS[format]} ${headToHeadSeasonLabel(season)} rounds…`}
      />
    )
  }
  if (!file || !graph) return <HeadToHeadNetworkEmpty className={className} controls={controls} message={emptyMessage(format, season, file)} />
  return (
    <HeadToHeadNetworkChart
      key={`${key}-${graph.network.width}`}
      network={graph.network}
      formatLabel={HEAD_TO_HEAD_FORMAT_LABELS[format]}
      videoStyles={videoStyles}
      entryDetail={format === "parli" ? (entry) => `${entry.adjustedRating} points` : undefined}
      entryHref={format === "parli" ? (entry) => parliTeamHref(entry.school, entry.name, "hs") : () => null}
      controls={controls}
      entryState={entryState}
      colorMode={colorMode}
      onColorModeChange={onColorModeChange}
      footnote={<span data-testid="h2h-season-note">{seasonFootnote(file, graph.network.nodes.length, graph.pairings, graph.known)}</span>}
      className={className}
    />
  )
}
