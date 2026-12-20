/**
 * @fileoverview Deep links to one Team Calendar entry (`state/teamCalendar.ts`,
 * synced to the account as the `teamCalendarItems` tool-record collection).
 * Free of browser access, so the app's server-side saved-data list can import
 * it.
 *
 * `TeamCalendarPanel` is mounted on Teamwork's Coaching → Calendar tab
 * (`components/research/CoachPanels.tsx` in `debate-webview`), so the link
 * targets that tab. Settings → Saved data → **Team Calendar** → **Manage**
 * uses it, and the panel opens the entry's group, month, day and kind tab
 * with the entry outlined.
 *
 * @module state/teamCalendarLinks
 */

/** Teamwork's Coaching → Calendar tab, where `TeamCalendarPanel` is mounted. */
export const TEAM_CALENDAR_PAGE_HREF = "/research?section=calendar";

/** Query param naming the calendar entry (its `id`) the panel opens and outlines. */
export const TEAM_CALENDAR_ITEM_LINK_PARAM = "calendarItem";

/** Longest calendar entry id a link accepts; ids are generated UUIDs, much shorter. */
export const TEAM_CALENDAR_ITEM_ID_MAX = 200;

/**
 * A usable calendar entry id: a string, trimmed, non-empty, at most
 * {@link TEAM_CALENDAR_ITEM_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseTeamCalendarItemLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > TEAM_CALENDAR_ITEM_ID_MAX || hasControlCharacter(id)) return null;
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
 * Deep link to one calendar entry: `/research?section=calendar&calendarItem=<id>`.
 * The account stores an entry as a `saved_tool_records` row whose `client_id`
 * is its `id`, so the link resolves on any device the entry syncs to.
 */
export function buildTeamCalendarItemOpenHref(itemId: string): string {
  return `${TEAM_CALENDAR_PAGE_HREF}&${TEAM_CALENDAR_ITEM_LINK_PARAM}=${encodeURIComponent(itemId)}`;
}
