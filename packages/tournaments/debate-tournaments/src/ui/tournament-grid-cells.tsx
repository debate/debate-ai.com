/**
 * Shared header and data cells for the upcoming and results tournament grids.
 * Column order: Name, Location, Teams entered, LD / PF, Debate, Speech, Date.
 * Online tournaments show Online in Location; hybrid tournaments show Hybrid
 * plus the city. Both modes put the icon before the label.
 */

import type { ReactNode } from "react";
import { CalendarDays, Computer, MapPin, MonitorSmartphone } from "lucide-react";
import { shortRangeDates, type UpcomingTournament } from "./client";
import {
  TOURNAMENT_GRID_COLUMNS,
  formatColumnLabel,
  teamsEnteredLabel,
  tournamentFormatColumns,
  tournamentGridMode,
  tournamentLocation,
  tournamentLocationLabel,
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
        <th className="px-3 py-2 font-medium">LD / PF</th>
        <th className="px-3 py-2 font-medium">Debate</th>
        <th className="px-3 py-2 font-medium">Speech</th>
        <th className="px-3 py-2 font-medium">Date</th>
      </tr>
    </thead>
  );
}

function FormatCell({ codes }: { codes: readonly string[] }) {
  const label = formatColumnLabel(codes);
  return (
    <td className="max-w-[10rem] px-3 py-2 text-xs text-muted-foreground">
      {label ? (
        <span className="line-clamp-2" title={label}>
          {label}
        </span>
      ) : (
        "—"
      )}
    </td>
  );
}

/** The six data cells after Name, in grid column order. */
export function TournamentGridDataCells({
  tourn,
  dates,
}: {
  tourn: UpcomingTournament;
  /** Optional override when a caller already computed a date string. */
  dates?: string;
}) {
  const mode = tournamentGridMode(tourn);
  const where = tournamentLocation(tourn);
  const label = tournamentLocationLabel(tourn);
  const teams = teamsEnteredLabel(tourn);
  const formats = tournamentFormatColumns(tourn);
  const when = dates || tourn.fullDates || tourn.dates || shortRangeDates(tourn.start, tourn.end) || "";
  return (
    <>
      <td className="px-3 py-2 text-xs text-muted-foreground">
        {label ? <TournamentLocationCell mode={mode} where={where} label={label} /> : "—"}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground">{teams || "—"}</td>
      <FormatCell codes={formats.ldpf} />
      <FormatCell codes={formats.debate} />
      <FormatCell codes={formats.speech} />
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
    </>
  );
}

function TournamentLocationCell({
  mode,
  where,
  label,
}: {
  mode: ReturnType<typeof tournamentGridMode>;
  where: string;
  label: string;
}) {
  if (mode) {
    const Icon = mode === "online" ? Computer : MonitorSmartphone;
    return (
      <span className="inline-flex items-center gap-1" data-tournament-mode={mode}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{where}</span>
    </span>
  );
}

/** Empty cells spanning every column after Name (for nested event rows). */
export function TournamentGridSpacerCells({ children }: { children?: ReactNode }) {
  return <td colSpan={TOURNAMENT_GRID_DATA_CELLS}>{children}</td>;
}
