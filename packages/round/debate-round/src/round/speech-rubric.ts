/**
 * @fileoverview The four-category speech scorecard used to grade a debater's
 * speech from the round sidebar (`dialogs/SpeechGradeDialog.tsx`). Each
 * category asks a different question — followable? researched? reasoned?
 * clashed? — and is scored 1.0–5.0 in tenths on its own, for 20 points per
 * speech. Presentation is not scored; delivery notes go in judge notes.
 * Pure data and helpers, no React.
 *
 * Grades persist on the round as `Round.speechGrades`, keyed by speech name.
 * Older five-category integer grades (`organization` / `analysis` /
 * `presentation`) are mapped on read so a saved /25 card still totals.
 *
 * @module round/speech-rubric
 */

/** The four scorecard dimensions, in display order. */
export const RUBRIC_CATEGORY_IDS = ["structure", "evidence", "reasoning", "clash"] as const

export type RubricCategoryId = (typeof RUBRIC_CATEGORY_IDS)[number]

/** One score per category, each a tenth from 1.0 to 5.0. */
export type RubricScores = Record<RubricCategoryId, number>

/** A saved grade for one speech. */
export interface SpeechGrade {
  scores: RubricScores
  notes?: string
  /** Epoch ms of the last edit. */
  updatedAt: number
}

/** One whole-number rung on a category's 1–5 scale. */
export interface RubricLevel {
  score: 1 | 2 | 3 | 4 | 5
  label: string
  detail: string
}

export interface RubricCategory {
  id: RubricCategoryId
  title: string
  /** Short radar spoke label. */
  short: string
  question: string
  covers: string
  tip: string
  levels: readonly RubricLevel[]
}

export const SCORE_MIN = 1
export const SCORE_MAX = 5
export const SCORE_STEP = 0.1
export const DEFAULT_SCORE = 3
export const MAX_TOTAL = RUBRIC_CATEGORY_IDS.length * SCORE_MAX

/** Legacy keys from the five-category /25 rubric, used only when reading. */
const LEGACY_SCORE_KEYS: Partial<Record<RubricCategoryId, string>> = {
  structure: "organization",
  reasoning: "analysis",
}

export const RUBRIC_CATEGORIES: readonly RubricCategory[] = [
  {
    id: "structure",
    title: "Structure & Flowability",
    short: "Structure",
    question: "Could a judge easily follow and flow the speech?",
    covers:
      "Signposting, argument order, matching the speaker's roadmap, labeling, tying each argument to a framework or voting issue, and time use.",
    tip: "Grades whether a judge can follow and flow the speech—not whether the arguments are true.",
    levels: [
      { score: 1, label: "Lost", detail: "No discernible structure." },
      {
        score: 2,
        label: "Hard to follow",
        detail: "Some labeling, but skips around, drops the roadmap, or runs out of time on key points.",
      },
      { score: 3, label: "Competent", detail: "Mostly clear, occasional unlabeled jumps." },
      { score: 4, label: "Easy to flow", detail: "Clear signposts, logical order, balanced time." },
      {
        score: 5,
        label: "Effortless",
        detail: "Every argument labeled, ordered by importance, and tied to the ballot.",
      },
    ],
  },
  {
    id: "evidence",
    title: "Evidence & Research",
    short: "Evidence",
    question: "How strong, relevant, and responsibly used was the research?",
    covers:
      "Source quality, recency, qualifications, whether each card supports its claim, and honest citation.",
    tip: "Grades the research itself and its responsible use—not the warrant the speaker builds from it.",
    levels: [
      { score: 1, label: "Weak", detail: "Little or no evidence, or misrepresented." },
      { score: 2, label: "Thin", detail: "Vague, dated, or loosely related." },
      { score: 3, label: "Competent", detail: "Relevant and accurately cited, uneven quality." },
      { score: 4, label: "Strong", detail: "Credible, specific, clearly matched to claims." },
      {
        score: 5,
        label: "Excellent",
        detail: "Authoritative, current, precisely cited, and compared to opposing evidence.",
      },
    ],
  },
  {
    id: "reasoning",
    title: "Reasoning & Impact",
    short: "Reasoning",
    question: "Did the speaker explain why the argument is true and why it matters?",
    covers:
      "Warrants, mechanisms, and impact magnitude, probability, and timeframe. Reading a card aloud is not analysis.",
    tip: "Grades the logical chain from claim to warrant to impact—not the citation quality or clash.",
    levels: [
      { score: 1, label: "Assertion only", detail: "Assertion only." },
      {
        score: 2,
        label: "Surface level",
        detail: "Reads cards without explaining how they prove the claim.",
      },
      { score: 3, label: "Competent", detail: "Main warrants explained, impacts underdeveloped." },
      { score: 4, label: "Insightful", detail: "Clear causal logic and weighed impacts." },
      {
        score: 5,
        label: "Compelling",
        detail: "Original, airtight reasoning and why it matters in the round.",
      },
    ],
  },
  {
    id: "clash",
    title: "Clash & Strategy",
    short: "Clash",
    question: "Did the speaker engage the actual debate and identify what decides it?",
    covers: "Refutation, rebuilding, cross-application, collapsing, weighing, and a clear reason to vote.",
    tip: "Grades interaction and decision-making: what the speaker answers, compares, prioritizes, and collapses to.",
    levels: [
      { score: 1, label: "Disengaged", detail: "Disengaged." },
      { score: 2, label: "Reactive", detail: "Reactive." },
      {
        score: 3,
        label: "Competent",
        detail: "Answers major arguments but does not prioritize or weigh.",
      },
      {
        score: 4,
        label: "Strategic",
        detail: "Answers key arguments, chooses the best issues, and weighs them.",
      },
      {
        score: 5,
        label: "Decisive",
        detail: "Frames the round, wins the key clash, and gives an explicit ballot story.",
      },
    ],
  },
]

