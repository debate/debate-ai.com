/**
 * @fileoverview The short decision a round shows once it is revealed.
 *
 * A round has a decision when either its winner (`affWin`) or the judges'
 * decision text is recorded — a win/loss alone is enough for the
 * "Reveal decision" button. Once revealed, the decision reads as just who
 * won and the ballot count, e.g. "Aff  2-1", rather than the stored
 * text, which often repeats the side ("3-0 Aff").
 *
 * @module lib/decision-summary
 */

/** Whether a round has any result worth a "Reveal decision" button. */
export function hasDecision(affWin: unknown, judgeDecision: unknown): boolean {
  return typeof affWin === "boolean" || (typeof judgeDecision === "string" && judgeDecision.trim() !== "");
}

/** The ballot count in a decision text ("3-0 Aff" -> "3-0"), else null. */
export function ballotCount(judgeDecision: string | null | undefined): string | null {
  const match = judgeDecision?.match(/\b(\d+)\s*[-–]\s*(\d+)\b/);
  return match ? `${match[1]}-${match[2]}` : null;
}

/** Leading or trailing `*` squirrel markers YouTube / CDR decision text uses. */
function plainJudgeName(entry: string): string {
  return entry.replace(/^\*+|\*+$/g, "").trim();
}

function isStarredJudge(entry: string): boolean {
  const trimmed = entry.trim();
  return trimmed.startsWith("*") || trimmed.endsWith("*");
}

/**
 * Judge names embedded in a stored decision string — e.g. YouTube sync's
 * `"2-1 (Smith, Jones, *Lee)"` or `"Unanimous (Smith, Lee)"` — when the
 * separate `results_judges` column was never filled. Returns the same
 * comma-separated shape as that column (and its squirrels companion).
 *
 * Squirrels follow `parseJudgePanel`: only reported when the starred names
 * match the ballot minority; `""` for a unanimous / unstarred panel; `null`
 * when the markers don't add up (sides stay unnamed rather than guessed).
 */
export function judgesListedInDecision(judgeDecision: string | null | undefined): {
  judges: string | null;
  squirrels: string | null;
} {
  if (!judgeDecision?.trim()) return { judges: null, squirrels: null };
  const match = judgeDecision.match(/\(([^)]+)\)/);
  if (!match) return { judges: null, squirrels: null };
  const entries = match[1]
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const names = entries.map(plainJudgeName).filter(Boolean);
  if (names.length === 0) return { judges: null, squirrels: null };
  const marked = entries.filter(isStarredJudge).map(plainJudgeName).filter(Boolean);
  const split = ballotCount(judgeDecision)?.match(/^(\d+)-(\d+)$/);
  let squirrels: string | null;
  if (split) {
    const minority = Math.min(Number(split[1]), Number(split[2]));
    squirrels = marked.length === minority ? marked.join(", ") : null;
  } else {
    squirrels = marked.length === 0 ? "" : null;
  }
  return { judges: names.join(", "), squirrels };
}

/**
 * The revealed decision: "<winner>  <ballots>", where the winner is
 * `winnerLabel` (defaults to "Aff" / "Neg"). With no recorded winner it falls
 * back to the stored decision text; with neither, null.
 */
export function decisionSummary(
  affWin: unknown,
  judgeDecision: string | null | undefined,
  winnerLabel?: { aff?: string; neg?: string },
): string | null {
  const text = typeof judgeDecision === "string" ? judgeDecision.trim() : "";
  if (typeof affWin !== "boolean") return text || null;
  const winner = affWin ? (winnerLabel?.aff ?? "Aff") : (winnerLabel?.neg ?? "Neg");
  const ballots = ballotCount(text);
  return ballots ? `${winner}  ${ballots}` : winner;
}
