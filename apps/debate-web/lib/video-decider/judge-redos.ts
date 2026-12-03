/**
 * @fileoverview Decider scores the watch page's rebuttal redos
 * (`/api/speech-decider`). Claude writes the alternatives; Decider never
 * writes text, it answers typed questions with probabilities that this file
 * thresholds.
 *
 * The request and the payload rules are in `@debate-ai/videos`'
 * `speech-decider.ts`: one request per run, with a `vote_*` (noul) and a
 * `level_*` (score) question per panel judge and version of the speech. Here
 * each judge's answers are read out, and that judge's best alternative is only
 * marked when its chance for the speaker's side reaches
 * {@link DECIDER_THRESHOLDS.rebuttalPick}; otherwise the page keeps the
 * existing "Strongest" pick and says Decider was not sure. A Decider failure
 * is `available: false`, and the page keeps its existing numbers.
 * @module lib/video-decider/judge-redos
 */

import {
  DECIDER_THRESHOLDS,
  decide,
  noulProbability,
  routeByThreshold,
  type DeciderAnswer,
  type DecideOptions,
} from "@/lib/ai/decider"
import {
  AS_GIVEN_KEY,
  RUBRIC_LEVELS,
  altKeys,
  buildDeciderRedoRequest,
  questionKey,
  type DeciderJudgeReading,
  type DeciderRedoInput,
  type DeciderRedoReply,
  type DeciderVersionReading,
} from "@debate-ai/videos/src/lib/speech-decider"

type DecideTuning = Pick<DecideOptions, "apiKey" | "fetch" | "sleep" | "baseDelayMs" | "maxAttempts" | "signal">

/** The probability-weighted rubric level (0-4) of a score answer, or `null`. */
function rubricLevel(answer: DeciderAnswer | undefined): number | null {
  if (answer?.type !== "score") return null
  const probabilities = answer.probabilities
  if (probabilities) {
    let total = 0
    let weighted = 0
    RUBRIC_LEVELS.forEach((_, level) => {
      const p = probabilities[String(level)] ?? 0
      total += p
      weighted += p * level
    })
    if (total > 0) return weighted / total
  }
  return typeof answer.score === "number" && Number.isFinite(answer.score) ? answer.score : null
}

export async function judgeRedoAlternatives(
  input: DeciderRedoInput,
  tuning: DecideTuning = {},
): Promise<DeciderRedoReply> {
  const { state, questions } = buildDeciderRedoRequest(input)
  const result = await decide({ ...tuning, state, questions })
  if (!result.ok) return { available: false, reason: result.error.message }

  const { answers } = result.response
  const keys = altKeys(input.alternatives.length)
  const threshold = DECIDER_THRESHOLDS.rebuttalPick
  const speakerIsAff = input.side === "aff"

  const read = (judge: DeciderJudgeReading["judge"], key: string): DeciderVersionReading => ({
    affVote: noulProbability(answers[questionKey("vote", judge, key)]),
    level: rubricLevel(answers[questionKey("level", judge, key)]),
  })

  const judges: DeciderJudgeReading[] = input.panel.map((judge) => {
    const asGiven = read(judge, AS_GIVEN_KEY)
    const alternatives = keys.map((key) => read(judge, key))
    const speakerChances: Record<string, number> = {}
    alternatives.forEach(({ affVote }, i) => {
      if (affVote !== null) speakerChances[keys[i]] = speakerIsAff ? affVote : 1 - affVote
    })
    const routed = routeByThreshold(speakerChances, threshold)
    const pickIndex = routed.route === "decider" && routed.top ? keys.indexOf(routed.top.key) : -1
    return {
      judge,
      asGiven,
      alternatives,
      route: pickIndex >= 0 ? "decider" : "default",
      pickIndex: pickIndex >= 0 ? pickIndex : null,
      topProbability: routed.top?.probability ?? 0,
    }
  })

  const answered = judges.some(({ asGiven, alternatives }) =>
    [asGiven, ...alternatives].some((version) => version.affVote !== null),
  )
  if (!answered) return { available: false, reason: "Decider did not score the alternatives." }

  return {
    available: true,
    judgement: {
      model: result.model,
      fellBack: result.fellBack,
      side: input.side,
      judges,
      threshold,
      disagreementGap: DECIDER_THRESHOLDS.rebuttalDisagreement,
    },
  }
}
