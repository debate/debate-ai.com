/**
 * @fileoverview Public Policy resolutions shown on `/topics`. Rows are
 * extracted from
 * `packages/platform/debate-help-docs/dev-docs/topics/policy-topics.mdx`
 * (see `scripts/extract-docs-resolutions.mjs`) into
 * `src/data/policy-resolutions.json`.
 *
 * @module lib/policy-resolutions/policy-resolutions
 */

import rows from "../../data/policy-resolutions.json"

/** One public-policy resolution. */
export interface PolicyResolution {
  /** `Pol.N`, e.g. "Pol.1". */
  id: string
  /** 1-based number in the docs page. */
  source: number
  /** Policy area heading, e.g. "Nuclear Policy". */
  area: string
  /** Short heading under the area. */
  title: string
  /** The resolution, without the "Resolved:" prefix. */
  resolution: string
  /** Pro starting point (not shown on the default listing). */
  pro: string
  /** Con starting point (not shown on the default listing). */
  con: string
  /** Past NDT / HS policy topics listed for the area. */
  pastTopics: string
  /** The area's "best resolution" summary line. */
  bestResolution: string
}

export const POLICY_RESOLUTIONS: readonly PolicyResolution[] = rows as PolicyResolution[]

/** Areas in the order they first appear. */
export const POLICY_AREAS: readonly string[] = Array.from(new Set(POLICY_RESOLUTIONS.map((r) => r.area)))

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
}

/** Filters by area (`"all"` for every one) and a free-text query. */
export function searchPolicyResolutions(
  query: string,
  area: string = "all",
  resolutions: readonly PolicyResolution[] = POLICY_RESOLUTIONS,
): PolicyResolution[] {
  const words = normalize(query).split(" ").filter(Boolean)
  return resolutions.filter((r) => {
    if (area !== "all" && r.area !== area) return false
    if (words.length === 0) return true
    const haystack = normalize(
      [r.id, r.title, r.resolution, r.area, r.pro, r.con, r.pastTopics, r.bestResolution].join(" "),
    )
    return words.every((w) => haystack.includes(w))
  })
}

/** Groups by area, keeping first-seen order. */
export function groupPolicyResolutions(
  resolutions: readonly PolicyResolution[],
): { area: string; resolutions: PolicyResolution[] }[] {
  const groups = new Map<string, PolicyResolution[]>()
  for (const r of resolutions) {
    const list = groups.get(r.area)
    if (list) list.push(r)
    else groups.set(r.area, [r])
  }
  return Array.from(groups, ([area, list]) => ({ area, resolutions: list }))
}

/** Resolution count per area. */
export function countPolicyResolutions(
  resolutions: readonly PolicyResolution[] = POLICY_RESOLUTIONS,
): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const r of resolutions) counts[r.area] = (counts[r.area] ?? 0) + 1
  return counts
}
