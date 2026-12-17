/**
 * @fileoverview Decider scores the Alternatives view's rebuttal redos.
 *
 * The split: Claude writes the alternatives and guesses a ballot for each (see
 * `speech-outcomes.ts`); Perplexity's Decider never writes text, it only
 * answers typed questions with probabilities that code can threshold. For each
 * judge on the panel and each version of the speech (as given, and every
 * alternative), one request carries two named questions:
 *
 *   - `vote_<judge>_<version>` (noul): would this judge vote for the
 *     affirmative after this redo, and
 *   - `level_<judge>_<version>` (score): how well the speaker's side does on
 *     that judge's rubric, on the five {@link RUBRIC_LEVELS}.
 *
 * The results sit beside the existing AFF WIN CHANCE numbers: per judge, the
 * alternative with the highest chance for the speaker is marked when it clears
 * the threshold, and any version where Decider and Claude land on opposite
 * sides by a wide gap is flagged.
 *
 * This module is the pure half, shared by the client and the app's
 * `/api/speech-decider` route: the payload's shape and validation, the request
 * Decider is sent, and the comparison with Claude's ballots. The route holds
 * the API key and the threshold routing; nothing here touches the network.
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
  type PredictedBallot,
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

/** Decider's read on one version of the speech for one judge. `null` where it gave no answer. */
export interface DeciderVersionReading {
  /** The chance this judge votes for the affirmative after this version, 0-1. */
  affVote: number | null;
  /** The speaker's side on this judge's rubric: the probability-weighted level, 0 ({@link RUBRIC_LEVELS}[0]) to 4. */
  level: number | null;
}

/** Decider's read for one judge of the panel. */
export interface DeciderJudgeReading {
  judge: JudgeLens;
  asGiven: DeciderVersionReading;
  alternatives: DeciderVersionReading[];
  /**
   * `decider` when the alternative with the highest chance for the speaker's
   * side cleared the threshold and the page marks it; `default` when it did
   * not, and the existing "Strongest" pick stands.
   */
  route: "decider" | "default";
  /** The alternative Decider picked, only when `route` is `decider`. */
  pickIndex: number | null;
  /** The speaker-side chance of the best alternative, whichever the route; 0 when nothing was answered. */
  topProbability: number;
}

/** Decider's read on a run, as the watch page shows it. */
export interface DeciderRedoJudgement {
  /** The model that answered, and whether that was the flash fallback. */
  model: string;
  fellBack: boolean;
  /** The side the redo is for. */
  side: "aff" | "neg";
  /** One reading per judge on the panel, in panel order. */
  judges: DeciderJudgeReading[];
  /** The speaker-side chance a pick has to reach to be marked. */
  threshold: number;
  /** How far apart (0-1) Decider and Claude must be, on opposite sides of 50%, to be flagged. */
  disagreementGap: number;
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

/** The version keys, in alternative order. */
export function altKeys(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `alt_${i + 1}`);
}

/** The key of the speech as it was given, alongside {@link altKeys}. */
export const AS_GIVEN_KEY = "as_given";

/** The levels of the rubric score question, worst to best, for the speaker's side. */
export const RUBRIC_LEVELS = ["Poor", "Weak", "Adequate", "Strong", "Excellent"] as const;

/** What each kind of judge scores a speech on, for the `level_*` questions. */
export const JUDGE_RUBRICS: Record<JudgeLens, string> = {
  flow: "line-by-line coverage: dropped arguments, extensions with warrants, and weighing",
  lay: "clarity and persuasiveness to a listener with no debate background",
  policymaker: "net benefits and comparative risk against the status quo or a competitive alternative",
  critical: "framework and role-of-the-ballot work, and the strength of the critique or representation claims",
  theory: "clean shell execution: interpretation, violation, standards and voters",
  traditional: "a clear value and criterion (or weighing) and clash on the resolution",
};

/** The name of one question: `vote` or `level`, for a judge and a version key. */
export function questionKey(kind: "vote" | "level", judge: JudgeLens, key: string): string {
  return `${kind}_${judge}_${key}`;
}

/** The two question types a run asks, in the shape Decider's API takes. */
export type DeciderRedoQuestion =
  | { type: "noul"; instructions: string; criteria: { true: string; false: string } }
  | { type: "score"; instructions: string; criteria: string[] };

/**
 * The Decider request for a run: the `state` and the typed `questions`. One
 * request covers the whole alternative set, with a `vote_*` and a `level_*`
 * question per judge on the panel for the speech as given and each alternative.
 */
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

  const versions = [
    { key: AS_GIVEN_KEY, ref: "the speech as it was given (speech_as_given)" },
    ...keys.map((key, i) => ({
      key,
      ref: `the speech replaced by alternatives.${key} ("${input.alternatives[i].title}")`,
    })),
  ];

  const questions: Record<string, DeciderRedoQuestion> = {};
  for (const judge of input.panel) {
    const label = judgeLabel(judge);
    const lens = JUDGE_LENSES.find((option) => option.id === judge);
    const who = `The judge is a ${label.toLowerCase()} (${lens?.description ?? ""})`;
    for (const { key, ref } of versions) {
      questions[questionKey("vote", judge, key)] = {
        type: "noul",
        instructions: `${who} Would this judge vote for the affirmative after ${ref}?`,
        criteria: { true: "The judge votes for the affirmative.", false: "The judge votes for the negative." },
      };
      questions[questionKey("level", judge, key)] = {
        type: "score",
        instructions:
          `${who} Judged on ${JUDGE_RUBRICS[judge]}, how well does ${speaker} do after ${ref}?`,
        criteria: [...RUBRIC_LEVELS],
      };
    }
  }
  return { state, questions };
}

/** The label of the nearest rubric level to a score from `0` to `4`. */
export function rubricLevelLabel(level: number): string {
  const nearest = Math.min(RUBRIC_LEVELS.length - 1, Math.max(0, Math.round(level)));
  return RUBRIC_LEVELS[nearest];
}

/**
 * Claude's chance of an affirmative ballot (0-1) from one judge: that judge's
 * own ballot when the run asked a panel, otherwise the lone judge's.
 */
export function llmAffProbability(ballot: PredictedBallot, judge: JudgeLens): number {
  const own = ballot.judges?.find((entry) => entry.judge === judge);
  return (own?.affWinProbability ?? ballot.affWinProbability) / 100;
}

/**
 * Whether Decider and Claude disagree strongly about a ballot: they land on
 * opposite sides of 50% and sit at least `gap` apart. Without a Decider answer
 * there is nothing to disagree with.
 */
export function disagreesStrongly(llmAff: number, deciderAff: number | null, gap: number): boolean {
  if (deciderAff === null) return false;
  return (llmAff - 0.5) * (deciderAff - 0.5) < 0 && Math.abs(llmAff - deciderAff) >= gap;
}
