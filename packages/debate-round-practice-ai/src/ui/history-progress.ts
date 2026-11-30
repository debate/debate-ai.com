/**
 * @fileoverview "Your progress" stats for Debate History — the first slice of
 * the debater analytics idea (IDEAS.md → "Analytics Dashboard for Debaters").
 *
 * Every Practice vs AI round a signed-in user finishes is already saved to
 * their account (`practice_vs_ai_debates`), but Debate History only showed one
 * record line. These pure helpers turn the rounds it has loaded into a win
 * rate per opponent difficulty and a recent-form trend (the latest finished
 * rounds against the ones before them). Nothing extra is fetched or stored:
 * the stats follow the search and result filter, so searching a topic shows
 * how you do on that topic.
 *
 * @module ui/history-progress
 */

import type { DebateVsBotRecord } from "../backend"
import { debateHistoryResult } from "./history-filter"

/** The opponent levels in difficulty order (see `backend/personalities`). */
export const PRACTICE_LEVEL_ORDER: readonly string[] = ["Easy", "Medium", "Hard", "Expert", "Legends"]

/** How many finished rounds make one recent-form window. */
export const RECENT_FORM_WINDOW = 5

/** Smallest change in win rate, as a fraction, that counts as up or down. */
export const RECENT_FORM_THRESHOLD = 0.1

/** One difficulty level's finished rounds. */
export interface LevelProgress {
  /** The opponent level, e.g. "Hard"; "Unknown" when a round didn't store one. */
  level: string
  won: number
  /** Losses plus concedes — every finished round that was not a win or draw. */
  lost: number
  draw: number
  /** Finished rounds (won + lost + draw). */
  finished: number
  /** `won / finished`, 0–1. */
  winRate: number
}

export type RecentFormTrend = "up" | "down" | "flat"

/** The latest finished rounds compared with the ones before them. */
export interface RecentForm {
  /** Win rate of the latest {@link RECENT_FORM_WINDOW} finished rounds. */
  recentWinRate: number
  recentCount: number
  /** Win rate of the up-to-{@link RECENT_FORM_WINDOW} finished rounds before those. */
  previousWinRate: number
  previousCount: number
  trend: RecentFormTrend
}

export interface DebateHistoryProgress {
  /** Finished rounds across every level. */
  finished: number
  /** Overall win rate of the finished rounds, 0–1. */
  winRate: number
  /** One row per level with a finished round, easiest first. */
  byLevel: LevelProgress[]
  /** `null` until there are enough finished rounds to compare two windows. */
  recentForm: RecentForm | null
}

type ProgressInput = Pick<DebateVsBotRecord, "outcome" | "botLevel" | "createdAt">

const UNKNOWN_LEVEL = "Unknown"

function levelRank(level: string): number {
  const index = PRACTICE_LEVEL_ORDER.indexOf(level)
  return index === -1 ? PRACTICE_LEVEL_ORDER.length : index
}

function normalizeLevel(level: string | undefined): string {
  const trimmed = (level ?? "").trim()
  if (!trimmed) return UNKNOWN_LEVEL
  const known = PRACTICE_LEVEL_ORDER.find((name) => name.toLowerCase() === trimmed.toLowerCase())
  return known ?? trimmed
}

type FinishedResult = "won" | "lost" | "draw"

/** A round's finished result, or `null` while it is still in progress. Concedes count as losses. */
function finishedResult(outcome: string | undefined): FinishedResult | null {
  const result = debateHistoryResult(outcome)
  if (result === "inProgress") return null
  return result === "conceded" ? "lost" : result
}

function winRateOf(results: readonly FinishedResult[]): number {
  if (results.length === 0) return 0
  return results.filter((result) => result === "won").length / results.length
}

/**
 * Win rate per opponent level and recent form for a set of saved rounds.
 * Rounds still in progress are left out. The recent-form windows are taken
 * newest first by `createdAt`, so the input order does not matter, and a
 * trend needs at least two finished rounds in each window. Never mutates the
 * input.
 */
export function debateHistoryProgress(debates: readonly ProgressInput[]): DebateHistoryProgress {
  const levels = new Map<string, LevelProgress>()
  const finishedRounds: Array<{ result: FinishedResult; createdAt: number }> = []

  for (const debate of debates) {
    const result = finishedResult(debate.outcome)
    if (!result) continue
    finishedRounds.push({ result, createdAt: Number.isFinite(debate.createdAt) ? debate.createdAt : 0 })
    const level = normalizeLevel(debate.botLevel)
    const row = levels.get(level) ?? { level, won: 0, lost: 0, draw: 0, finished: 0, winRate: 0 }
    row[result]++
    row.finished++
    levels.set(level, row)
  }

  const byLevel = [...levels.values()]
    .map((row) => ({ ...row, winRate: row.won / row.finished }))
    .sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.level.localeCompare(b.level))

  const newestFirst = [...finishedRounds].sort((a, b) => b.createdAt - a.createdAt).map((round) => round.result)
  const recent = newestFirst.slice(0, RECENT_FORM_WINDOW)
  const previous = newestFirst.slice(RECENT_FORM_WINDOW, RECENT_FORM_WINDOW * 2)
  let recentForm: RecentForm | null = null
  if (recent.length >= 2 && previous.length >= 2) {
    const recentWinRate = winRateOf(recent)
    const previousWinRate = winRateOf(previous)
    const change = recentWinRate - previousWinRate
    // Compare with a small epsilon so a change of exactly the threshold counts.
    const trend: RecentFormTrend =
      change >= RECENT_FORM_THRESHOLD - 1e-9 ? "up" : change <= -RECENT_FORM_THRESHOLD + 1e-9 ? "down" : "flat"
    recentForm = {
      recentWinRate,
      recentCount: recent.length,
      previousWinRate,
      previousCount: previous.length,
      trend,
    }
  }

  return { finished: finishedRounds.length, winRate: winRateOf(newestFirst), byLevel, recentForm }
}

/** A 0–1 rate as a whole percentage, e.g. `0.667` → "67%". */
export function formatWinRate(rate: number): string {
  return `${Math.round(rate * 100)}%`
}

/**
 * The recent-form sentence, e.g. "Last 5 rounds: 80% wins, up from 40% in the
 * 5 before." `null` when there is no recent form yet.
 */
export function recentFormLabel(form: RecentForm | null): string | null {
  if (!form) return null
  const recent = `Last ${form.recentCount} ${form.recentCount === 1 ? "round" : "rounds"}: ${formatWinRate(form.recentWinRate)} wins`
  const before = `${formatWinRate(form.previousWinRate)} in the ${form.previousCount} before`
  switch (form.trend) {
    case "up":
      return `${recent}, up from ${before}.`
    case "down":
      return `${recent}, down from ${before}.`
    default:
      return `${recent}, steady with ${before}.`
  }
}
