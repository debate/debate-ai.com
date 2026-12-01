/**
 * @fileoverview Decider's second opinion on a finished Practice vs AI round,
 * wired into `/api/vsbot/judge` through `createPracticeVsAiBackend`'s
 * `decider` option.
 *
 * The request and the comparison with the scorecard live in the package
 * (`@debate-ai/practice-vs-ai`'s `decider-judge.ts`). This half sends it
 * through `decide()` and applies the thresholds: the winner is only called
 * when it reaches {@link DECIDER_THRESHOLDS.practiceWinner}, the user's
 * performance level is only named when it reaches
 * {@link DECIDER_THRESHOLDS.practicePerformance}. Any Decider failure answers
 * `null`, and the judge response is the one it always was.
 * @module lib/practice-vs-ai/decider
 */

import {
  PERFORMANCE_LEVELS,
  buildPracticeDeciderRequest,
  type DebateMessage,
  type DeciderReading,
} from "@debate-ai/practice-vs-ai"
import { DECIDER_THRESHOLDS, choiceDistribution, decide, routeByThreshold, type DecideOptions } from "@/lib/ai/decider"

type DecideTuning = Pick<DecideOptions, "apiKey" | "fetch" | "sleep" | "baseDelayMs" | "maxAttempts" | "timeoutMs" | "signal">

/**
 * The judge response waits on this, so it gets a shorter leash than a
 * background call: the primary model, then the flash model.
 */
const JUDGE_TUNING: DecideTuning = { maxAttempts: 2, timeoutMs: 12_000 }

export async function judgePracticeDebateWithDecider(
  history: DebateMessage[],
  tuning: DecideTuning = JUDGE_TUNING,
): Promise<DeciderReading | null> {
  const request = buildPracticeDeciderRequest(history)
  if (!request) return null

  const result = await decide({ ...tuning, state: request.state, questions: request.questions })
  if (!result.ok) {
    // No key is the normal state of a deployment that hasn't enabled Decider.
    if (result.error.kind !== "no-key") console.warn("[practice-vs-ai] decider unavailable:", result.error.message)
    return null
  }

  const { answers } = result.response
  const winners = choiceDistribution(answers.winner, ["user", "bot"])
  if (!winners) return null
  const winnerRoute = routeByThreshold(winners, DECIDER_THRESHOLDS.practiceWinner)

  const levelKeys = PERFORMANCE_LEVELS.map((_, index) => String(index))
  const levels = answers.performance?.type === "score" ? answers.performance.probabilities : undefined
  const levelDistribution = levels
    ? (() => {
        const raw = levelKeys.map((key) => levels[key] ?? 0)
        const total = raw.reduce((sum, p) => sum + p, 0)
        return total > 0 ? Object.fromEntries(levelKeys.map((key, i) => [key, raw[i] / total])) : null
      })()
    : null
  const performanceRoute = routeByThreshold(levelDistribution, DECIDER_THRESHOLDS.practicePerformance)

  return {
    model: result.model,
    fellBack: result.fellBack,
    userWinProbability: winners.user,
    route: winnerRoute.route,
    winner: winnerRoute.route === "decider" && winnerRoute.top ? (winnerRoute.top.key as "user" | "bot") : null,
    topProbability: winnerRoute.top?.probability ?? 0,
    threshold: winnerRoute.threshold,
    performance:
      performanceRoute.route === "decider" && performanceRoute.top
        ? {
            level: PERFORMANCE_LEVELS[Number(performanceRoute.top.key)],
            probability: performanceRoute.top.probability,
          }
        : null,
  }
}
