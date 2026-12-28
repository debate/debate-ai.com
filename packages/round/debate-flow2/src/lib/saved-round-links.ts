/**
 * @fileoverview Deep links to one saved flow2 round. Free of browser access and
 * of the rest of the package, so the app's server-side saved-data list can
 * import it (`@debate-ai/flow2/saved-round-links`).
 *
 * @module debate-flow2/lib/saved-round-links
 */

/** Query param naming the saved round to outline on `/flow2`. */
export const SAVED_ROUND_LINK_PARAM = "saved"

/** Longest id a link accepts; ids are generated and much shorter. */
export const SAVED_ROUND_ID_MAX = 200

/** A usable saved-round id, trimmed, or `null` when blank, too long or holding control characters. */
export function parseSavedRoundLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null
  const id = value.trim()
  if (!id || id.length > SAVED_ROUND_ID_MAX) return null
  for (let i = 0; i < id.length; i += 1) {
    const code = id.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return null
  }
  return id
}

/** Opens flow2 with saved round `id` outlined in the Saved rounds list. */
export function buildSavedRoundOpenHref(id: string): string {
  return `/flow2?${SAVED_ROUND_LINK_PARAM}=${encodeURIComponent(id)}`
}
