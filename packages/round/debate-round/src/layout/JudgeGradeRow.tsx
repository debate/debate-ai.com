/**
 * @fileoverview One judge on a Fiat round: name, the three saved scores once
 * graded, and the button that opens the rubric. Reads the live round from
 * the store so a grade saved in the modal shows without closing History.
 */

"use client"

import { useFlowStore } from "../state/store"
import type { Round } from "../types/flow"
import { GradeJudgeButton } from "./GradeJudgeButton"
import { JUDGE_CATEGORIES, judgeDisplayName, normalizeJudgeScores } from "../round/judge-rubric"

export function JudgeGradeRow({ round, judgeKey }: { round: Round; judgeKey: string }) {
  const live = useFlowStore((s) => s.rounds.find((r) => r.id === round.id)) ?? round
  const grade = live.judgeGrades?.[judgeKey]
  const scores = grade ? normalizeJudgeScores(grade.scores) : null
  return (
    <div className="flex min-w-0 items-start gap-1">
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium">{judgeDisplayName(judgeKey)}</div>
        {scores && (
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {JUDGE_CATEGORIES.map((c) => `${c.short} ${scores[c.id]}`).join(" · ")}
          </p>
        )}
      </div>
      <GradeJudgeButton round={live} judgeKey={judgeKey} />
    </div>
  )
}
