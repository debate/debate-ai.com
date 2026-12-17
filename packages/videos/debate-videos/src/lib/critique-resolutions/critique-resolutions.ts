/**
 * @fileoverview Critique Questions belief resolutions shown on `/topics`.
 * Rows are extracted from
 * `packages/platform/debate-help-docs/dev-docs/topics/critique-topics.mdx`
 * (see `scripts/extract-docs-resolutions.mjs`) into
 * `src/data/critique-resolutions.json`.
 *
 * @module lib/critique-resolutions/critique-resolutions
 */

import rows from "../../data/critique-resolutions.json"

/** One critique / belief resolution. */
export interface CritiqueResolution {
  /** `Crit.N`, e.g. "Crit.1". */
  id: string
  /** 1-based number in the docs page. */
  source: number
  /** Section heading from the docs, e.g. "Power, Freedom, and Emancipation". */
  section: string
  /** Short heading under the section. */
  title: string
  /** The resolution, without the "Resolved:" prefix. */
  resolution: string
  /** Affirmative starting point (not shown on the default listing). */
  affirmative: string
  /** Negative starting point (not shown on the default listing). */
  negative: string
}

export const CRITIQUE_RESOLUTIONS: readonly CritiqueResolution[] = rows as CritiqueResolution[]

/** Sections in the order they first appear. */
export const CRITIQUE_SECTIONS: readonly string[] = Array.from(
  new Set(CRITIQUE_RESOLUTIONS.map((r) => r.section)),
)

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim()
}

/** Filters by section (`"all"` for every one) and a free-text query. */
export function searchCritiqueResolutions(
  query: string,
  section: string = "all",
  resolutions: readonly CritiqueResolution[] = CRITIQUE_RESOLUTIONS,
): CritiqueResolution[] {
  const words = normalize(query).split(" ").filter(Boolean)
  return resolutions.filter((r) => {
    if (section !== "all" && r.section !== section) return false
    if (words.length === 0) return true
    const haystack = normalize(
      [r.id, r.title, r.resolution, r.section, r.affirmative, r.negative].join(" "),
    )
    return words.every((w) => haystack.includes(w))
  })
}

/** Groups by section, keeping first-seen order. */
export function groupCritiqueResolutions(
  resolutions: readonly CritiqueResolution[],
): { section: string; resolutions: CritiqueResolution[] }[] {
  const groups = new Map<string, CritiqueResolution[]>()
  for (const r of resolutions) {
    const list = groups.get(r.section)
    if (list) list.push(r)
    else groups.set(r.section, [r])
  }
  return Array.from(groups, ([section, list]) => ({ section, resolutions: list }))
}

/** Resolution count per section. */
export function countCritiqueResolutions(
  resolutions: readonly CritiqueResolution[] = CRITIQUE_RESOLUTIONS,
): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const r of resolutions) counts[r.section] = (counts[r.section] ?? 0) + 1
  return counts
}
