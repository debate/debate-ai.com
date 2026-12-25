/**
 * Shared header and data cells for the upcoming and results tournament grids.
 * Column order: Name, Location, Debate schools, Debate teams, Speakers,
 * Debate, Speech, Date. Debate lists LD, PF, Policy and every other debate
 * code; Congress sits with the speech events because its entries are
 * individual speakers. Debate schools is the unique school-name count in
 * those debate divisions. Online tournaments show Online in Location; hybrid
 * tournaments show Hybrid plus the city. Both modes put the icon before the
 * label. Listing names wrap onto two or three lines inside the Name cell
 * (`TOURNAMENT_NAME_LINK_CLASS`) so a long title stays in that column.
 */

import type { ReactNode } from "react";
import { CalendarDays, Computer, MapPin, MonitorSmartphone } from "lucide-react";
import { csvParts, shortRangeDates, type UpcomingTournament } from "./client";
import {
  TOURNAMENT_GRID_COLUMNS,
  formatColumnLabel,
  teamsEnteredLabel,
  tournamentEntryCounts,
  tournamentFormatColumns,
  tournamentGridMode,
  tournamentLocation,
  tournamentLocationLabel,
} from "./tournament-grid";
import { csvParts } from "./client";

/** Data columns after the Name cell. */
export const TOURNAMENT_GRID_DATA_CELLS = TOURNAMENT_GRID_COLUMNS - 1;

/**
 * Name cell: keep a bounded column so a long tournament name wraps onto two
 * or three lines instead of sizing the cell to the unwrapped string. Overflow
 * is clipped so a leftover nowrap run cannot paint into Location.
 */
export const TOURNAMENT_NAME_CELL_CLASS = "w-[200px] max-w-[200px] min-w-0 overflow-hidden py-2 align-middle";

/** Heading wrapper beside the expand chevron; `flex-1` gives the name the cell's leftover width to wrap in. */
export const TOURNAMENT_NAME_WRAP_CLASS = "min-w-0 flex-1";

/**
 * Listing name link. `truncate` set `nowrap` on an inline `<a>`, and
 * `overflow: hidden` never applied, so names painted over Location. Wrap
 * instead, and keep the full name in the cell.
 */
export const TOURNAMENT_NAME_LINK_CLASS =
  "block min-w-0 max-w-full whitespace-normal break-words leading-snug";

/** Table header row shared by upcoming and results lists. */
export function TournamentGridHead() {
  return (
    <thead>
      <tr className="border-b text-left text-xs text-muted-foreground">
        <th className="w-[200px] max-w-[200px] min-w-0 overflow-hidden px-2 py-2 font-medium">Name</th>
        <th className="max-w-[120px] min-w-0 px-2 py-2 font-medium">Location</th>
        <th className="px-3 py-2 font-medium">Circuits</th>
        <th className="px-3 py-2 font-medium">Debate schools</th>
        <th className="px-3 py-2 font-medium">Debate teams</th>
        <th className="px-3 py-2 font-medium">Speakers</th>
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

/** The eight data cells after Name, in grid column order. */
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
  const counts = tournamentEntryCounts(tourn);
  // Without per-event counts, fall back to Tabroom's registered-school total.
  const schools = counts.teams == null ? teamsEnteredLabel(tourn) : "";
  const formats = tournamentFormatColumns(tourn);
  const when = dates || tourn.fullDates || tourn.dates || shortRangeDates(tourn.start, tourn.end) || "";
  return (
    <>
      <td className="max-w-[120px] min-w-0 px-2 py-2 text-xs text-muted-foreground">
        {label ? <TournamentLocationCell mode={mode} where={where} label={label} /> : "—"}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
        {tourn.circuits?.length ? (
          <span className="line-clamp-2" title={csvParts(tourn.circuits).join(", ")}>
            {csvParts(tourn.circuits).join(", ")}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground" data-grid-count="schools">
        {tourn.debateSchoolCount ?? "—"}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground" data-grid-count="teams">
        {counts.teams != null ? (
          counts.teams
        ) : schools ? (
          <span title="Schools registered (per-event entries not published yet)">{schools}</span>
        ) : (
          "—"
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground" data-grid-count="speakers">
        {counts.speakers ?? "—"}
      </td>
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
