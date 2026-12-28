/**
 * @fileoverview Deep links to one saved Online Debate Versus AI round
 * (`debate-round`'s `state/aiVersusRounds.ts`, synced to the account as the
 * `aiVersusRounds` tool-record collection). Free of browser access, so the
 * app's server-side saved-data list can import it.
 *
 * `AiVersusRoundPanel` is mounted on the Practice sidebar's Practice section —
 * not on `/practice/versus-ai`, which runs the timed Practice vs AI round
 * instead — so the link targets that section and the panel's hub anchor. Old
 * Teamwork (`/research?section=practice`) and Coach Workspace
 * (`?section=workspace&stage=practice`) links redirect there.
 *
 * @module state/aiVersusRoundLinks
 */

/** Practice sidebar's Practice section, where `AiVersusRoundPanel` is mounted. */
export const AI_VERSUS_ROUNDS_PAGE_HREF = "/practice/debates?section=practice";

/**
 * Element id of the hub anchor wrapping the panel on that stage
 * (`panelAnchor("Practice vs AI")` in `debate-webview`'s `hubs/hub-sections.ts`).
 */
export const AI_VERSUS_ROUNDS_PANEL_ANCHOR = "panel-practice-vs-ai";

/**
 * Query param naming one round (its `roundId`) that `AiVersusRoundPanel`
 * opens as the active round, outlines and scrolls to. Not `round`, which
 * `WordCountRoundsPanel` — mounted on the same Practice section — already reads.
 */
export const AI_VERSUS_ROUND_LINK_PARAM = "versusRound";

/**
 * Deep link to one saved round:
 * `/practice/debates?section=practice&versusRound=<roundId>#panel-practice-vs-ai`.
 * The account stores a round as a `saved_tool_records` row whose `client_id`
 * is its `roundId`, so Settings → Saved data → **Debate Versus AI** →
 * **Manage** can link a row straight to it on any device.
 */
export function buildAiVersusRoundOpenHref(roundId: string): string {
  return `${AI_VERSUS_ROUNDS_PAGE_HREF}&${AI_VERSUS_ROUND_LINK_PARAM}=${encodeURIComponent(roundId)}#${AI_VERSUS_ROUNDS_PANEL_ANCHOR}`;
}
