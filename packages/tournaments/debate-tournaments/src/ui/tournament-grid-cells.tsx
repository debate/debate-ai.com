/**
 * Shared header and data cells for the upcoming and results tournament grids.
 * Column order: Name, Location, Teams entered, Formats, Date, Online / hybrid.
 */

import type { ReactNode } from "react";
import { CalendarDays, Computer, MapPin, MonitorSmartphone } from "lucide-react";
import { shortRangeDates, type UpcomingTournament } from "./client";
import {
  TOURNAMENT_GRID_COLUMNS,
  teamsEnteredLabel,
  tournamentFormatsLabel,
  tournamentLocation,
  tournamentModeLabel,
  tournamentModeOf,
} from "./tournament-grid";

/** Data columns after the Name cell. */
export const TOURNAMENT_GRID_DATA_CELLS = TOURNAMENT_GRID_COLUMNS - 1;

/** Table header row shared by upcoming and results lists. */
export function TournamentGridHead() {
  return (
    <thead>
      <tr className="border-b text-left text-xs text-muted-foreground">
        <th className="px-3 py-2 font-medium">Name</th>
        <th className="px-3 py-2 font-medium">Location</th>
        <th className="px-3 py-2 font-medium">Teams entered</th>
        <th className="px-3 py-2 font-medium">Formats</th>
        <th className="px-3 py-2 font-medium">Date</th>
        <th className="px-3 py-2 font-medium">Online / hybrid</th>
      </tr>
    </thead>
  );
}

/** The five data cells after Name, in grid column order. */
export function TournamentGridDataCells({
  tourn,
  dates,
}: {
  tourn: UpcomingTournament;
  /** Optional override when a caller already computed a date string. */
  dates?: string;
}) {
  const where = tournamentLocation(tourn);
  const teams = teamsEnteredLabel(tourn);
  const formats = tournamentFormatsLabel(tourn);
  const when = dates || tourn.fullDates || tourn.dates || shortRangeDates(tourn.start, tourn.end) || "";
  const mode = tournamentModeOf(tourn);
  return (
    <>
      <td className="px-3 py-2 text-xs text-muted-foreground">
        {where ? (
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">{where}</span>
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground">{teams || "—"}</td>
      <td className="max-w-[14rem] px-3 py-2 text-xs text-muted-foreground">
        {formats ? <span className="line-clamp-2" title={formats}>{formats}</span> : "—"}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
        {when ? (
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {when}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
        <TournamentModeCell mode={mode} />
      </td>
    </>
  );
}

function TournamentModeCell({ mode }: { mode: ReturnType<typeof tournamentModeOf> }) {
  if (!mode) return <span>—</span>;
  const Icon = mode === "online" ? Computer : MonitorSmartphone;
  return (
    <span className="inline-flex items-center gap-1" data-tournament-mode={mode}>
      <span>{tournamentModeLabel(mode)}</span>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </span>
  );
}

/** Empty cells spanning every column after Name (for nested event rows). */
export function TournamentGridSpacerCells({ children }: { children?: ReactNode }) {
  return <td colSpan={TOURNAMENT_GRID_DATA_CELLS}>{children}</td>;
}
