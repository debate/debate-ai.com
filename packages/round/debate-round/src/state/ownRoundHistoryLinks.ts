/**
 * @fileoverview Deep links to one round this team logged in its own round
 * history (`state/ownRoundHistory.ts`, synced to the account as the
 * `ownRoundHistory` tool-record collection). Free of browser access, so the
 * app's server-side saved-data list can import it.
 *
 * `DebaterStatsPanel` lists those rounds under "Logged rounds" and is mounted
 * on the Coaching page's Coach Workspace tab, Prep stage
 * (`components/coach/CoachHub.tsx` in `debate-webview`), so the link targets
 * that stage and the panel's hub anchor. Settings → Saved data → **Your Round
 * History** → **Manage** uses it for each logged round.
 *
 * @module state/ownRoundHistoryLinks
 */

/** The Coach Workspace's Prep stage, where `DebaterStatsPanel` is mounted. */
export const DEBATER_STATS_PAGE_HREF = "/research?section=workspace&stage=prep";

/**
 * Element id of the hub anchor wrapping the panel on that stage
 * (`panelAnchor("Debater Stats")` in `debate-webview`'s `hubs/hub-sections.ts`).
 */
export const DEBATER_STATS_PANEL_ANCHOR = "panel-debater-stats";

/** Query param naming the logged round (its `id`) the "Logged rounds" list outlines. */
export const OWN_ROUND_LINK_PARAM = "ownRound";

/** Longest round id a link accepts; ids are generated (`round-log-<ms>-<rand>`) and much shorter. */
export const OWN_ROUND_ID_MAX = 200;

/**
 * A usable logged-round id: a string, trimmed, non-empty, at most
 * {@link OWN_ROUND_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseOwnRoundLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > OWN_ROUND_ID_MAX || hasControlCharacter(id)) return null;
  return id;
}

/** True when `value` holds a C0 control character or DEL. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Deep link to one logged own round:
 * `/research?section=workspace&stage=prep&ownRound=<id>#panel-debater-stats`.
 * The account stores a round as an `ownRoundHistory` row whose `client_id` is
 * its `id`, so the link resolves on any device the round syncs to.
 */
export function buildOwnRoundOpenHref(roundId: string): string {
  return `${DEBATER_STATS_PAGE_HREF}&${OWN_ROUND_LINK_PARAM}=${encodeURIComponent(roundId)}#${DEBATER_STATS_PANEL_ANCHOR}`;
}