export const PRESENTATION_NOTE =
  "Presentation is not scored. Delivery, pacing, and clarity go in judge notes. Anything that hurt comprehension folds into Structure & Flowability."

export const JUDGE_NOTES_PROMPT =
  "Name one strength, one weakness, and the single change that would most improve the next speech."

export const SCORE_BANDS_NOTE =
  "4.0–7.9 Needs work · 8.0–11.9 Developing · 12.0–15.9 Competent · 16.0–18.9 Strong · 19.0–20.0 Outstanding"

/** Every category at the neutral 3.0 Competent score (12.0/20). */
export function defaultScores(): RubricScores {
  return Object.fromEntries(RUBRIC_CATEGORY_IDS.map((id) => [id, DEFAULT_SCORE])) as RubricScores
}

/** Round to a tenth so 4.1 + 0.1 stays 4.2 instead of 4.199999999. */
export function roundTenth(value: number): number {
  return Number((Math.round(value * 10) / 10).toFixed(1))
}

/** Clamp to a tenth from 1.0 to 5.0; anything non-numeric becomes the default. */
export function clampScore(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return DEFAULT_SCORE
  return Math.min(SCORE_MAX, Math.max(SCORE_MIN, roundTenth(n)))
}

/**
 * True for a speech category score cloud save may store: a finite tenth from
 * 1.0 to 5.0. Integers 1–5 from the previous rubric still pass.
 */
export function isValidSpeechScore(value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false
  if (value < SCORE_MIN || value > SCORE_MAX) return false
  return Math.abs(value * 10 - Math.round(value * 10)) < 1e-6
}

function rawCategoryValue(
  raw: Partial<Record<string, unknown>>,
  id: RubricCategoryId,
): unknown {
  if (id in raw) return raw[id]
  const legacy = LEGACY_SCORE_KEYS[id]
  if (legacy && legacy in raw) return raw[legacy]
  return undefined
}

/**
 * Repairs scores read from storage or a synced round: missing or invalid
 * categories fall back to the default so the dialog never renders `NaN`.
 * A five-category grade maps `organization` → Structure and `analysis` →
 * Reasoning; Presentation is dropped.
 */
export function normalizeScores(raw: Partial<Record<string, unknown>> | null | undefined): RubricScores {
  const scores = defaultScores()
  if (!raw) return scores
  for (const id of RUBRIC_CATEGORY_IDS) {
    const value = rawCategoryValue(raw, id)
    if (value !== undefined) scores[id] = clampScore(value)
  }
  return scores
}

/** Sum of the four scores, 4.0–20.0. */
export function totalScore(scores: RubricScores): number {
  return roundTenth(RUBRIC_CATEGORY_IDS.reduce((sum, id) => sum + scores[id], 0))
}

/**
 * Label for a total out of 20. Bands stay on the written edges: 15.1–15.9 is
 * Competent, 16.0–18.9 is Strong, 19.0–20.0 is Outstanding. A total under 4
 * is Needs work.
 */
export function totalLabel(total: number): string {
  if (total >= 19) return "Outstanding"
  if (total >= 16) return "Strong"
  if (total >= 12) return "Competent"
  if (total >= 8) return "Developing"
  return "Needs work"
}

/** Whole-number rung for a tenth score (3.0–3.9 → 3, 5.0 → 5). */
export function scoreLevel(score: number): 1 | 2 | 3 | 4 | 5 {
  const n = clampScore(score)
  if (n >= SCORE_MAX) return 5
  return Math.min(4, Math.max(1, Math.floor(n))) as 1 | 2 | 3 | 4 | 5
}

/** Category-specific label for a tenth score, using the floor rung. */
export function categoryScoreLabel(category: RubricCategory, score: number): string {
  const rung = scoreLevel(score)
  return category.levels.find((level) => level.score === rung)?.label ?? category.levels[2].label
}

/** One-decimal display for a tenth score or a /20 total. */
export function formatScore(value: number): string {
  return roundTenth(value).toFixed(1)
}

/** One radar spoke per category; `score` is 1.0–5.0. */
export interface RadarPoint {
  id: RubricCategoryId
  label: string
  score: number
}

export function radarPoints(scores: RubricScores): RadarPoint[] {
  return RUBRIC_CATEGORIES.map((c) => ({ id: c.id, label: c.short, score: scores[c.id] }))
}

/** Plain-text scorecard for the clipboard. */
export function scorecardText(speechName: string, scores: RubricScores, notes?: string): string {
  const total = totalScore(scores)
  const lines = [
    `Debate Speech Scorecard — ${speechName}`,
    `Total: ${formatScore(total)}/${MAX_TOTAL} — ${totalLabel(total)}`,
    "",
    ...RUBRIC_CATEGORIES.map(
      (c) => `${c.title}: ${formatScore(scores[c.id])}/5 — ${categoryScoreLabel(c, scores[c.id])}`,
    ),
  ]
  const trimmed = notes?.trim()
  if (trimmed) lines.push("", `Judge notes: ${trimmed}`)
  return lines.join("\n")
}
