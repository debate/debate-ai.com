/**
 * @fileoverview Decider's second opinion on the watch page's Alternatives
 * view: which of the alternative responses to a speech is most likely to win.
 *
 * The Alternatives run (see `speech-outcomes.ts`) has Claude draft the
 * alternatives and guess a ballot for each. Claude is both author and judge
 * there, so each run is also offered to Perplexity's Decider, a decision model
 * that answers typed questions with probabilities. One request asks it
 *
 *   - `best_redo` (choice): which alternative gives the speaker's side the best
 *     chance of winning, and
 *   - `aff_wins_*` (noul, one per version): whether the affirmative wins the
 *     round if that version of the speech had been given,
 *
 * and the result is shown next to the existing AFF WIN CHANCE numbers.
 *
 * This module is the pure half, shared by the client and the app's
 * `/api/speech-decider` route: the payload's shape and validation, and the
 * request Decider is sent. The route holds the API key and the threshold
 * routing; nothing here touches the network.
 * @module lib/speech-decider
 */

import type { RoundSpeech } from "./round-speeches";
import {
  JUDGE_LENSES,
  MAX_ALTERNATIVES,
  MIN_ALTERNATIVES,
  judgeLabel,
  normalizePanel,
  type AlternativeResponse,
  type JudgeLens,
  type RoundContext,
  type SpeechOutcomeSimulation,
} from "./speech-outcomes";

/** What the client sends: the run's alternatives and the speech they replace. */
export interface DeciderRedoInput {
  /** The side that gave the speech; a cross-ex or non-speech is measured for the affirmative. */
  side: "aff" | "neg";
  round?: RoundContext;
  speechLabel: string;
  /** The speech as it was given: its summary, analysis or transcript, clipped. */
  speechExcerpt: string;
  /** The speeches just before it, clipped, oldest first. */
  earlier: string[];
  /** How the speech as given positioned its side, per the simulation. */
  actualAssessment: string;
  alternatives: Array<Pick<AlternativeResponse, "title" | "approach" | "outline" | "tradeoff">>;
  /** The judge kinds the reader picked. */
  panel: JudgeLens[];
}

/** Decider's read on a run, as the watch page shows it. */
export interface DeciderRedoJudgement {
  /** The model that answered, and whether that was the flash fallback. */
  model: string;
  fellBack: boolean;
  /** The side the pick is for. */
  side: "aff" | "neg";
  /** For each alternative, its probability of being the best, 0-1, summing to 1. */
  pick: number[];
  /** The affirmative's chance of winning if the speech had gone that way, 0-1; `null` when unanswered. */
  affWin: { actual: number | null; alternatives: Array<number | null> };
  /**
   * `decider` when the top pick cleared the threshold and the page marks it;
   * `default` when it did not, and the existing "Strongest" pick stands.
   */
  route: "decider" | "default";
  /** The alternative Decider picked, only when `route` is `decider`. */
  pickIndex: number | null;
  /** The most likely alternative's probability, whichever the route. */
  topProbability: number;
  threshold: number;
}

/** What the route answers: a judgement, or the reason there is none. */
export type DeciderRedoReply = { available: true; judgement: DeciderRedoJudgement } | { available: false; reason: string };

const EXCERPT_CHARS = 5000;
const EARLIER_CHARS = 1000;
const TEXT_CHARS = 600;
const MAX_OUTLINE = 8;

function clip(text: string, limit: number): string {
  const trimmed = text.trim();
  return trimmed.length > limit ? `${trimmed.slice(0, limit).trimEnd()} ...[cut]` : trimmed;
}

function digest(speech: RoundSpeech): string {
  return speech.parts.summary ?? speech.parts.analysis ?? speech.parts.transcript ?? "";
}

/**
 * Builds the payload for one run. Returns `null` when there are fewer than two
 * alternatives, since there is nothing to choose between.
 */
export function buildDeciderRedoInput(args: {
  speeches: RoundSpeech[];
  index: number;
  round?: RoundContext;
  simulation: SpeechOutcomeSimulation;
  panel: readonly string[];
}): DeciderRedoInput | null {
  const { speeches, index, simulation } = args;
  const speech = speeches[index];
  if (!speech || simulation.alternatives.length < MIN_ALTERNATIVES) return null;
  return {
    side: speech.side === "neg" ? "neg" : "aff",
    round: args.round,
    speechLabel: speech.label,
    speechExcerpt: clip(digest(speech), EXCERPT_CHARS),
    earlier: speeches
      .slice(Math.max(0, index - 2), index)
      .map((other) => `${other.heading}: ${clip(digest(other), EARLIER_CHARS)}`),
    actualAssessment: simulation.actual.assessment,
    alternatives: simulation.alternatives.map(({ title, approach, outline, tradeoff }) => ({
      title,
      approach,
      outline,
      tradeoff,
    })),
    panel: normalizePanel(args.panel),
  };
}

function text(value: unknown, limit: number): string | null {
  return typeof value === "string" ? clip(value, limit) : null;
}

/**
 * Reads an untrusted body as a {@link DeciderRedoInput}, trimming every field
 * to a safe length. `null` when it is not usable.
 */
