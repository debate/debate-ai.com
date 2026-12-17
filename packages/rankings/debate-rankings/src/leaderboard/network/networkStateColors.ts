/**
 * @fileoverview The "Who debated whom" graph's "Color by: State" mode: each
 * node takes the color of its school's US state, with a gray "Unknown" for
 * schools whose state is not on record, and a compact legend of the states
 * in the graph.
 *
 * A school's state comes from its round data when the source records one
 * (Tabroom's entry list, the NPDL region), else from the bundled school info
 * and the state tags and records `inferSchoolState` reads.
 * @module @debate-ai/rankings/leaderboard/network/networkStateColors
 */

import type { RankingEntry } from "../../types"

/** Gray for a school with no known state. */
export const UNKNOWN_STATE_COLOR = "#9ca3af"

/**
 * Distinct colors handed out to the graph's states, most common state first,
 * so the states that fill the graph are the easiest to tell apart.
 */
export const STATE_PALETTE = [
  "#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d",
  "#ca8a04", "#4f46e5", "#0d9488", "#be123c", "#7c3aed", "#15803d", "#c2410c", "#0369a1",
  "#a21caf", "#4d7c0f", "#b45309", "#1d4ed8",
]

/** A color for a state past the palette: a hue from its code, so it is the same on every load. */
function hashedColor(state: string): string {
  let h = 0
  for (const c of state) h = (h * 31 + c.charCodeAt(0)) % 360
  return `hsl(${h}, 55%, 45%)`
}

/** A legend row: a state (or `null` for Unknown), its color and how many nodes it has. */
export interface StateLegendItem {
  state: string | null
  color: string
  count: number
}

/** Node colors by state and the legend for them. */
export interface StateColoring {
  /** Color of each node, by node index. */
  colors: string[]
  /** States most nodes first (ties alphabetical), Unknown last. */
  legend: StateLegendItem[]
}

/**
 * Colors nodes by state. `states[i]` is node `i`'s state, or `null` when
 * unknown.
 */
export function colorByState(states: readonly (string | null)[]): StateColoring {
  const counts = new Map<string, number>()
  let unknown = 0
  for (const state of states) {
    if (state) counts.set(state, (counts.get(state) ?? 0) + 1)
    else unknown++
  }
  const ordered = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const color = new Map(ordered.map(([state], i) => [state, STATE_PALETTE[i] ?? hashedColor(state)]))
  const legend: StateLegendItem[] = ordered.map(([state, count]) => ({ state, color: color.get(state)!, count }))
  if (unknown) legend.push({ state: null, color: UNKNOWN_STATE_COLOR, count: unknown })
  return { colors: states.map((state) => (state ? color.get(state)! : UNKNOWN_STATE_COLOR)), legend }
}

/** Finds an entry's state: the one its data carries, else a lookup by school. */
export type EntryState = (entry: RankingEntry) => string | null

/** City and state under a node's school name in the hover/pinned card, or `null` when unknown. */
export type EntryLocation = (entry: RankingEntry) => string | null

/** The state lookup and the states' full names, for the legend's tooltips. */
export interface StateLookup {
  stateOf: EntryState
  /** Compact `"City, ST"` (or whichever part is known) for Who-debated tooltips. */
  locationOf: EntryLocation
  names: Readonly<Record<string, string>>
}

/**
 * Compact location for a Who-debated tooltip: `"Atlanta, GA"`, `"GA"`, or
 * `"Atlanta"`. Full state names are left to school pages.
 */
export function formatTooltipLocation(location: { city: string | null; state: string | null }): string | null {
  const parts = [location.city?.trim() || null, location.state || null].filter(Boolean)
  return parts.length ? parts.join(", ") : null
}

/**
 * The default lookup: `entry.state`, else the school info lookup, loaded on
 * first use so the graph's chunk does not carry the school lists. Also
 * builds the city/state line the graph cards show under the school name.
 */
export async function loadEntryState(): Promise<StateLookup> {
  const [{ schoolInfo }, { normalizeStateCode, US_STATE_NAMES }] = await Promise.all([
    import("../../schools/school-info"),
    import("../../schools/school-location"),
  ])
  return {
    stateOf: (entry) => normalizeStateCode(entry.state) ?? schoolInfo(entry.school).state,
    // Keep the school's city even when the entry carries a state code — that
    // code is the school region, not an owner override that should blank the city.
    locationOf: (entry) => {
      const info = schoolInfo(entry.school)
      return formatTooltipLocation({
        city: info.city,
        state: normalizeStateCode(entry.state) ?? info.state,
      })
    },
    names: US_STATE_NAMES,
  }
}
