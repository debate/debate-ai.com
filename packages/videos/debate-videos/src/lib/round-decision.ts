/**
 * @fileoverview The shape of `/api/videos/decision`: a round's overall
 * decision and how each judge voted, as the watch page shows them once
 * "Reveal decision" is clicked.
 *
 * A round the library has no result for (and the results sites can't settle)
 * is `unknown` — the page shows "?" for it, not an error.
 * @module lib/round-decision
 */

/** Where a decision came from. */
export type RoundDecisionSource = "stored" | "college-debate-results" | "tabroom";

/** One judge and the side they voted for (null when the ballots don't say). */
export interface RoundDecisionJudge {
  name: string;
  side: "aff" | "neg" | null;
  /** Voted against the winner (the minority of the panel). */
  squirreled: boolean;
}

export interface RoundDecision {
  /** `known` when a winner or a decision text is on record; else `unknown`. */
  status: "known" | "unknown";
  source: RoundDecisionSource | null;
  /** True aff won, false neg won, null when not known. */
  affWin: boolean | null;
  /** Ballot count (`"2-1"`) or the stored decision text; null when none. */
  decision: string | null;
  judges: RoundDecisionJudge[];
  /** The tournament's results page, when the decision came from one. */
  url: string | null;
}

/** What a round with no findable result looks like. */
export const UNKNOWN_DECISION: RoundDecision = {
  status: "unknown",
  source: null,
  affWin: null,
  decision: null,
  judges: [],
  url: null,
};

/** A display name from whatever shape a judge payload used. */
function judgeDisplayName(judge: unknown): string | null {
  if (typeof judge === "string") {
    const name = judge.replace(/^\*+|\*+$/g, "").trim();
    return name || null;
  }
  if (!judge || typeof judge !== "object") return null;
  const raw = judge as Record<string, unknown>;
  if (typeof raw.name === "string" && raw.name.trim()) return raw.name.replace(/^\*+|\*+$/g, "").trim() || null;
  if (typeof raw.judgeName === "string" && raw.judgeName.trim()) return raw.judgeName.trim();
  const first = typeof raw.first === "string" ? raw.first.trim() : "";
  const last = typeof raw.last === "string" ? raw.last.trim() : "";
  const combined = [first, last].filter(Boolean).join(" ");
  return combined || null;
}

function judgeWasSquirreled(judge: unknown, name: string): boolean {
  if (typeof judge === "string") {
    const trimmed = judge.trim();
    return trimmed.startsWith("*") || trimmed.endsWith("*");
  }
  if (!judge || typeof judge !== "object") return false;
  const raw = judge as Record<string, unknown>;
  if (raw.squirreled === true) return true;
  const labelled = typeof raw.name === "string" ? raw.name.trim() : "";
  return labelled.startsWith("*") || labelled.endsWith("*") || name.startsWith("*");
}

/**
 * When the payload left sides unnamed but starred (or flagged) its squirrels
 * and the winner is known, fill Aff/Neg from majority / minority so the watch
 * header and Reveal Decision panel can list judges under each team.
 */
function nameJudgeSides(judges: RoundDecisionJudge[], affWin: boolean | null): RoundDecisionJudge[] {
  if (affWin === null) return judges;
  if (!judges.some((judge) => judge.side === null)) return judges;
  // Only infer when the panel marks its minority — otherwise a unanimous
  // guess would mis-label a split panel whose squirrels were never recorded.
  if (!judges.some((judge) => judge.squirreled)) return judges;
  const winner: "aff" | "neg" = affWin ? "aff" : "neg";
  const loser: "aff" | "neg" = affWin ? "neg" : "aff";
  return judges.map((judge) =>
    judge.side !== null
      ? judge
      : { ...judge, side: judge.squirreled ? loser : winner },
  );
}

/** Narrows an API payload to a {@link RoundDecision}, else the unknown one. */
export function parseRoundDecision(value: unknown): RoundDecision {
  if (!value || typeof value !== "object") return UNKNOWN_DECISION;
  const raw = value as Partial<RoundDecision>;
  // Keep the judges field as `unknown` so a string panel (or alternate object
  // shapes) is not narrowed away by RoundDecision's typed array.
  const rawJudges: unknown = (value as { judges?: unknown }).judges;
  const parsedJudges = Array.isArray(rawJudges)
    ? rawJudges.flatMap((judge: unknown): RoundDecisionJudge[] => {
        const name = judgeDisplayName(judge);
        if (!name) return [];
        const side =
          judge && typeof judge === "object" && "side" in judge
            ? (judge as RoundDecisionJudge).side === "aff" || (judge as RoundDecisionJudge).side === "neg"
              ? (judge as RoundDecisionJudge).side
              : null
            : null;
        return [{ name, side, squirreled: judgeWasSquirreled(judge, name) }];
      })
    : typeof rawJudges === "string"
      ? rawJudges
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean)
          .flatMap((entry): RoundDecisionJudge[] => {
            const name = judgeDisplayName(entry);
            return name ? [{ name, side: null, squirreled: judgeWasSquirreled(entry, name) }] : [];
          })
      : [];
  const affWin = typeof raw.affWin === "boolean" ? raw.affWin : null;
  const decision = typeof raw.decision === "string" && raw.decision.trim() ? raw.decision.trim() : null;
  const judges = nameJudgeSides(parsedJudges, affWin);
  return {
    status: raw.status === "known" && (affWin !== null || decision !== null) ? "known" : "unknown",
    source: raw.source === "stored" || raw.source === "college-debate-results" || raw.source === "tabroom" ? raw.source : null,
    affWin,
    decision,
    judges,
    url: typeof raw.url === "string" && /^https?:\/\//.test(raw.url) ? raw.url : null,
  };
}

/** Human name for a decision's source, for the attribution link. */
export const DECISION_SOURCE_LABELS: Record<RoundDecisionSource, string> = {
  stored: "Debate AI",
  "college-debate-results": "College Debate Results",
  tabroom: "Tabroom",
};
