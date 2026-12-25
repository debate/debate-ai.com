/**
 * @fileoverview The rankings page's address: `/rank/<format>?season=…&by=…`.
 *
 * The format (`VPF`, `VLD`, `VCX`, `PARLI` or `COLLEGE-PARLI`) is a path
 * segment. College Policy's division id is still `NDT`, but its public slug is
 * `college-policy`; `/rank/NDT` (any casing) 308s there. Only the season and
 * the Teams/Schools toggle ride in the query. The page used to live at
 * `/coaching/rankings?format=VCX` (and an older copy at `/practice/rankings`);
 * the Worker 308s those to this form (`apps/debate-web/lib/redirects/rankings.ts`),
 * and the panel still reads a stray `?format=` so a link that skipped the
 * Worker lands on the right tab.
 *
 * React-free so the Worker can import it.
 * @module leaderboard/rankingsUrl
 */

/** The rankings page's base path. */
export const RANKINGS_PATH = "/rank"

/**
 * Public path slug for College Policy. The leaderboard's division id stays
 * `NDT`; only the address uses this slug.
 */
export const COLLEGE_POLICY_RANKINGS_SLUG = "college-policy"

/** Old addresses of the rankings page, each redirected to {@link RANKINGS_PATH}. */
export const LEGACY_RANKINGS_PATHS: readonly string[] = [
  "/coaching/rankings",
  "/practice/rankings",
  "/videos/rankings",
]

/**
 * The internal rankings format a path or query value names: College Policy
 * aliases (`NDT`, `college-policy`, any casing) become `NDT`; every other
 * value is upper-cased (`vcx` → `VCX`).
 */
export function rankingsFormatId(format: string): string {
  const trimmed = format.trim()
  const lower = trimmed.toLowerCase()
  if (lower === "ndt" || lower === COLLEGE_POLICY_RANKINGS_SLUG) return "NDT"
  return trimmed.toUpperCase()
}

/** The canonical path segment for an internal format (`NDT` → `college-policy`). */
export function rankingsPathSlug(format: string): string {
  const id = rankingsFormatId(format)
  if (id === "NDT") return COLLEGE_POLICY_RANKINGS_SLUG
  return encodeURIComponent(id)
}

/**
 * The format a rankings pathname names — `/rank/vcx` → `"VCX"`,
 * `/rank/college-policy` → `"NDT"` — or `null` for `/rank` itself and for any
 * other path.
 */
export function rankingsFormatFromPath(pathname: string | null | undefined): string | null {
  const match = /^\/rank\/([^/?#]+)\/?$/i.exec(pathname ?? "")
  if (!match) return null
  try {
    return rankingsFormatId(decodeURIComponent(match[1]))
  } catch {
    return null
  }
}

/**
 * The rankings address for `format`, carrying `params` (minus any `format`
 * key, which the path now holds) as the query: `/rank/VCX?season=all-time`,
 * `/rank/college-policy`.
 */
export function rankingsHref(format?: string | null, params?: URLSearchParams | string): string {
  const query = new URLSearchParams(params)
  query.delete("format")
  const segment = format ? `/${rankingsPathSlug(format)}` : ""
  const search = query.toString()
  return `${RANKINGS_PATH}${segment}${search ? `?${search}` : ""}`
}

/**
 * The canonical address for a request to an old rankings path, to `/rank`
 * with a `?format=` query, or to College Policy's former `/rank/NDT` slug:
 * `/coaching/rankings?format=VCX&season=all-time` → `/rank/VCX?season=all-time`,
 * `/rank/NDT?season=2015` → `/rank/college-policy?season=2015`. `null` when
 * `pathname` + `search` is already canonical or is not a rankings address at
 * all.
 */
export function canonicalRankingsHref(pathname: string, search: string): string | null {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
  const params = new URLSearchParams(search)
  const queryFormat = params.get("format")?.trim() || null
  if (LEGACY_RANKINGS_PATHS.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
    return rankingsHref(queryFormat, params)
  }
  if (trimmed.toLowerCase() === RANKINGS_PATH && queryFormat) return rankingsHref(queryFormat, params)
  const pathFormat = rankingsFormatFromPath(trimmed)
  if (pathFormat) {
    // `/rank/VCX?format=NDT`: the path wins; drop the stray query key.
    // `/rank/vcx`: upper-case the segment so every link shares one address.
    // `/rank/NDT`: College Policy's public slug is `college-policy`.
    const segment = trimmed.slice(RANKINGS_PATH.length + 1)
    if (params.has("format") || segment !== rankingsPathSlug(pathFormat)) return rankingsHref(pathFormat, params)
  }
  return null
}
