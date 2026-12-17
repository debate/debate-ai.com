/**
 * @fileoverview The "Your progress" panel in Debate History: overall win
 * rate, win rate per opponent difficulty, recent form and argument length per
 * speech (your average words per phase beside the opponent's), computed by
 * `history-progress.ts` from the rounds the list shows. Renders nothing until
 * one of those rounds has finished or holds a speech of yours.
 *
 * @module ui/DebateHistoryProgress
 */

import { useMemo } from "react"
import type { DebateVsBotRecord } from "../backend/types"
import {
  debateHistoryProgress,
  formatWinRate,
  recentFormLabel,
  speechLengthByPhase,
  type RecentFormTrend,
} from "./history-progress"

export interface DebateHistoryProgressProps {
  /** The rounds Debate History lists (after its search and result filter). */
  debates: ReadonlyArray<Pick<DebateVsBotRecord, "outcome" | "botLevel" | "createdAt"> & Partial<Pick<DebateVsBotRecord, "history">>>
  /** True while a search or filter narrows the list, so the caption says so. */
  filtered?: boolean
}

const TREND_STYLES: Record<RecentFormTrend, { symbol: string; className: string }> = {
  up: { symbol: "▲", className: "text-emerald-600 dark:text-emerald-400" },
  down: { symbol: "▼", className: "text-red-600 dark:text-red-400" },
  flat: { symbol: "●", className: "text-muted-foreground" },
}

export function DebateHistoryProgress({ debates, filtered = false }: DebateHistoryProgressProps) {
  const progress = useMemo(() => debateHistoryProgress(debates), [debates])
  const lengths = useMemo(() => speechLengthByPhase(debates.map((debate) => ({ history: debate.history ?? [] }))), [debates])
  if (progress.finished === 0 && lengths.length === 0) return null
  const form = recentFormLabel(progress.recentForm)
  const trend = progress.recentForm ? TREND_STYLES[progress.recentForm.trend] : null

  return (
    <section
      aria-labelledby="debate-history-progress-heading"
      data-testid="debate-history-progress"
      className="mb-4 space-y-2 rounded-md border border-border bg-card p-3 shadow-sm"
    >
      <h2 id="debate-history-progress-heading" className="text-sm font-semibold text-foreground">
        Your progress
      </h2>
      {progress.finished > 0 && (
        <p className="text-xs text-muted-foreground">
          {formatWinRate(progress.winRate)} wins over {progress.finished} finished{" "}
          {progress.finished === 1 ? "round" : "rounds"}
          {filtered ? " matching the filters" : ""}. Concedes count as losses; rounds still in progress are left out.
        </p>
      )}
      {form && trend && (
        <p className="text-sm text-foreground" data-testid="debate-history-progress-form">
          <span aria-hidden="true" className={`mr-1 ${trend.className}`}>
            {trend.symbol}
          </span>
          {form}
        </p>
      )}
      {progress.byLevel.length > 0 && (
        <table className="w-full text-left text-xs" data-testid="debate-history-progress-levels">
          <caption className="sr-only">Win rate by opponent difficulty</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Opponent level
              </th>
              <th scope="col" className="py-1 font-medium">
                Record
              </th>
              <th scope="col" className="py-1 font-medium">
                Win rate
              </th>
            </tr>
          </thead>
          <tbody>
            {progress.byLevel.map((row) => (
              <tr key={row.level} className="border-t border-border">
                <th scope="row" className="py-1 font-medium text-foreground">
                  {row.level}
                </th>
                <td className="py-1 text-foreground">
                  {row.won}–{row.lost}
                  {row.draw > 0 ? `–${row.draw}` : ""}
                </td>
                <td className="py-1">
                  <div className="flex items-center gap-2">
                    <div
                      className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label={`${row.level} win rate`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(row.winRate * 100)}
                    >
                      <div className="h-full bg-primary" style={{ width: formatWinRate(row.winRate) }} />
                    </div>
                    <span className="tabular-nums text-foreground">{formatWinRate(row.winRate)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lengths.length > 0 && (
        <table className="w-full text-left text-xs" data-testid="debate-history-progress-lengths">
          <caption className="pb-1 text-left text-xs text-muted-foreground">
            Argument length: average words per speech in each phase, yours beside the opponent's.
          </caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Phase
              </th>
              <th scope="col" className="py-1 font-medium">
                You
              </th>
              <th scope="col" className="py-1 font-medium">
                Opponent
              </th>
            </tr>
          </thead>
          <tbody>
            {lengths.map((row) => (
              <tr key={row.phase} className="border-t border-border">
                <th scope="row" className="py-1 font-medium text-foreground">
                  {row.phase}
                </th>
                <td className="py-1 tabular-nums text-foreground">
                  {row.yourAverageWords} words{" "}
                  <span className="text-muted-foreground">
                    ({row.yourSpeeches} {row.yourSpeeches === 1 ? "speech" : "speeches"})
                  </span>
                </td>
                <td className="py-1 tabular-nums text-foreground">
                  {row.opponentSpeeches > 0 ? `${row.opponentAverageWords} words` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
