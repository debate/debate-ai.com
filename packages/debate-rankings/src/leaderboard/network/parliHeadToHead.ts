/**
 * @fileoverview The Parli tab's "Who debated whom" graph input: the season's
 * top NPDL teams as {@link RankingEntry} nodes and every Tabroom pairing
 * between two of them as a {@link HeadToHeadRound}, so the same
 * `buildHeadToHeadNetwork` and chart the other formats use draw it.
 *
 * Tabroom hides round results behind a login, so most pairings have no winner;
 * those rounds are links with an unknown result, never a guessed one. Only
 * elimination rounds carry a winner, inferred from who advanced and marked
 * `inferred`. Teams are matched to Tabroom entry codes the way the record
 * sheets do (`matchEntryCodes`).
 *
 * React-free and type-only imports from the sync module, so the browser never
 * pulls in its HTML parser.
 * @module @debate-ai/rankings/leaderboard/network/parliHeadToHead
 */

import type { NpdlRankingRow } from "../../sync/sync-npdl-rankings"
import type { ParliRoundsSeason } from "../../sync/parli-tabroom-rounds"
import type { RankingEntry } from "../../types"
import { buildHeadToHeadNetwork, NETWORK_NODE_LIMIT, type BuildNetworkOptions, type HeadToHeadNetwork, type HeadToHeadRound } from "./headToHeadNetwork"
import { matchEntryCodes, parliTeamId } from "./parliRecordSheets"

/** A ranked team as a graph entry: its debaters as the name, its points as the rating. */
export function parliGraphEntry(row: NpdlRankingRow): RankingEntry {
  const id = parliTeamId(row)
  return {
    rank: row.rank,
    school: row.school,
    name: [row.debater1, row.debater2].filter(Boolean).join(" & "),
    adjustedRating: row.points,
    deviation: 0,
    matches: 0,
    rating: row.points,
    hash: id,
    affWinRate: null,
    negWinRate: null,
    affElimWinRate: null,
    negElimWinRate: null,
    // The region is a state code, sometimes numbered ("CA1"); the state lookup drops one that is not a state.
    ...(row.region ? { state: row.region.slice(0, 2).toUpperCase() } : {}),
  }
}

/** Tabroom's pairing page for a round of a tournament. */
function parliRoundUrl(tournamentId: string, roundId: string): string {
  return `https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=${encodeURIComponent(tournamentId)}&round_id=${encodeURIComponent(roundId)}`
}

/** What {@link buildParliNetwork} returns: the graph and the source counts for its note. */
export interface ParliNetwork {
  network: HeadToHeadNetwork
  tournaments: number
  /** Pairings between two teams of the graph. */
  pairings: number
  /** Of those, how many have a known winner. */
  known: number
}

/**
 * The graph of the top `limit` teams' rounds against each other. A pairing
 * counts when both of its codes are ranked teams in the top `limit`; its
 * winner is the synced one (`gov` / `opp`) or unknown.
 */
export function buildParliNetwork(
  rows: readonly NpdlRankingRow[],
  data: ParliRoundsSeason,
  options: Omit<BuildNetworkOptions, "keyOf"> & { limit?: number } = {},
): ParliNetwork {
  const limit = options.limit ?? NETWORK_NODE_LIMIT
  const ranked = [...rows].sort((a, b) => a.rank - b.rank)
  const top = ranked.slice(0, limit)
  const allCodes: string[] = []
  for (const t of data.tournaments) for (const e of t.events) for (const r of e.rounds) for (const p of r.pairings) allCodes.push(p.gov, p.opp)
  // Matching against every ranked team (not only the top) keeps a code that two teams could own unmatched, as the sheets do.
  const owner = matchEntryCodes(ranked, allCodes)
  const keyOfRow = new Map(top.map((row) => [row, parliTeamId(row)]))

  const rounds: HeadToHeadRound[] = []
  let known = 0
  for (const t of data.tournaments) {
    for (const e of t.events) {
      for (const r of e.rounds) {
        for (const p of r.pairings) {
          const gov = owner.get(p.gov)
          const opp = owner.get(p.opp)
          const aff = gov && keyOfRow.get(gov)
          const neg = opp && keyOfRow.get(opp)
          if (!aff || !neg || aff === neg) continue
          const winner = p.winner === "gov" ? aff : p.winner === "opp" ? neg : null
          if (winner) known++
          rounds.push({
            aff,
            neg,
            winner,
            tournament: t.id,
            tournamentName: t.name,
            elim: r.elim,
            roundId: r.id,
            roundLabel: r.label,
            url: parliRoundUrl(t.id, r.id),
            ...(winner && p.resultSource === "advancement" ? { inferred: true } : {}),
          })
        }
      }
    }
  }

  const network = buildHeadToHeadNetwork(top.map(parliGraphEntry), rounds, {
    ...options,
    limit,
    keyOf: (entry) => entry.hash,
  })
  return { network, tournaments: data.tournaments.length, pairings: rounds.length, known }
}
