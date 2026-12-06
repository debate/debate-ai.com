/**
 * @fileoverview Resolves a `JudgeDecisionAiInput` for a round directly from
 * two already-persisted stores instead of requiring a caller to supply
 * pre-fetched data — the "Pre-Round Briefing Store Wiring" convention
 * (`round/pre-round-briefing.ts`'s `buildPreRoundBriefingFromStores`)
 * applied to idea #5's ("AI Judge Decision Modes") follow-up (a).
 *
 * Composes this package's own `state/flowSummaries.ts` (a round's derived
 * `FlowRowSummary[]`, keyed by `roundId`) with `debate-speech-writer`'s
 * `state/judgeParadigmSelections.ts` (a round's selected `JudgeParadigm`,
 * also keyed by `roundId`) — both slices already exist and are already
 * keyed the same way, so no new persistence is introduced here.
 *
 * @module round/judge-decision-store-wiring
 */

import { getJudgeParadigmSelection, listJudgeParadigmSelections } from "../state/judgeParadigmSelections";
import { buildFlowSummaryTextFromRows } from "@debate-ai/round/src/flow/flow-transcript-summary";
import { getFlowSummary, listFlowSummaries } from "../state/flowSummaries";
import type { JudgeDecisionAiInput, JudgeDecisionSideNames } from "@debate-ai/round/src/round/judge-decision-ai";
import type { JudgeParadigm } from "@debate-ai/speech-writer/src/judge/judge-paradigms";

/** Which of the two required sources (if any) is missing for a round. */
export type JudgeDecisionSource = "flowSummary" | "judgeParadigm";

export type JudgeDecisionSourcesResult =
  | { ok: true; input: JudgeDecisionAiInput }
  | { ok: false; missing: JudgeDecisionSource[] };

/**
 * Resolves `roundId`'s persisted flow summary and judge-paradigm selection
 * into a `JudgeDecisionAiInput`, ready for `requestJudgeDecision`. Returns
 * `{ ok: false, missing }` — naming which source(s) aren't persisted yet —
 * rather than throwing, so a panel can render an actionable message (e.g.
 * "save a flow summary and a judge paradigm for this round first").
 */
export function buildJudgeDecisionInputFromStores(
  roundId: string,
  sideNames: JudgeDecisionSideNames,
): JudgeDecisionSourcesResult {
  const missing: JudgeDecisionSource[] = [];

  const flowSummary = getFlowSummary(roundId);
  if (!flowSummary || flowSummary.summaries.length === 0) missing.push("flowSummary");

  const paradigmSelection = getJudgeParadigmSelection(roundId);
  if (!paradigmSelection) missing.push("judgeParadigm");

  if (missing.length > 0 || !flowSummary || !paradigmSelection) {
    return { ok: false, missing };
  }

  return {
    ok: true,
    input: {
      paradigm: paradigmSelection.paradigm,
      flowSummaryText: buildFlowSummaryTextFromRows(flowSummary.summaries),
      sideNames,
    },
  };
}

/**
 * Resolves `roundId`'s persisted flow summary into a `JudgeDecisionAiInput`
 * under a caller-supplied `paradigm`, instead of the round's single saved
 * judge-paradigm selection — the multi-judge "panel" mode's building block
 * (idea #5's follow-up), since a panel run judges the same round under
 * several paradigms at once rather than the one selection
 * `judgeParadigmSelections.ts` stores per round. Only `"flowSummary"` can be
 * reported missing here.
 */
export function buildJudgeDecisionInputForParadigm(
  roundId: string,
  paradigm: JudgeParadigm,
  sideNames: JudgeDecisionSideNames,
): JudgeDecisionSourcesResult {
  const flowSummary = getFlowSummary(roundId);
  if (!flowSummary || flowSummary.summaries.length === 0) {
    return { ok: false, missing: ["flowSummary"] };
  }

  return {
    ok: true,
    input: {
      paradigm,
      flowSummaryText: buildFlowSummaryTextFromRows(flowSummary.summaries),
      sideNames,
    },
  };
}

/**
 * One round the AI Judge Decision page can offer in its saved-round picker:
 * a round with a saved flow summary, a saved judge-paradigm selection, or
 * both. Both stores are mirrored to the user's account
 * (`saved_tool_records`, collections `flowSummaries` and
 * `judgeParadigmSelections`), so the picker lists rounds saved on other
 * devices once the account merge has adopted them.
 */
export type JudgeDecisionRoundOption = {
  roundId: string;
  /** The round has a non-empty saved flow summary. */
  hasFlowSummary: boolean;
  /** The saved paradigm's id and display name, or `null` when none is saved. */
  paradigm: { id: string; name: string } | null;
  /** How many decisions this round's history already holds. */
  decisionCount: number;
  /** Both sources are saved, so a single-judge decision can run as-is. */
  ready: boolean;
};

/**
 * Lists every round that has a saved flow summary or a saved judge paradigm,
 * ready rounds first, then by round id (numeric-aware, so "round-2" sorts
 * before "round-10"). A flow summary with no rows doesn't count, matching
 * `buildJudgeDecisionInputFromStores`. `decisionCounts` maps a round id to
 * the size of its decision history (rounds missing from it count 0); it is
 * passed in so the panel can reuse the history it already holds.
 */
export function listJudgeDecisionRoundOptions(
  decisionCounts: Readonly<Record<string, number>> = {},
): JudgeDecisionRoundOption[] {
  const byRound = new Map<string, JudgeDecisionRoundOption>();
  const entry = (roundId: string): JudgeDecisionRoundOption => {
    let option = byRound.get(roundId);
    if (!option) {
      const count = decisionCounts[roundId];
      option = {
        roundId,
        hasFlowSummary: false,
        paradigm: null,
        decisionCount: typeof count === "number" && count > 0 ? count : 0,
        ready: false,
      };
      byRound.set(roundId, option);
    }
    return option;
  };

  for (const record of listFlowSummaries()) {
    if (typeof record?.roundId !== "string" || !record.roundId.trim()) continue;
    if (!Array.isArray(record.summaries) || record.summaries.length === 0) continue;
    entry(record.roundId).hasFlowSummary = true;
  }
  for (const selection of listJudgeParadigmSelections()) {
    if (typeof selection?.roundId !== "string" || !selection.roundId.trim()) continue;
    const paradigm = selection.paradigm;
    if (!paradigm || typeof paradigm.id !== "string" || typeof paradigm.name !== "string") continue;
    entry(selection.roundId).paradigm = { id: paradigm.id, name: paradigm.name };
  }

  const options = [...byRound.values()].map((option) => ({
    ...option,
    ready: option.hasFlowSummary && option.paradigm !== null,
  }));
  return options.sort(
    (a, b) =>
      Number(b.ready) - Number(a.ready) ||
      a.roundId.localeCompare(b.roundId, undefined, { numeric: true, sensitivity: "base" }),
  );
}