export function parseDeciderRedoInput(raw: unknown): DeciderRedoInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const body = raw as Record<string, unknown>;
  const alternativesRaw = Array.isArray(body.alternatives) ? body.alternatives : [];
  if (alternativesRaw.length < MIN_ALTERNATIVES || alternativesRaw.length > MAX_ALTERNATIVES) return null;
  const alternatives: DeciderRedoInput["alternatives"] = [];
  for (const entry of alternativesRaw) {
    if (typeof entry !== "object" || entry === null) return null;
    const item = entry as Record<string, unknown>;
    const title = text(item.title, TEXT_CHARS);
    const approach = text(item.approach, TEXT_CHARS);
    if (!title || !approach) return null;
    alternatives.push({
      title,
      approach,
      outline: Array.isArray(item.outline)
        ? item.outline
            .filter((line): line is string => typeof line === "string")
            .slice(0, MAX_OUTLINE)
            .map((line) => clip(line, TEXT_CHARS))
        : [],
      tradeoff: text(item.tradeoff, TEXT_CHARS) ?? "",
    });
  }
  const roundRaw = typeof body.round === "object" && body.round !== null ? (body.round as Record<string, unknown>) : null;
  const round: RoundContext | undefined = roundRaw
    ? {
        format: text(roundRaw.format, 60) ?? undefined,
        tournament: text(roundRaw.tournament, 160),
        roundLevel: text(roundRaw.roundLevel, 60),
        aff: text(roundRaw.aff, 160),
        neg: text(roundRaw.neg, 160),
        decision: text(roundRaw.decision, 80),
      }
    : undefined;
  return {
    side: body.side === "neg" ? "neg" : "aff",
    round,
    speechLabel: text(body.speechLabel, 120) ?? "Speech",
    speechExcerpt: text(body.speechExcerpt, EXCERPT_CHARS) ?? "",
    earlier: Array.isArray(body.earlier)
      ? body.earlier
          .filter((line): line is string => typeof line === "string")
          .slice(-2)
          .map((line) => clip(line, EARLIER_CHARS + 120))
      : [],
    actualAssessment: text(body.actualAssessment, TEXT_CHARS * 2) ?? "",
    alternatives,
    panel: normalizePanel(Array.isArray(body.panel) ? body.panel.filter((id): id is string => typeof id === "string") : []),
  };
}

/** The choice option keys, in alternative order. */
export function altKeys(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `alt_${i + 1}`);
}

/** The two question types a run asks, in the shape Decider's API takes. */
export type DeciderRedoQuestion =
  | { type: "noul"; instructions: string; criteria: { true: string; false: string } }
  | { type: "choice"; instructions: string; criteria: Record<string, string> };

/** The Decider request for a run: the `state` and the typed `questions`. */
export function buildDeciderRedoRequest(input: DeciderRedoInput): {
  state: Record<string, unknown>;
  questions: Record<string, DeciderRedoQuestion>;
} {
  const keys = altKeys(input.alternatives.length);
  const speaker = input.side === "neg" ? "the negative" : "the affirmative";
  const judges = input.panel.map((id) => {
    const lens = JUDGE_LENSES.find((option) => option.id === id);
    return `${judgeLabel(id)}: ${lens?.description ?? ""}`;
  });

  const state = {
    task:
      "A recorded debate round. One speech is being re-imagined: the speech as it was given and several " +
      "alternative responses the speaker could have given instead. The later speeches are assumed to adapt " +
      "sensibly to whichever version is given.",
    round: {
      format: input.round?.format ?? null,
      tournament: input.round?.tournament ?? null,
      level: input.round?.roundLevel ?? null,
      affirmative: input.round?.aff ?? null,
      negative: input.round?.neg ?? null,
      recorded_decision: input.round?.decision ?? null,
    },
    judges,
    speaker_side: input.side,
    earlier_speeches: input.earlier,
    speech: input.speechLabel,
    speech_as_given: { transcript_or_summary: input.speechExcerpt, assessment: input.actualAssessment },
    alternatives: Object.fromEntries(
      input.alternatives.map((alternative, i) => [
        keys[i],
        { title: alternative.title, strategy: alternative.approach, outline: alternative.outline, tradeoff: alternative.tradeoff },
      ]),
    ),
  };

  const questions: Record<string, DeciderRedoQuestion> = {
    best_redo: {
      type: "choice",
      instructions:
        `Which alternative is most likely to win the round for ${speaker}, in front of the judges listed in state, ` +
        "if it replaced the speech as given?",
      criteria: Object.fromEntries(
        input.alternatives.map((alternative, i) => [keys[i], `${alternative.title} (${alternative.approach})`]),
      ),
    },
    aff_wins_as_given: {
      type: "noul",
      instructions: "If the speech is given as it was (speech_as_given), does the affirmative win the round?",
      criteria: { true: "The affirmative wins the round.", false: "The negative wins the round." },
    },
  };
  keys.forEach((key, i) => {
    questions[`aff_wins_${key}`] = {
      type: "noul",
      instructions: `If the speech is replaced by alternatives.${key} ("${input.alternatives[i].title}"), does the affirmative win the round?`,
      criteria: { true: "The affirmative wins the round.", false: "The negative wins the round." },
    };
  });
  return { state, questions };
}
