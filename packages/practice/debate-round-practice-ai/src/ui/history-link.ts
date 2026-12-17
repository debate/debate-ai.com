/**
 * @fileoverview Deep link to one saved Practice vs AI round: `?debate=<id>`
 * opens Debate History with that round expanded. Settings → Saved data builds
 * the same href server-side (`listOwnSavedItems`).
 *
 * @module ui/history-link
 */

/** `/practice/versus-ai?debate=<id>` for a saved round (ids are the SQL row id as a string). */
export function buildDebateHistoryHref(id: string | number): string {
  return `/practice/versus-ai?debate=${encodeURIComponent(String(id))}`
}

/** The linked round id from a query string, or null when absent or not a plain id. */
export function parseDebateHistoryParam(search: string): string | null {
  const value = new URLSearchParams(search).get("debate")
  return value && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null
}

/**
 * How many older pages Debate History loads on its own to find a linked
 * round that isn't on the first page, when asking for that round by id
 * failed: 10 pages of `DEBATE_HISTORY_PAGE_SIZE` (50), so the newest ~550
 * rounds. Past that the user keeps looking with **Load older rounds**.
 */
export const DEBATE_LINK_MAX_OLDER_PAGES = 10

/**
 * Where a `?debate=` link stands against the rounds loaded so far:
 *
 * - `none` — no link, or the first page hasn't loaded.
 * - `found` — the linked round is listed.
 * - `searching` — not listed yet, older rounds remain and the page budget
 *   isn't spent: ask for the round by id, or (if that failed) load the next
 *   page.
 * - `notLoaded` — not in the rounds loaded, older rounds remain, but the
 *   budget is spent: the user can keep loading by hand.
 * - `missing` — every round is loaded and none is the linked one.
 */
export type DebateLinkLookup = "none" | "found" | "searching" | "notLoaded" | "missing"

export function debateLinkLookup(input: {
  linkedId: string | null | undefined
  loadedIds: readonly string[] | null
  hasOlder: boolean
  olderPagesLoaded: number
  maxOlderPages?: number
}): DebateLinkLookup {
  const { linkedId, loadedIds, hasOlder, olderPagesLoaded, maxOlderPages = DEBATE_LINK_MAX_OLDER_PAGES } = input
  if (!linkedId || loadedIds === null) return "none"
  if (loadedIds.includes(linkedId)) return "found"
  if (!hasOlder) return "missing"
  return olderPagesLoaded < maxOlderPages ? "searching" : "notLoaded"
}
