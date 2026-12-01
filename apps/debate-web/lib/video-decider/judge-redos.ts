/**
 * @fileoverview Asks Decider which alternative to a speech is most likely to
 * win, for the watch page's Alternatives view (`/api/speech-decider`).
 *
 * The request and the payload rules are in `@debate-ai/videos`'
 * `speech-decider.ts`; this half runs them through `decide()` and applies the
 * threshold: Decider's pick is only marked when its top probability reaches
 * {@link DECIDER_THRESHOLDS.rebuttalPick}, and otherwise the page keeps the
 * existing "Strongest" pick. A Decider failure is `available: false`, and the
 * page keeps its existing numbers.
 * @module lib/video-decider/judge-redos
 */

import {
  DECIDER_THRESHOLDS,
  choiceDistribution,
  decide,
  noulProbability,
  routeByThreshold,
  type DecideOptions,
} from "@/lib/ai/decider"
import {
  altKeys,
  buildDeciderRedoRequest,
  type DeciderRedoInput,
  type DeciderRedoReply,
} from "@debate-ai/videos/src/lib/speech-decider"

type DecideTuning = Pick<DecideOptions, "apiKey" | "fetch" | "sleep" | "baseDelayMs" | "maxAttempts" | "signal">

export async function judgeRedoAlternatives(
  input: DeciderRedoInput,
  tuning: DecideTuning = {},
): Promise<DeciderRedoReply> {
  const { state, questions } = buildDeciderRedoRequest(input)
  const result = await decide({ ...tuning, state, questions })
  if (!result.ok) return { available: false, reason: result.error.message }

  const { answers } = result.response
  const keys = altKeys(input.alternatives.length)
  const distribution = choiceDistribution(answers.best_redo, keys)
  if (!distribution) return { available: false, reason: "Decider did not rank the alternatives." }

  const threshold = DECIDER_THRESHOLDS.rebuttalPick
  const routed = routeByThreshold(distribution, threshold)
  const pickIndex = routed.route === "decider" && routed.top ? keys.indexOf(routed.top.key) : -1
  return {
    available: true,
    judgement: {
      model: result.model,
      fellBack: result.fellBack,
      side: input.side,
      pick: keys.map((key) => distribution[key]),
      affWin: {
        actual: noulProbability(answers.aff_wins_as_given),
        alternatives: keys.map((key) => noulProbability(answers[`aff_wins_${key}`])),
      },
      route: pickIndex >= 0 ? "decider" : "default",
      pickIndex: pickIndex >= 0 ? pickIndex : null,
      topProbability: routed.top?.probability ?? 0,
      threshold,
    },
  }
}
