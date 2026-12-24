/**
 * @fileoverview The three-category judge rubric debaters use to grade each
 * judge on a round (`dialogs/JudgeGradeDialog.tsx`). Each category asks a
 * different question — followed the round? ballot followed those arguments?
 * reason for decision clear and useful? — and is scored 1–5 on its own, for
 * 15 points per judge. Pure data and helpers, no React.
 *
 * Grades persist on the round as `Round.judgeGrades`, keyed by the judge
 * string stored on `Round.judges` (an email or a name).
 *
 * Scores stay whole numbers 1–5. The speech scorecard (`round/speech-rubric.ts`)
 * uses tenths and a /20 total; this card does not share that clamp or those
 * bands.
 *
 * @module round/judge-rubric
 */

export const SCORE_MIN = 1
export const SCORE_MAX = 5
export const DEFAULT_SCORE = 3

export const SCORE_LABELS: Record<number, string> = {
  1: "Deficient",
  2: "Weak",
  3: "Competent",
  4: "Strong",
  5: "Exceptional",
}

/** Clamp to an integer 1–5; anything non-numeric becomes the default. */
export function clampScore(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_SCORE
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(n)))
}

/** The three rubric dimensions, in display order. */
export const JUDGE_CATEGORY_IDS = ["flowing", "decision", "feedback"] as const

export type JudgeCategoryId = (typeof JUDGE_CATEGORY_IDS)[number]

/** One score per category, each an integer 1–5. */
export type JudgeScores = Record<JudgeCategoryId, number>

/** A saved grade for one judge on one round. */
export interface JudgeGrade {
  scores: JudgeScores
  notes?: string
  /** Epoch ms of the last edit. */
  updatedAt: number
}

export interface JudgeCategory {
  id: JudgeCategoryId
  title: string
  /** Short radar spoke label. */
  short: string
  question: string
  grades: string
  excludes: string
  tip: string
  five: string
  three: string
  example5: string
  example3: string
}

export const MAX_TOTAL = JUDGE_CATEGORY_IDS.length * SCORE_MAX

export const JUDGE_CATEGORIES: readonly JudgeCategory[] = [
  {
    id: "flowing",
    title: "Flowing",
    short: "Flowing",
    question: "Could a debater tell the judge followed the round?",
    grades: "Catching the arguments that were made, including drops and new arguments.",
    excludes: "Whether the ballot was right, or whether the reason for decision was useful.",
    tip: "Grades whether the judge tracked the round—not the vote or the write-up.",
    five: "The flow shows the arguments that were actually made, including drops, late turns, and new arguments that appeared in rebuttals.",
    three: "The main contentions are there, but some responses, drops, or new arguments are missing or mixed up.",
    example5: "The judge's notes mark their politics DA dropped in the 2AC, catch the new theory shell in the 1AR, and keep the aff's case turns on the right rows.",
    example3: "The judge can name both cases, but treats a dropped disadvantage as still live and misses a new kritik that first showed up in the block.",
  },
  {
    id: "decision",
    title: "Decision",
    short: "Decision",
    question: "Did the ballot follow those arguments?",
    grades: "A reason for decision that weighs what actually happened in the round.",
    excludes: "How completely the judge flowed, and how clearly the reason for decision was written.",
    tip: "Grades whether the vote follows the round—not a stock preference or an argument nobody made.",
    five: "The ballot follows the flowed arguments: drops stay dropped, new arguments are weighed as they were made, and the reason for decision names those issues.",
    three: "The vote is in the neighborhood of the round, but the reason leans on a stock preference or an argument that was barely in the debate.",
    example5: "“Neg dropped the case turn, so the aff wins on the remaining case offense. Their late theory shell was answered and is not a voter.”",
    example3: "“I always vote for the team that talks about education.” The round was about a dropped disadvantage, which the ballot never mentions.",
  },
  {
    id: "feedback",
    title: "Feedback",
    short: "Feedback",
    question: "Was the reason for decision clear and useful?",
    grades: "Whether the debaters could tell why they won or lost, and what to change next time.",
    excludes: "Whether the judge flowed every argument, or voted the way you wanted.",
    tip: "Grades the usefulness of the reason for decision—not whether you agree with the ballot.",
    five: "The reason for decision names the voting issues, says why they decided the round, and gives each side one concrete thing to change next time.",
    three: "The winner is named and a reason is given, but the debaters still have to guess which arguments decided it or what to do differently.",
    example5: "“You lost because the politics DA was dropped and the case turn wasn't extended. Next time, answer the turn in the block and extend the drop in the 2NR.”",
    example3: "“Good debate. Neg wins on better clash.” Neither team can tell which arguments mattered or what to change.",
  },
]

/** Every category at the neutral "Competent" score. */
export function defaultJudgeScores(): JudgeScores {
  return Object.fromEntries(JUDGE_CATEGORY_IDS.map((id) => [id, DEFAULT_SCORE])) as JudgeScores
}

/**
 * Repairs scores read from storage or a synced round: missing or invalid
 * categories fall back to the default so the dialog never renders `NaN`.
 */
export function normalizeJudgeScores(raw: Partial<Record<string, unknown>> | null | undefined): JudgeScores {
  const scores = defaultJudgeScores()
  if (!raw) return scores
  for (const id of JUDGE_CATEGORY_IDS) {
    if (id in raw) scores[id] = clampScore(raw[id])
  }
  return scores
}

/** Sum of the three scores, 3–15. */
export function totalJudgeScore(scores: JudgeScores): number {
  return JUDGE_CATEGORY_IDS.reduce((sum, id) => sum + scores[id], 0)
}

/**
 * Label for a total out of 15. All-3s (9) is Competent. Cutoffs stay the
 * original /15 bands; the speech scorecard's /20 bands are separate.
 */
export function totalJudgeLabel(total: number): string {
  if (total >= 14) return "Exceptional"
  if (total >= 11) return "Strong"
  if (total >= 8) return "Competent"
  if (total >= 5) return "Weak"
  return "Deficient"
}

/** One radar spoke per category; `score` is 1–5. */
export interface JudgeRadarPoint {
  id: JudgeCategoryId
  label: string
  score: number
}

export function judgeRadarPoints(scores: JudgeScores): JudgeRadarPoint[] {
  return JUDGE_CATEGORIES.map((c) => ({ id: c.id, label: c.short, score: scores[c.id] }))
}

/** Judges listed on a round, blanks removed, in invite order. */
export function listedJudges(judges: readonly string[] | null | undefined): string[] {
  return (judges ?? []).map((j) => j.trim()).filter(Boolean)
}

/** Display name for a stored judge (email local-part, or the name as typed). */
export function judgeDisplayName(judge: string): string {
  const trimmed = judge.trim()
  return trimmed.split("@")[0] || trimmed
}

/** Plain-text scorecard for the clipboard. */
export function judgeScorecardText(judgeLabel: string, scores: JudgeScores, notes?: string): string {
  const total = totalJudgeScore(scores)
  const lines = [
    `Debate Judge Rubric — ${judgeLabel}`,
    `Total: ${total}/${MAX_TOTAL} — ${totalJudgeLabel(total)}`,
    "",
    ...JUDGE_CATEGORIES.map((c) => `${c.title}: ${scores[c.id]}/5 — ${SCORE_LABELS[scores[c.id]]}`),
  ]
  const trimmed = notes?.trim()
  if (trimmed) lines.push("", `Notes: ${trimmed}`)
  return lines.join("\n")
}
