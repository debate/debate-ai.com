/**
 * @fileoverview Deep links into the Online Challenges board for one challenge.
 *
 * Every `debate_challenge` notification (challenged, answered, judged,
 * forfeited) links here so the board can outline that challenge, expand it and
 * scroll it into view — even when the board would otherwise leave it out of
 * **Finished** (older than the newest twenty).
 *
 * Kept free of React and of the panel so server code (the notification writer
 * in the web app) can import it.
 *
 * @module debate-practice-rounds/debate-challenges/links
 */

/**
 * Where the board lives: the Online Challenges tab of Practice Debates. The tab
 * is named explicitly — the page falls back to the last tab the reader opened
 * when the URL doesn't say, which could be Drills or Partners.
 */
export const CHALLENGES_BOARD_HREF = "/practice/debates?section=challenges";

/** Query param naming one challenge (its text `id`) to open on the board. */
export const CHALLENGE_LINK_PARAM = "challenge";

/**
 * Deep link to one challenge:
 * `/practice/debates?section=challenges&challenge=<id>`.
 *
 * @param id - The challenge's id (`debate_challenges.id`).
 */
export function buildChallengeOpenHref(id: string): string {
  return `${CHALLENGES_BOARD_HREF}&${CHALLENGE_LINK_PARAM}=${encodeURIComponent(id)}`;
}
