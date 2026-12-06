/**
 * @fileoverview Deep links into the Rebuttal Playlists board for one drill.
 *
 * Settings → More saved work → Rebuttal drills → **Manage** lists every drill
 * a user started or joined. Each row links here so the board can outline that
 * drill and scroll it into view, even when the board would otherwise leave it
 * out of **Your drills** (a cancelled drill, or a judged one older than the
 * newest fifteen).
 *
 * Kept free of React and of the panel so server code (the Manage list in the
 * web app) can import it.
 *
 * @module debate-practice-rounds/rebuttal-playlists/links
 */

/**
 * Where the board lives: the Drills tab of Practice Debates, which also holds
 * the Practice Drills panel (its own `?drillSet=` links share the page).
 */
export const REBUTTAL_DRILLS_PAGE_HREF = "/practice/debates?section=drills";

/**
 * Query param naming one drill (its text `id`) to outline on the board. Not
 * `drill` or `drillSet`, which the Practice Drills panel on the same tab could
 * plausibly read.
 */
export const REBUTTAL_DRILL_LINK_PARAM = "rebuttalDrill";

/**
 * Deep link to one drill:
 * `/practice/debates?section=drills&rebuttalDrill=<id>`.
 *
 * @param id - The drill's id (`rebuttal_drills.id`).
 */
export function buildRebuttalDrillOpenHref(id: string): string {
  return `${REBUTTAL_DRILLS_PAGE_HREF}&${REBUTTAL_DRILL_LINK_PARAM}=${encodeURIComponent(id)}`;
}
