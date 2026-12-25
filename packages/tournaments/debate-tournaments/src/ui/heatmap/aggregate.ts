/**
 * Turn upcoming/recent tournament rows into state totals and city markers
 * for the tournaments heatmap. Size values come from Tabroom's `schoolCount`
 * (registered schools — the list's available size metric for "how big").
 */

import { csvParts, resultsCompletedAt, shortRangeDates, type UpcomingTournament } from "../client";
import { topFormatOf, type TopFormat } from "../top-formats";
import { UNKNOWN_STATE, stateKeyOf, type UsStateCode } from "../us-states";
import { coordinatesFor, loadCityCoordinates, STATE_CENTROIDS } from "./city-coordinates";

export { loadCityCoordinates, STATE_CENTROIDS };

/** One tournament plotted under a city bubble (for hover list + links). */
export interface HeatmapCityTournament {
  tournId: number;
  name: string;
  /** Compact date label for the hover list. */
  dates: string;
  /** True when the tournament has already finished → link to results. */
  past: boolean;
  schoolCount: number;
}

export interface HeatmapCity {
  /** Stable key: `city|ST`. */
  id: string;
  city: string;
  state: UsStateCode;
  coordinates: [number, number];
  /** Summed school/team counts at this city. */
  value: number;
  tournaments: number;
  /** Tournaments at this city, largest first. */
  items: HeatmapCityTournament[];
}

export interface HeatmapData {
  /** State postal code → summed school counts (US states only). */
  stateTotals: Map<string, number>;
  cities: HeatmapCity[];
  maxCityValue: number;
  maxStateValue: number;
}

/** School/team size for one tournament: `schoolCount`, or 1 when unknown so it still plots. */
export function tournamentTeamCount(t: Pick<UpcomingTournament, "schoolCount">): number {
  const n = Number(t.schoolCount);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Whether a tournament runs a top format, read from its `events` abbreviations
 * (and names when the token is verbose). College Policy rows are the
 * NDT/CEDA circuit, so a tournament also matches `college-policy` when one of
 * its `circuits` carries an NDT/CEDA token even if its event text says neither.
 * No filter → every tournament matches.
 */
export function tournamentMatchesFormat(
  t: Pick<UpcomingTournament, "events" | "name" | "circuits">,
  format: TopFormat | null | undefined,
): boolean {
  if (!format) return true;
  for (const abbr of csvParts(t.events)) {
    if (topFormatOf({ abbr, name: abbr }) === format) return true;
    if (topFormatOf({ abbr, name: t.name }) === format) return true;
  }
  // Fall back to scanning the tournament name when events are missing.
  if (csvParts(t.events).length === 0 && topFormatOf({ abbr: "", name: t.name }) === format) return true;
  if (format === "college-policy") {
    for (const circuit of csvParts(t.circuits)) {
      if (/ndt|ceda/i.test(circuit)) return true;
    }
  }
  return false;
}

type CitiesByState = Record<string, Record<string, [number, number]>>;

/** Whether a heatmap row should deep-link to results (finished) vs the invite page. */
export function heatmapTournamentIsPast(
  t: Pick<UpcomingTournament, "start" | "end">,
  now = Date.now(),
): boolean {
  const at = resultsCompletedAt(t);
  return !Number.isNaN(at) && at < now;
}

/** Compact label for a tournament row in the city hover list. */
export function heatmapTournamentDates(t: Pick<UpcomingTournament, "fullDates" | "dates" | "start" | "end">): string {
  return t.fullDates || t.dates || shortRangeDates(t.start, t.end) || "";
}

/**
 * Aggregate `tourns` into state fills and city markers. Rows that cannot be
 * placed in a US state are dropped (they stay in the picker's "Other" bucket).
 */
export function aggregateHeatmapData(
  tourns: readonly UpcomingTournament[],
  {
    format = null,
    gazetteer = {},
    now = Date.now(),
  }: { format?: TopFormat | null; gazetteer?: CitiesByState; now?: number } = {},
): HeatmapData {
  const stateTotals = new Map<string, number>();
  const byCity = new Map<string, HeatmapCity>();

  for (const t of tourns) {
    if (!tournamentMatchesFormat(t, format)) continue;
    if (stateKeyOf(t) === UNKNOWN_STATE) continue;
    const placed = coordinatesFor(t, gazetteer);
    if (!placed) continue;
    const value = tournamentTeamCount(t);
    stateTotals.set(placed.state, (stateTotals.get(placed.state) ?? 0) + value);
    const id = `${placed.city.toLowerCase()}|${placed.state}`;
    const item: HeatmapCityTournament = {
      tournId: t.tournId,
      name: t.name,
      dates: heatmapTournamentDates(t),
      past: heatmapTournamentIsPast(t, now),
      schoolCount: value,
    };
    const existing = byCity.get(id);
    if (existing) {
      existing.value += value;
      existing.tournaments += 1;
      existing.items.push(item);
    } else {
      byCity.set(id, {
        id,
        city: placed.city,
        state: placed.state,
        coordinates: placed.coordinates,
        value,
        tournaments: 1,
        items: [item],
      });
    }
  }

  const cities = [...byCity.values()]
    .map((city) => ({
      ...city,
      items: [...city.items].sort((a, b) => b.schoolCount - a.schoolCount || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.value - a.value);
  const maxCityValue = cities.reduce((m, c) => Math.max(m, c.value), 0);
  const maxStateValue = [...stateTotals.values()].reduce((m, v) => Math.max(m, v), 0);
  return { stateTotals, cities, maxCityValue, maxStateValue };
}

/** Marker radius from a value: `min + (max-min) * sqrt(value/maxValue)`. */
export function bubbleRadius(value: number, maxValue: number, min = 3, max = 14): number {
  if (maxValue <= 0 || value <= 0) return min;
  return min + (max - min) * Math.sqrt(value / maxValue);
}

/** Choropleth fill from a state total; empty states use `empty`. */
export function stateFill(value: number | undefined, maxValue: number, empty = "#e8eef5"): string {
  if (value == null || value <= 0 || maxValue <= 0) return empty;
  const t = Math.min(1, value / maxValue);
  // Steel blue ramp — avoids the purple/indigo AI-default look.
  const stops = ["#d7e4f2", "#a8c4e0", "#6f9bc7", "#3d6fa0", "#1f4e7a"];
  const i = Math.min(stops.length - 1, Math.floor(t * stops.length));
  return stops[i];
}

/** City label helper kept next to aggregation for tests / aria. */
export function heatmapCityLabel(city: HeatmapCity): string {
  const teams = `${city.value} ${city.value === 1 ? "team" : "teams"}`;
  const tourns = `${city.tournaments} ${city.tournaments === 1 ? "tournament" : "tournaments"}`;
  return `${city.city}, ${city.state}: ${teams} · ${tourns}`;
}

/** Href target for a city-bubble tournament: results when past, invite otherwise. */
export function heatmapTournamentHref(
  item: Pick<HeatmapCityTournament, "tournId" | "past">,
  hrefs: { tournament: (id: number) => string; results: (id: number) => string },
): string {
  return item.past ? hrefs.results(item.tournId) : hrefs.tournament(item.tournId);
}
