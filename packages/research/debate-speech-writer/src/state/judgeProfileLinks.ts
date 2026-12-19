/**
 * @fileoverview Deep links to one saved judge profile (`state/judgeProfiles.ts`,
 * synced to the account as the `judgeProfiles` tool-record collection). Free
 * of browser access, so the app's server-side saved-data list can import it.
 *
 * `JudgeProfilesPanel` is the only panel on the Research Workspace's Judge
 * Profiles tab (`components/research/PrepPanels.tsx` in `debate-webview`), so
 * the link needs no hub anchor. Settings → Saved data → **Judge Profiles** →
 * **Manage** uses it for each profile. This package doesn't read the URL
 * itself: `PrepSectionPanels` reads {@link JUDGE_PROFILE_LINK_PARAM} and hands
 * it to the panel as `linkedJudgeId`.
 *
 * One logged judged round (`state/judgeRoundRecords.ts`, the
 * `judgeRoundRecords` collection) links the same tab with
 * {@link JUDGE_ROUND_LINK_PARAM} instead: `PrepSectionPanels` hands it over
 * as `linkedJudgeRoundId`, and the panel outlines that round in its "Logged
 * rounds" list.
 *
 * @module state/judgeProfileLinks
 */

/** The Research Workspace's Judge Profiles tab. */
export const JUDGE_PROFILES_PAGE_HREF = "/research?section=judges";

/** Query param naming the profile (its `judgeId`) the roster outlines and scrolls to. */
export const JUDGE_PROFILE_LINK_PARAM = "judge";

/** Query param naming the logged judged round (its `id`) the "Logged rounds" list outlines. */
export const JUDGE_ROUND_LINK_PARAM = "judgeRound";

/** Longest judge id a link accepts; judge ids are typed-in names and much shorter. */
export const JUDGE_PROFILE_ID_MAX = 200;

/**
 * A usable judge id: a string, trimmed, non-empty, at most
 * {@link JUDGE_PROFILE_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseJudgeProfileLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > JUDGE_PROFILE_ID_MAX || hasControlCharacter(id)) return null;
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
 * Deep link to one judge profile: `/research?section=judges&judge=<judgeId>`.
 * The account stores a profile as a `saved_tool_records` row whose
 * `client_id` is its `judgeId`, so the link resolves on any device the
 * profile syncs to.
 */
export function buildJudgeProfileOpenHref(judgeId: string): string {
  return `${JUDGE_PROFILES_PAGE_HREF}&${JUDGE_PROFILE_LINK_PARAM}=${encodeURIComponent(judgeId)}`;
}

/**
 * A usable logged-round id, with the same checks as
 * {@link parseJudgeProfileLinkId} (round ids are generated and much shorter
 * than {@link JUDGE_PROFILE_ID_MAX}).
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseJudgeRoundLinkId(value: unknown): string | null {
  return parseJudgeProfileLinkId(value);
}

/**
 * Deep link to one logged judged round:
 * `/research?section=judges&judgeRound=<roundId>`. The account stores a round
 * as a `judgeRoundRecords` row whose `client_id` is its `id`.
 */
export function buildJudgeRoundOpenHref(roundId: string): string {
  return `${JUDGE_PROFILES_PAGE_HREF}&${JUDGE_ROUND_LINK_PARAM}=${encodeURIComponent(roundId)}`;
}
