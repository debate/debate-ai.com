/**
 * @fileoverview Opens the judge rubric modal for one judge on a round, and
 * shows the saved /15 total plus band once graded. Used on the Fiat round
 * sidebar and on Flow History, where debaters already see the round's judges.
 */

"use client"

import { useState } from "react"
import { ClipboardCheck } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/primitives/tooltip"
import { cn } from "../ui/lib/utils"
import { useFlowStore } from "../state/store"
import type { Round } from "../types/flow"
import { JudgeGradeDialog } from "../dialogs/JudgeGradeDialog"
import { MAX_TOTAL, judgeDisplayName, normalizeJudgeScores, totalJudgeLabel, totalJudgeScore } from "../round/judge-rubric"

export function GradeJudgeButton({
  round,
  judgeKey,
  compact = false,
}: {
  round: Round
  judgeKey: string
  /** Icon-only until graded, matching the speech grade button. */
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const grade = useFlowStore((s) => s.rounds.find((r) => r.id === round.id)?.judgeGrades?.[judgeKey])
  const scores = grade ? normalizeJudgeScores(grade.scores) : null
  const total = scores ? totalJudgeScore(scores) : null
  const label = judgeDisplayName(judgeKey)
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setOpen(true)
            }}
            aria-label={`Grade judge ${label}`}
            className={cn(
              "flex shrink-0 items-center gap-1 rounded-[var(--border-radius)] px-1 py-0.5 text-[11px] font-semibold tabular-nums hover:bg-[var(--background-indent)]",
              total === null ? "text-muted-foreground" : "text-primary",
            )}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {total !== null && (
              <span>
                {compact ? `${total}/${MAX_TOTAL}` : `${total}/${MAX_TOTAL} · ${totalJudgeLabel(total)}`}
              </span>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent>
          <p>
            {total === null
              ? `Grade judge ${label}`
              : `${label} graded ${total}/${MAX_TOTAL} — ${totalJudgeLabel(total)} — edit`}
          </p>
        </TooltipContent>
      </Tooltip>
      {open && (
        <JudgeGradeDialog round={round} judgeKey={judgeKey} judgeLabel={label} open onOpenChange={setOpen} />
      )}
    </>
  )
}
