/**
 * Shared final-places helpers and a compact top-elim list used by the
 * tournament results hub (and the same shape Recent Results / upcoming
 * previews already show from Tabroom Final Places sets).
 */

import type { ResultSet } from "./client";

export type PlaceRow = NonNullable<ResultSet["results"]>[number];

export const placeOf = (row: PlaceRow) => row.place ?? (row.rank != null ? String(row.rank) : "");

export const placeNumber = (row: PlaceRow) => {
  const n = Number.parseInt(placeOf(row), 10);
  return Number.isNaN(n) ? Number.POSITIVE_INFINITY : n;
};

/**
 * Champion through semis on the results hub — enough to name the finalists
 * without crowding a division card on mobile. Full places stay one click away.
 */
export const TOP_ELIM_PLACES_SHOWN = 4;

/** Recent-results / preview lists can show a longer slice of the same set. */
export const FINAL_PLACES_PREVIEW_SHOWN = 8;

/** Rows sorted by place ascending, capped at `limit`. */
export function topPlacedRows(results: PlaceRow[] | null | undefined, limit: number): PlaceRow[] {
  return [...(results ?? [])].sort((a, b) => placeNumber(a) - placeNumber(b)).slice(0, limit);
}

/** One placed entry: code, optional name, school. */
export function PlaceEntryLabel({ row }: { row: PlaceRow }) {
  return (
    <span className="min-w-0 truncate">
      <span className="font-medium">{row.Entry?.code}</span>
      {row.Entry?.name && row.Entry.name !== row.Entry.code ? <span className="text-muted-foreground"> {row.Entry.name}</span> : null}
      {row.School?.name ? <span className="text-muted-foreground"> · {row.School.name}</span> : null}
    </span>
  );
}

/**
 * Compact ordered list of top elim places from a Final Places (or equivalent)
 * result set. Returns null when there are no rows to show.
 */
export function TopElimPlaces({
  results,
  limit = TOP_ELIM_PLACES_SHOWN,
  heading = "Top places",
}: {
  results: PlaceRow[] | null | undefined;
  limit?: number;
  heading?: string;
}) {
  const rows = topPlacedRows(results, limit);
  if (rows.length === 0) return null;
  return (
    <div className="border-b px-4 py-3" data-top-elim-places="">
      <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{heading}</h4>
      <ol className="space-y-0.5 text-xs" data-final-places="">
        {rows.map((row, i) => (
          <li key={row.Entry?.id ?? i} className="flex gap-2">
            <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">{placeOf(row)}</span>
            <PlaceEntryLabel row={row} />
          </li>
        ))}
      </ol>
    </div>
  );
}
