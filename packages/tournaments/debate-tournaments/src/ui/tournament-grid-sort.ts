/**
 * Sorting for the upcoming / results tournament grids. Every column header
 * clicks to sort: the first click sorts ascending, the next toggles
 * descending, and clicking a different column starts ascending there.
 */

import { csvParts, tournamentTime, type UpcomingTournament } from "./client";
import {
  tournamentEntryCounts,
  tournamentFormatColumns,
  tournamentLocationLabel,
  type TournamentGridColumnKey,
} from "./tournament-grid";

export type TournamentGridSortDir = "asc" | "desc";

export interface TournamentGridSort {
  key: TournamentGridColumnKey | null;
  dir: TournamentGridSortDir | null;
}

export const DEFAULT_TOURNAMENT_GRID_SORT: TournamentGridSort = { key: null, dir: null };

/** The next sort state after clicking `key`: asc for a new column, asc/desc toggled otherwise. */
export function nextTournamentGridSort(
  sort: TournamentGridSort,
  key: TournamentGridColumnKey,
): TournamentGridSort {
  if (sort.key === key) {
    return { key, dir: sort.dir === "asc" ? "desc" : "asc" };
  }
  return { key, dir: "asc" };
}

/** The value a column sorts on. Text sorts lexicographically, counts/dates numerically. */
export function tournamentGridSortValue(
  tourn: UpcomingTournament,
  key: TournamentGridColumnKey,
): string | number {
  switch (key) {
    case "name":
      return tourn.name;
    case "location":
      return tournamentLocationLabel(tourn);
    case "circuits":
      return csvParts(tourn.circuits).join(", ");
    case "schools":
      return tourn.debateSchoolCount ?? -1;
    case "teams": {
      const counts = tournamentEntryCounts(tourn);
      if (counts.teams != null) return counts.teams;
      const registered = Number(tourn.schoolCount);
      return Number.isFinite(registered) ? registered : -1;
    }
    case "speakers":
      return tournamentEntryCounts(tourn).speakers ?? -1;
    case "debate":
      return tournamentFormatColumns(tourn).debate.join(", ");
    case "speech":
      return tournamentFormatColumns(tourn).speech.join(", ");
    case "date":
      return tournamentTime(tourn.start);
    default:
      return "";
  }
}

/** Rows sorted by the active column; a copy is returned and unsorted input stays in place. */
export function sortTournamentGridRows<T extends UpcomingTournament>(
  tourns: readonly T[],
  sort: TournamentGridSort,
): T[] {
  const rows = [...tourns];
  if (!sort.key || !sort.dir) return rows;
  const { key, dir } = sort;
  const sign = dir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    const va = tournamentGridSortValue(a, key);
    const vb = tournamentGridSortValue(b, key);
    const order =
      typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va).localeCompare(String(vb));
    return order * sign;
  });
  return rows;
}
