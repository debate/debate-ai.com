/**
 * @fileoverview Deep links to one saved pre-round briefing. Kept apart from
 * `state/preRoundBriefings.ts` (the `localStorage` store, which also pulls in
 * the briefing builder and its profile stores) and free of browser access, so
 * the app's server-side saved-data list can import it. The store re-exports
 * both names.
 *
 * @module state/preRoundBriefingLinks
 */

import { ROUND_PAIRINGS_PAGE_HREF } from "./savedRoundPairings";

/**
 * Query param naming one saved briefing by its `roundId` in a deep link.
 * `PreRoundBriefingsPanel` reads it wherever it is mounted; it sits beside the
 * pairing schedule's `?pairing=` (`state/savedRoundPairings.ts`).
 */
export const PRE_ROUND_BRIEFING_LINK_PARAM = "briefing";

/**
 * Deep link to one saved briefing:
 * `/research?section=briefings&briefing=<roundId>`. The account stores a
 * briefing as a `saved_tool_records` row whose `client_id` is its `roundId`,
 * so the same link resolves on every device the user signs in on. The panel
 * outlines and scrolls to that briefing card; its **Copy link** button and
 * the app's saved-data list both use this.
 */
export function buildPreRoundBriefingOpenHref(roundId: string): string {
  return `${ROUND_PAIRINGS_PAGE_HREF}&${PRE_ROUND_BRIEFING_LINK_PARAM}=${encodeURIComponent(roundId)}`;
}
