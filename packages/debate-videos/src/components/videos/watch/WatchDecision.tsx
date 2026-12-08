"use client"

/**
 * @fileoverview What the watch page shows once "Reveal decision" is clicked:
 * the overall decision (winner and ballot count). Judges who voted Aff or Neg
 * are listed under those team cards in the watch header; a judge whose side
 * the ballots don't name stays here. A round whose result can't be found shows
 * a "?" — unknown, not an error.
 *
 * Rendered only after the click; nothing in it exists in the initial markup.
 * @module components/videos/watch/WatchDecision
 */

import { Loader2 } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { decisionSummary } from "../../../lib/decision-summary"
import { DECISION_SOURCE_LABELS, type RoundDecision } from "../../../lib/round-decision"

interface WatchDecisionProps {
  affTeam?: string | null
  negTeam?: string | null
  /** The winner the video already records; wins over a looked-up one. */
  storedAffWin?: boolean | null
  /** The decision text the video already records. */
  storedDecision?: string | null
  /** The server's answer, once it arrives. */
  decision: RoundDecision
  /** True until the server has answered. */
  loading: boolean
  className?: string
}

/** The side a team plays, as "Harker LL (Aff)" — or just "Aff" when the team is unnamed. */
function sideLabel(side: "aff" | "neg", team?: string | null): string {
  const name = side === "aff" ? "Aff" : "Neg"
  return team ? `${team} (${name})` : name
}

export function WatchDecision({
  affTeam,
  negTeam,
  storedAffWin,
  storedDecision,
  decision,
  loading,
  className,
}: WatchDecisionProps) {
  const affWin = typeof storedAffWin === "boolean" ? storedAffWin : decision.affWin
  const text = storedDecision?.trim() ? storedDecision : decision.decision
  const summary = decisionSummary(affWin, text, {
    aff: sideLabel("aff", affTeam),
    neg: sideLabel("neg", negTeam),
  })
  const known = summary !== null
  const waiting = loading && !known
  // A stored winner/ballots can paint before Tabroom/CDR finishes the panel —
  // especially HS rounds, which need a signed-in Tabroom lookup for names.
  const waitingForJudges = loading && known && decision.judges.length === 0
  const unknownJudges = decision.judges.filter((judge) => judge.side === null)

  return (
    <div className={cn("flex flex-col gap-1 text-xs", className)} data-testid="watch-decision">
      {waiting ? (
        <span className="flex items-center gap-1.5 text-muted-foreground" role="status">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Looking up the decision…
        </span>
      ) : known ? (
        <span className="font-medium text-amber-500" data-testid="decision-summary">
          {summary}
        </span>
      ) : (
        <span
          className="flex items-center gap-1.5 text-muted-foreground"
          title="No result for this round could be found on Tabroom or College Debate Results"
          data-testid="decision-unknown"
        >
          <span className="rounded border border-border px-1.5 py-0.5 font-bold text-foreground" aria-hidden="true">
            ?
          </span>
          <span>Decision unknown</span>
        </span>
      )}

      {waitingForJudges && (
        <span className="flex items-center gap-1.5 text-muted-foreground" role="status" data-testid="decision-judges-loading">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Looking up judges…
        </span>
      )}

      {unknownJudges.length > 0 && (
        <ul
          className="flex flex-wrap gap-x-1.5 text-muted-foreground"
          aria-label="Judges whose vote is unknown"
          data-testid="decision-judges-unknown"
        >
          {unknownJudges.map((judge, index) => (
            <li key={`${judge.name}-${index}`}>
              <span className="font-medium text-foreground">{judge.name}</span> (side unknown)
            </li>
          ))}
        </ul>
      )}

      {decision.url && decision.source && (
        <a
          href={decision.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Results on {DECISION_SOURCE_LABELS[decision.source]}
        </a>
      )}
    </div>
  )
}
