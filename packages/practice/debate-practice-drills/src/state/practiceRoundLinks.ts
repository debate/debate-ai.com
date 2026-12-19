/**
 * @fileoverview Deep links to one saved Practice Round Simulator round
 * (`debate-round`'s `state/practiceRounds.ts`, synced to the account as the
 * `practiceRounds` tool-record collection). Free of browser access, so the
 * app's server-side saved-data list can import it.
 *
 * `PracticeRoundSimulatorPanel` lives on the practice page
 * (`/practice/versus-ai`) inside the collapsed `<details id="round-simulator">`
 * that `debate-webview`'s `PracticeVsAiSections` wraps it in — the same place
 * the "My persona library" link (`buildOpponentPersonaOpenHref`) lands.
 *
 * @module state/practiceRoundLinks
 */

/** The practice page, where `PracticeRoundSimulatorPanel` lists saved simulator rounds. */
export const PRACTICE_ROUNDS_PAGE_HREF = "/practice/versus-ai";

/** Element id of the collapsed Round simulator section holding the panel on that page. */
export const PRACTICE_ROUNDS_SECTION_ID = "round-simulator";

/**
 * Query param naming one simulator round (its `roundId`) that
 * `PracticeRoundSimulatorPanel` outlines and scrolls to. Not `round` (Word
 * Count Rounds), `versusRound` (Online Debate Versus AI) or `debate` (Debate
 * History on the same page).
 */
export const PRACTICE_ROUND_LINK_PARAM = "simRound";

/** Longest round id a link carries — the same cap as a flow summary's round id. */
export const PRACTICE_ROUND_LINK_ID_MAX = 200;

/**
 * A usable round id from an untrusted value: a string, trimmed, non-blank, at
 * most {@link PRACTICE_ROUND_LINK_ID_MAX} characters and free of control
 * characters; otherwise `null`.
 */
export function parsePracticeRoundLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > PRACTICE_ROUND_LINK_ID_MAX || hasControlCharacter(id)) return null;
  return id;
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Deep link to one saved simulator round:
 * `/practice/versus-ai?simRound=<roundId>#round-simulator`. The account keeps
 * a round as a `saved_tool_records` row whose `client_id` is its `roundId`, so
 * Settings → Saved data → **Practice Round Simulator** → **Manage** can link a
 * row straight to it on any device.
 */
export function buildPracticeRoundOpenHref(roundId: string): string {
  return `${PRACTICE_ROUNDS_PAGE_HREF}?${PRACTICE_ROUND_LINK_PARAM}=${encodeURIComponent(roundId)}#${PRACTICE_ROUNDS_SECTION_ID}`;
}
