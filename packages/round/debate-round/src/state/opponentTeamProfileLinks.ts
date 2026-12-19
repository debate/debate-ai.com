/**
 * @fileoverview Deep links to one saved opponent team profile
 * (`state/opponentTeamProfiles.ts`, synced to the account as the
 * `opponentTeamProfiles` tool-record collection). Free of browser access, so
 * the app's server-side saved-data list can import it.
 *
 * `OpponentTeamProfilesPanel` is the only panel on the Research Workspace's
 * Opponent Team Profiles tab (`components/research/PrepPanels.tsx` in
 * `debate-webview`), so the link needs no hub anchor. Settings → Saved data →
 * **Opponent Team Profiles** → **Manage** uses it for each profile.
 *
 * One scouted opponent round (`state/opponentRoundRecords.ts`, the
 * `opponentRoundRecords` collection) links the same tab with
 * {@link OPPONENT_ROUND_LINK_PARAM} instead, and the panel outlines that round
 * in its "Logged rounds" list.
 *
 * @module state/opponentTeamProfileLinks
 */

/** The Research Workspace's Opponent Team Profiles tab. */
export const OPPONENT_TEAM_PROFILES_PAGE_HREF = "/research?section=opponents";

/** Query param naming the profile (its `teamId`) the roster outlines and scrolls to. */
export const OPPONENT_TEAM_LINK_PARAM = "opponent";

/** Query param naming the scouted round (its `id`) the "Logged rounds" list outlines. */
export const OPPONENT_ROUND_LINK_PARAM = "opponentRound";

/** Longest team id a link accepts; team ids are typed-in names and much shorter. */
export const OPPONENT_TEAM_ID_MAX = 200;

/**
 * A usable team id: a string, trimmed, non-empty, at most
 * {@link OPPONENT_TEAM_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseOpponentTeamLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > OPPONENT_TEAM_ID_MAX || hasControlCharacter(id)) return null;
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
 * Deep link to one opponent team profile:
 * `/research?section=opponents&opponent=<teamId>`. The account stores a
 * profile as a `saved_tool_records` row whose `client_id` is its `teamId`,
 * so the link resolves on any device the profile syncs to.
 */
export function buildOpponentTeamProfileOpenHref(teamId: string): string {
  return `${OPPONENT_TEAM_PROFILES_PAGE_HREF}&${OPPONENT_TEAM_LINK_PARAM}=${encodeURIComponent(teamId)}`;
}

/**
 * A usable scouted-round id, with the same checks as
 * {@link parseOpponentTeamLinkId} (round ids are generated and much shorter
 * than {@link OPPONENT_TEAM_ID_MAX}).
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseOpponentRoundLinkId(value: unknown): string | null {
  return parseOpponentTeamLinkId(value);
}

/**
 * Deep link to one scouted opponent round:
 * `/research?section=opponents&opponentRound=<roundId>`. The account stores a
 * round as an `opponentRoundRecords` row whose `client_id` is its `id`.
 */
export function buildOpponentRoundOpenHref(roundId: string): string {
  return `${OPPONENT_TEAM_PROFILES_PAGE_HREF}&${OPPONENT_ROUND_LINK_PARAM}=${encodeURIComponent(roundId)}`;
}
