/**
 * @fileoverview Decider's second opinion on a finished practice round.
 *
 * The round is scored by a chat model (`judgeDebate`), which both writes the
 * scorecard and picks the winner. Perplexity's Decider is a decision model
 * that answers typed questions with probabilities, so after the round it is
 * asked, from the transcript alone:
 *
 *   - `winner` (choice, `user` | `bot`): who made the stronger case, and
 *   - `performance` (score): how the user's own debating rates, from
 *     {@link PERFORMANCE_LEVELS}.
 *
 * Decider is not calibrated, so it never replaces the scorecard. Its winner
 * is only called when it clears a threshold, and is then compared with the
 * scorecard's ({@link reviewDeciderReading}): agreement confirms it, a
 * confident disagreement flags the round for a human look, and anything below
 * the threshold leaves the scorecard standing alone. The result and the
 * rewards still come from the scorecard.
 *
 * This file is pure — the request and the comparison. The host supplies the
 * {@link DeciderJudge} that sends it (debate-ai.com's `lib/ai/decider.ts`
 * holds the API key, the retry and the thresholds).
 * @module backend/decider-judge
 */

import type { DebateMessage, DebateResultStatus, DeciderOpinion, DeciderReading } from "./types";

/** Asks Decider about a finished round. Resolves `null` when it could not answer. */
export type DeciderJudge = (history: DebateMessage[]) => Promise<DeciderReading | null>;

/** The ordered levels of the `performance` score question. */
export const PERFORMANCE_LEVELS = ["Needs work", "Developing", "Solid", "Strong", "Excellent"] as const;

const MESSAGE_CHARS = 1500;
const TRANSCRIPT_CHARS = 24_000;

/** The two question shapes the request uses. */
export type PracticeDeciderQuestion =
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  | { type: "score"; instructions: string; criteria: string[] };

export interface PracticeDeciderRequest {
  state: Record<string, unknown>;
  questions: { winner: PracticeDeciderQuestion; performance: PracticeDeciderQuestion };
}

function clip(text: string, limit: number): string {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit).trimEnd()} ...[cut]` : trimmed;
}

/**
 * The Decider request for a transcript, or `null` when the user said nothing
 * to judge. The transcript is clipped, keeping its start and its end.
 */
export function buildPracticeDeciderRequest(history: readonly DebateMessage[]): PracticeDeciderRequest | null {
  const lines = history
    .filter((message) => message.text?.trim() && message.sender !== "Judge")
    .map((message) => ({
      speaker: message.sender === "User" ? "user" : "opponent",
      phase: message.phase ?? null,
      text: clip(message.text, MESSAGE_CHARS),
    }));
  if (!lines.some((line) => line.speaker === "user")) return null;

  let transcript = lines;
  let size = lines.reduce((sum, line) => sum + line.text.length, 0);
  if (size > TRANSCRIPT_CHARS) {
    const scale = TRANSCRIPT_CHARS / size;
    transcript = lines.map((line) => ({ ...line, text: clip(line.text, Math.max(200, Math.floor(line.text.length * scale))) }));
    size = transcript.reduce((sum, line) => sum + line.text.length, 0);
  }

  return {
    state: {
      task:
        "A practice debate between a student (user) and an AI opponent: opening statements, cross-examination, " +
        "answers and closing statements.",
      rubric:
        "Judge the arguments only: claims with reasoning and evidence, direct answers to questions, rebuttal of " +
        "what the other side said, and a clear closing. Ignore which side each debater was assigned. Never judge " +
        "the people; the user is often a student.",
      transcript,
    },
    questions: {
      winner: {
        type: "choice",
        instructions: "Who made the stronger case overall in this debate?",
        criteria: {
          user: "The user made the stronger case.",
          bot: "The AI opponent made the stronger case.",
        },
      },
      performance: {
        type: "score",
        instructions: "How strong was the user's own debating (arguments, answers and closing), regardless of who won?",
        criteria: [...PERFORMANCE_LEVELS],
      },
    },
  };
}

/** Compares a reading's winner with the scorecard's result. */
export function reviewDeciderReading(reading: DeciderReading, result: DebateResultStatus): DeciderOpinion {
  if (reading.route !== "decider" || !reading.winner) return { ...reading, review: "uncertain" };
  const scorecard = result === "win" ? "user" : result === "loss" ? "bot" : null;
  return { ...reading, review: reading.winner === scorecard ? "confirmed" : "disputed" };
}
