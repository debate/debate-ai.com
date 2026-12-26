/**
 * Shared header and data cells for the upcoming and results tournament grids.
 * Column order: Name, Location, Debate schools, Debate teams, Debate,
 * Speakers, Speech, Date. Debate lists LD, PF, Policy and every other debate
 * code; Congress sits with the speech events because its entries are
 * individual speakers. Debate schools is the unique school-name count in
 * those debate divisions. Online tournaments show Online in Location; hybrid
 * tournaments show Hybrid plus the city. Both modes put the icon before the
 * label. Listing names wrap onto two or three lines inside the Name cell
 * (`TOURNAMENT_NAME_LINK_CLASS`) so a long title stays in that column.
 */

import type { ReactNode } from "react";
import { CalendarDays, ChevronDown, ChevronUp, Computer, MapPin, MonitorSmartphone } from "lucide-react";
import { csvParts, shortRangeDates, type UpcomingTournament } from "./client";
import {
  TOURNAMENT_GRID_COLUMNS,
  TOURNAMENT_GRID_COLUMN_KEYS,
  TOURNAMENT_GRID_COLUMN_LABELS,
  type TournamentGridColumnKey,
  formatColumnLabel,
  teamsEnteredLabel,
  tournamentEntryCounts,
  tournamentFormatColumns,
  tournamentGridMode,
  tournamentLocation,
  tournamentLocationLabel,
} from "./tournament-grid";
import type { TournamentGridSort } from "./tournament-grid-sort";
import { ColumnResizeHandle } from "./grid/ColumnResizeHandle";

/** Data columns after the Name cell. */
export const TOURNAMENT_GRID_DATA_CELLS = TOURNAMENT_GRID_COLUMNS - 1;

/**
 * Name cell: keep a bounded column so a long tournament name wraps onto two
 * or three lines instead of sizing the cell to the unwrapped string. Overflow
 * is clipped so a leftover nowrap run cannot paint into Location.
 */
export const TOURNAMENT_NAME_CELL_CLASS = "w-[200px] max-w-[200px] min-w-0 overflow-hidden py-2 align-middle";

/** Circuits cell: a narrow column with tight padding. */
export const TOURNAMENT_CIRCUITS_CELL_CLASS = "min-w-0 overflow-hidden px-1.5 py-2 text-xs text-muted-foreground";

/** Circuit tags wrap onto at most three lines; the full list stays in the hover title. */
export const TOURNAMENT_CIRCUITS_TEXT_CLASS = "line-clamp-3 whitespace-normal break-words leading-tight";

/** Heading wrapper beside the expand chevron; `flex-1` gives the name the cell's leftover width to wrap in. */
export const TOURNAMENT_NAME_WRAP_CLASS = "min-w-0 flex-1";

/**
 * Listing name link. `truncate` set `nowrap` on an inline `<a>`, and
 * `overflow: hidden` never applied, so names painted over Location. Wrap
 * instead, and keep the full name in the cell.
 */
export const TOURNAMENT_NAME_LINK_CLASS =
  "block min-w-0 max-w-full whitespace-normal break-words leading-snug";

/**
 * Column sort state plus the click handler. The sort cycles asc/desc for the
 * clicked column and asc for a new column.
 */
export interface TournamentGridSortProps {
  sort: TournamentGridSort;
  onToggleSort: (key: TournamentGridColumnKey) => void;
}

/** The table's column widths. */
export interface TournamentGridWidths extends Record<TournamentGridColumnKey, number> {}

/**
 * The table header row shared by upcoming and results lists. Every column
 * header is clickable to cycle its sort (asc, then desc) and shows a drag
 * handle on its right edge to resize the column.
 */
export function TournamentGridHead({
  sort,
  onToggleSort,
  widths,
  startResize,
}: TournamentGridSortProps & {
  widths: TournamentGridWidths;
  startResize: (key: TournamentGridColumnKey, clientX: number) => void;
}) {
  return (
    <thead>
      <tr className="border-b text-left text-xs text-muted-foreground">
        {TOURNAMENT_GRID_COLUMN_KEYS.map((key) => {
          const active = sort.key === key;
          return (
            <th
              key={key}
              scope="col"
              className="relative min-w-0 overflow-hidden px-2 py-2 font-medium"
              style={{ width: widths[key] }}
              aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
            >
              <button
                type="button"
                onClick={() => onToggleSort(key)}
                title={`Sort by ${TOURNAMENT_GRID_COLUMN_LABELS[key]}`}
                className="inline-flex items-center gap-0.5 select-none hover:text-foreground"
              >
                {TOURNAMENT_GRID_COLUMN_LABELS[key]}
                {active ? (
                  sort.dir === "asc" ? (
                    <ChevronUp className="h-3 w-3" aria-hidden />
                  ) : (
                    <ChevronDown className="h-3 w-3" aria-hidden />
                  )
                ) : null}
              </button>
              <ColumnResizeHandle onResizeStart={(clientX) => startResize(key, clientX)} />
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

/** The table's column widths as a `<colgroup>`, so data cells follow. */
export function TournamentGridColgroup({ widths }: { widths: Record<TournamentGridColumnKey, number> }) {
  return (
    <colgroup>
      {TOURNAMENT_GRID_COLUMN_KEYS.map((key) => (
        <col key={key} style={{ width: widths[key] }} />
      ))}
    </colgroup>
  );
}

function FormatCell({ codes }: { codes: readonly string[] }) {
  const label = formatColumnLabel(codes);
  return (
    <td className="px-3 py-2 text-xs text-muted-foreground">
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
      <td className="min-w-0 px-2 py-2 text-xs text-muted-foreground">
        {label ? <TournamentLocationCell mode={mode} where={where} label={label} /> : "—"}
      </td>
      <td className={TOURNAMENT_CIRCUITS_CELL_CLASS}>
        {tourn.circuits?.length ? (
          <span className={TOURNAMENT_CIRCUITS_TEXT_CLASS} title={csvParts(tourn.circuits).join(", ")}>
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
      <FormatCell codes={formats.debate} />
      <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-muted-foreground" data-grid-count="speakers">
        {counts.speakers ?? "—"}
      </td>
      <FormatCell codes={formats.speech} />
      <td className="px-3 py-2 text-xs text-muted-foreground">
        {when ? (
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <DateColumn text={when} />
          </span>
        ) : (
          "—"
        )}
      </td>
    </>
  );
}

/** Month on line one, day range on line two ("Dec" then "23-24"). */
function DateColumn({ text }: { text: string }) {
  const space = text.indexOf(" ");
  const month = space === -1 ? text : text.slice(0, space);
  const rest = space === -1 ? "" : text.slice(space).trim();
  return (
    <span className="flex flex-col gap-0.5 leading-tight" data-testid="date-column">
      <span data-testid="date-month">{month}</span>
      {rest ? <span className="text-[10px]" data-testid="date-range">{rest}</span> : null}
    </span>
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
      <span className="min-w-0 line-clamp-2">{where}</span>
    </span>
  );
}

/** Empty cells spanning every column after Name (for nested event rows). */
export function TournamentGridSpacerCells({ children }: { children?: ReactNode }) {
  return <td colSpan={TOURNAMENT_GRID_DATA_CELLS}>{children}</td>;
}
