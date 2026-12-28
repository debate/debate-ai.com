"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { Coins, History, Plus, Search, ShieldCheck, Trophy } from "lucide-react";
import { DEMO_TOURN_ID } from "../../host/demo-account";
import { FramedOverlay } from "../FramedOverlay";
import { DebateMajorsCalendar } from "../majors";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../dropdown-menu";
import { Badge, Card, Input, buttonVariants } from "../primitives";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "../select";
import { Empty, Loaded, useApi, useTournaments, type LinkLike } from "../shared";
import { TournamentJudgeMenu } from "../TournamentJudgeMenu";
import { RECENT_RESULTS_DAYS, csvParts, csvText, type ActiveCircuit, type OwnedTournament, type UpcomingTournament } from "../client";
import type { TournamentHrefs } from "../../routes";
import { RecentResultsSection } from "./RecentResults";
import { UpcomingTournamentRow } from "./UpcomingTournamentPreview";
import { StatePickerPanel, StatePickerTrigger } from "./StatePicker";
import { TournamentGridColgroup, TournamentGridHead } from "../tournament-grid-cells";
import { TOURNAMENT_GRID_DEFAULT_WIDTHS, type TournamentGridColumnKey } from "../tournament-grid";
import {
  DEFAULT_TOURNAMENT_GRID_SORT,
  nextTournamentGridSort,
  sortTournamentGridRows,
  type TournamentGridSort,
} from "../tournament-grid-sort";
import { useResizableColumns } from "../grid/useResizableColumns";
import { UNKNOWN_STATE, normalizeUsState, stateCounts, stateKeyOf } from "../us-states";

/**
 * Upcoming tournaments, as on Tournament Admin's front page (`/pages/invite/upcoming`):
 * the ones hosted on this site (the demo among them) first, then live Tabroom's.
 * The demo tournament is reachable from the Demo admin button beside
 * "Host Tournament" rather than listed here, so it does not clutter the list
 * while it is underway. Tabroom's own site has its own sidebar row, so it is not
 * framed from here.
 *
 * Controls live in a sticky floating top bar — one compact row for actions
 * and filters (More Tools, Host, Judges, the circuit filter, the States
 * toggle, Results, and search), with the expanded States chip grid + heatmap
 * opening full-width directly beneath the row when toggled.
 * The "More Tools" dropdown collects the extra tools: Debate Majors (its
 * season calendar overlay), the Demo admin, and Prediction Markets.
 * No page title or description. Above the list, in upcoming mode, sits
 * "Recent results": tournaments whose results finished in the last
 * {@link RECENT_RESULTS_DAYS} days (see `RecentResults`). The bar's Results
 * button swaps the list for past tournaments with published results (last 60
 * days); while a search query is typed there, the list searches the whole
 * history of past tournaments (see `pastAll`), not just the last 60 days.
 * Upcoming rows expand when pairings or elim results are posted (see
 * `UpcomingTournamentPreview`). Upcoming rows carry their circuits, so that
 * filter runs here; past rows do not, so a circuit there is sent upstream by
 * id (see `pastTournaments`).
 */

/** Play-money prediction markets board (also a Coach Workspace tab). */
export const PREDICTION_MARKETS_HREF = "/practice/predictions";
export function UpcomingTournamentsPage() {
  const { client, hrefs, Link } = useTournaments();
  const [reload, setReload] = useState(0);
  const upcoming = useApi(`upcoming:${reload}`, (signal) => client.upcoming(signal));
  // The tournaments the signed-in user hosts, for the button beside
  // "Host Tournament". A signed-out user's 401 reads as hosting none,
  // so the button simply stays off rather than erroring the page.
  const hosted = useApi(`hosted:${reload}`, (signal) => client.myTournaments(signal));
  const ownedIds = useMemo(
    () => new Set(hosted.status === "ready" ? hosted.data.tournaments.map((tourn) => tourn.id) : []),
    [hosted],
  );
  const [query, setQuery] = useState("");
  // Stable for the history fetch, so rows fetched once stay valid.
  const now = useMemo(() => new Date(), []);
  const [majorsOpen, setMajorsOpen] = useState(false);
  const [states, setStates] = useState<string[]>([]);
  const [statesOpen, setStatesOpen] = useState(false);
  const statesPanelId = useId();
  const [circuit, setCircuit] = useState("");
  const [showResults, setShowResults] = useState(false);
  const circuits = useApi("circuits", (signal) => client.activeCircuits(signal).catch(() => [] as ActiveCircuit[]));
  const activeCircuit =
    circuit && circuits.status === "ready"
      ? circuits.data.find((c) => c.abbr.toUpperCase() === circuit.toUpperCase()) ?? null
      : null;
  const past = useApi(showResults ? `past:${reload}:${circuit}:${circuits.status}` : "past:off", (signal) =>
    showResults && !(circuit && circuits.status === "loading")
      ? circuit && !activeCircuit
        ? Promise.resolve([] as UpcomingTournament[])
        : client.pastTournaments({ circuit: activeCircuit, now, signal })
      : Promise.resolve([] as UpcomingTournament[]),
  );
  // The whole history of past tournaments with published results, for search
  // in Results mode: while a query is typed, the list searches these rows
  // rather than just the last 60 days. Fetched once (its key does not hold the
  // query, so keystrokes reuse the same rows) and filtered by the query
  // client-side.
  const pastAll = useApi(
    showResults && query ? `past:all:${reload}` : "past:all:off",
    (signal) =>
      showResults && query && circuits.status !== "loading"
        ? client.pastTournaments({ days: null, now, signal })
        : Promise.resolve([] as UpcomingTournament[]),
  );
  // Tournaments whose results finished in the last RECENT_RESULTS_DAYS days, listed first. The
  // window is in the key so a changed window is never served stale rows.
  // Like the Results list, a circuit is sent upstream by id.
  const recent = useApi(`recent:${reload}:${RECENT_RESULTS_DAYS}:${circuit}:${circuits.status}`, (signal) =>
    circuit && circuits.status === "loading"
      ? new Promise<UpcomingTournament[]>(() => undefined)
      : circuit && !activeCircuit
        ? Promise.resolve([] as UpcomingTournament[])
        : client.recentResults({ circuit: activeCircuit, signal }).catch(() => [] as UpcomingTournament[]),
  );
  const recentRows = useMemo(
    () => (recent.status === "ready" ? filterTournaments(recent.data.filter((t) => t.tournId !== DEMO_TOURN_ID), { query, states }) : []),
    [recent, query, states],
  );
  const rows = showResults ? (query ? pastAll : past) : upcoming;
  const circuitOptions = useMemo(
    () =>
      circuitChoices(
        circuits.status === "ready" ? circuits.data : [],
        // Results rows carry no circuit tags, so that list keeps the season
        // counts. Upcoming hides circuits with none of the rows on screen.
        // The demo tournament is kept off the list, so it does not count.
        showResults || upcoming.status !== "ready"
          ? null
          : upcoming.data.filter((t) => t.tournId !== DEMO_TOURN_ID),
      ),
    [circuits, upcoming, showResults],
  );
  // The picker offers the states of the list being shown, as narrowed by the
  // search and circuit, so each count says how many rows picking that state adds.
  const stateOptions = useMemo(() => {
    const listed = rows.status === "ready" ? rows.data.filter((t) => t.tournId !== DEMO_TOURN_ID) : [];
    return stateCounts(filterTournaments(listed, { query, circuit: showResults ? "" : circuit }), states);
  }, [rows, query, circuit, showResults, states]);
  // Heatmap when the state picker is open: recent results plus upcoming,
  // deduped by tournId, narrowed by the same search/circuit as the list.
  const heatmapTourns = useMemo(() => {
    const merged = new Map<number, UpcomingTournament>();
    const add = (list: UpcomingTournament[]) => {
      for (const t of list) {
        if (t.tournId === DEMO_TOURN_ID) continue;
        if (!merged.has(t.tournId)) merged.set(t.tournId, t);
      }
    };
    if (recent.status === "ready") add(recent.data);
    if (upcoming.status === "ready") add(upcoming.data);
    return filterTournaments([...merged.values()], { query, circuit });
  }, [recent, upcoming, query, circuit]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4 p-4 md:p-6">
      <div
        data-tournaments-toolbar=""
        className="sticky top-0 z-20 -mx-4 border-b bg-background/90 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/75 md:-mx-6 md:px-6"
      >
        <div
          data-tournaments-controls=""
          className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto sm:gap-1.5"
        >
          <DropdownMenu>
            <DropdownMenuTrigger
              title="More tools"
              aria-label="More Tools"
              className={buttonVariants({ variant: "outline", size: "xs", className: "shrink-0" })}
            >
              More Tools
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-[13rem]">
              <DropdownMenuItem
                onSelect={() => setMajorsOpen(true)}
                title="Debate Majors"
                aria-label="Debate Majors"
              >
                <Trophy aria-hidden />
                Majors
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={hrefs.admin(DEMO_TOURN_ID)} title="Demo admin" aria-label="Demo admin">
                  <ShieldCheck aria-hidden />
                  Demo
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  href={PREDICTION_MARKETS_HREF}
                  title="Prediction Markets — bet play-money points on debates, winners and ratings"
                  aria-label="Prediction Markets"
                >
                  <Coins aria-hidden />
                  Markets
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {hosted.status === "ready" && hosted.data.tournaments.length > 0 && (
            <HostedTournamentButton tournaments={hosted.data.tournaments} hrefs={hrefs} Link={Link} />
          )}
          <Link
            href={hrefs.host()}
            title="Host Tournament"
            aria-label="Host Tournament"
            className={buttonVariants({ size: "xs", className: "shrink-0" })}
          >
            <Plus aria-hidden />
            Host
          </Link>
          <TournamentJudgeMenu size="xs" />
          <Select value={circuit || ALL} onValueChange={(v) => setCircuit(v === ALL ? "" : v)}>
            <SelectTrigger size="xs" aria-label="Filter by circuit" title="Filter by circuit" className="w-[5.5rem] shrink-0 sm:w-[6.75rem]">
              <SelectValue>{circuitLabel(circuit, circuitOptions)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-w-[22rem]">
              <SelectItem value={ALL}>All circuits</SelectItem>
              {circuitOptions.length > 0 && <SelectSeparator />}
              {circuitOptions.map((c) => (
                <SelectItem key={c.abbr} value={c.abbr} title={c.name}>
                  {circuitChoiceLabel(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <StatePickerTrigger
            open={statesOpen}
            onToggle={() => setStatesOpen((o) => !o)}
            panelId={statesPanelId}
            selected={states}
            onClear={() => setStates([])}
          />
          <button
            type="button"
            onClick={() => setShowResults((on) => !on)}
            aria-pressed={showResults}
            title={showResults ? "Back to upcoming tournaments" : "Past tournaments with published results"}
            className={buttonVariants({ variant: showResults ? "default" : "outline", size: "xs", className: "shrink-0" })}
          >
            <History aria-hidden />
            Results
          </button>
          <label className="relative min-w-[7rem] flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label="Search tournaments"
              className="h-7 px-2 pl-7 text-xs md:text-xs"
            />
          </label>
        </div>
        {statesOpen && (
          <StatePickerPanel
            id={statesPanelId}
            options={stateOptions}
            selected={states}
            onChange={setStates}
            heatmapTourns={heatmapTourns}
          />
        )}
      </div>
      {showResults ? null : <RecentResultsSection tourns={recentRows} state={recent.status === "ready" ? "ready" : "loading"} onShowArchive={() => setShowResults(true)} />}
      {showResults ? (
        <h2 className="text-sm font-medium text-muted-foreground">Results · past tournaments, last 60 days</h2>
      ) : (
        <h2 className="text-base font-semibold">Upcoming tournaments</h2>
      )}
      <Loaded state={rows}>
        {(tourns) => (
          <UpcomingList
            tourns={tourns.filter((t) => t.tournId !== DEMO_TOURN_ID)}
            query={query}
            states={states}
            circuit={showResults ? "" : circuit}
            past={showResults}
            hrefs={hrefs}
            Link={Link}
            ownedIds={ownedIds}
            onDeleted={() => setReload((n) => n + 1)}
          />
        )}
      </Loaded>
      <FramedOverlay
        open={majorsOpen}
        onClose={() => setMajorsOpen(false)}
        content={<DebateMajorsCalendar />}
        title="Debate Majors"
        description="The whole 2026–27 season at a glance — weeks A–Y plus the Z championships, one placement per tournament."
      />
    </div>
  );
}

/**
 * The button beside "Host Tournament" that shows the tournament the
 * signed-in user is hosting — the newest one, since the host's
 * tournaments come back newest first — and opens its admin view. A
 * count badge stands for the rest when the user hosts more than one.
 */
export function HostedTournamentButton({
  tournaments,
  hrefs,
  Link,
}: {
  tournaments: OwnedTournament[];
  hrefs: TournamentHrefs;
  Link: LinkLike;
}) {
  if (tournaments.length === 0) return null;
  const newest = tournaments[0];
  const hosting = tournaments.length > 1;
  return (
    <Link
      href={hrefs.admin(newest.id)}
      className={buttonVariants({ variant: "outline", size: "xs", className: "max-w-[9rem] shrink-0 truncate sm:max-w-[12rem]" })}
      title={
        hosting
          ? `Hosting ${tournaments.length} tournaments — opens the newest one's admin view`
          : "Open the admin view of the tournament you are hosting"
      }
      aria-label={
        hosting
          ? `Open the admin view of ${newest.name}, the newest of your ${tournaments.length} hosted tournaments`
          : `Open the admin view of ${newest.name}, the tournament you are hosting`
      }
    >
      <ShieldCheck aria-hidden />
      <span className="truncate">{newest.name}</span>
      {hosting ? <Badge variant="outline" className="px-1.5 py-0 text-[11px]">{tournaments.length}</Badge> : null}
    </Link>
  );
}

/** Radix Select items need a non-empty value, so "no filter" is this sentinel. */
const ALL = "__all__";

/** The circuit trigger's text: the chosen abbreviation, or "All". */
function circuitLabel(circuit: string, options: { abbr: string }[]): string {
  if (!circuit) return "All";
  return options.find((c) => c.abbr.toUpperCase() === circuit.toUpperCase())?.abbr ?? circuit;
}

/** Dropdown row: circuit name (or abbreviation) and how many tournaments it has. */
export function circuitChoiceLabel(c: { abbr: string; name: string; count: number }): string {
  const label = c.name && c.name !== c.abbr ? c.name : c.abbr;
  return `${label} (${c.count})`;
}

/**
 * Splits an upcoming row's `circuits` into abbreviations. Live Tabroom returns
 * a string array; hosted/vendored still returns a comma-separated string.
 */
export function circuitsOf(t: Pick<UpcomingTournament, "circuits">): string[] {
  return csvParts(t.circuits);
}

/**
 * The circuit dropdown's choices: this year's active circuits, plus any
 * abbreviation an upcoming row names that the circuits list missed.
 * Circuits with no tournaments are left out, and the rest are ordered by
 * tournament count (most first), then abbreviation.
 *
 * Once the upcoming list is loaded, a circuit's count is how many of those
 * rows name it — picking a circuit with none would empty the list. Until
 * then, and while Results is showing (those rows carry no circuit tags),
 * the season `tournCount` from `/rest/circuits/active` is used.
 * `upcoming: null` means fall back to that season count.
 */
export function circuitChoices(
  active: ActiveCircuit[],
  upcoming: Pick<UpcomingTournament, "circuits">[] | null,
): Array<{ abbr: string; name: string; count: number }> {
  const upcomingCounts = new Map<string, { abbr: string; count: number }>();
  if (upcoming) {
    for (const t of upcoming) {
      for (const abbr of circuitsOf(t)) {
        const key = abbr.toUpperCase();
        const known = upcomingCounts.get(key);
        if (known) known.count += 1;
        else upcomingCounts.set(key, { abbr, count: 1 });
      }
    }
  }
  const counts = new Map<string, { abbr: string; name: string; count: number }>();
  for (const c of active) {
    const key = c.abbr.toUpperCase();
    const season = Number(c.tournCount) || 0;
    const named = upcomingCounts.get(key)?.count ?? 0;
    counts.set(key, { abbr: c.abbr, name: c.name, count: upcoming ? named : season });
  }
  if (upcoming) {
    for (const [key, extra] of upcomingCounts) {
      if (!counts.has(key)) counts.set(key, { abbr: extra.abbr, name: extra.abbr, count: extra.count });
    }
  }
  return [...counts.values()]
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.abbr.localeCompare(b.abbr))
    .map(({ abbr, name, count }) => ({ abbr, name, count }));
}

/**
 * Applies the top bar's search, state and circuit filters to a list of
 * tournaments. `states` is the picker's multi-selection (a tournament matches
 * any of them; `UNKNOWN_STATE` selects rows whose state could not be placed);
 * `state` is a single code or name, kept for callers that filter by one.
 */
export function filterTournaments<
  T extends Pick<UpcomingTournament, "name" | "location" | "state" | "circuits" | "events" | "eventTypes"> & Partial<Pick<UpcomingTournament, "country">>,
>(
  tourns: T[],
  {
    query = "",
    state = "",
    states = [],
    circuit = "",
  }: { query?: string; state?: string; states?: readonly string[]; circuit?: string },
): T[] {
  const q = query.trim().toLowerCase();
  const wanted = new Set<string>();
  for (const s of state ? [state, ...states] : states) {
    const code = s.trim().toUpperCase() === UNKNOWN_STATE ? UNKNOWN_STATE : normalizeUsState(s);
    if (code) wanted.add(code);
  }
  const ci = circuit.trim().toUpperCase();
  return tourns.filter((t) => {
    if (wanted.size && !wanted.has(stateKeyOf(t))) return false;
    if (ci && !circuitsOf(t).some((c) => c.toUpperCase() === ci)) return false;
    if (!q) return true;
    return [t.name, t.location, t.state, csvText(t.circuits), csvText(t.events), csvText(t.eventTypes)].some((f) =>
      f?.toLowerCase().includes(q),
    );
  });
}

function UpcomingList({
  tourns,
  query,
  states,
  circuit,
  past,
  hrefs,
  Link,
  ownedIds,
  onDeleted,
}: {
  tourns: UpcomingTournament[];
  query: string;
  states: string[];
  circuit: string;
  past: boolean;
  hrefs: ReturnType<typeof useTournaments>["hrefs"];
  Link: ReturnType<typeof useTournaments>["Link"];
  ownedIds: Set<number>;
  onDeleted: () => void;
}) {
  const [sort, setSort] = useState<TournamentGridSort>(DEFAULT_TOURNAMENT_GRID_SORT);
  const { widths, startResize } = useResizableColumns(TOURNAMENT_GRID_DEFAULT_WIDTHS);
  const filtered = useMemo(() => filterTournaments(tourns, { query, states, circuit }), [tourns, query, states, circuit]);
  const sorted = useMemo(() => sortTournamentGridRows(filtered, sort), [filtered, sort]);
  const onToggleSort = useCallback(
    (key: TournamentGridColumnKey) => setSort((prev) => nextTournamentGridSort(prev, key)),
    [],
  );

  if (filtered.length === 0) {
    const filteredBy = query || states.length > 0 || circuit;
    return (
      <Empty>
        No {past ? "past tournaments with results" : "upcoming tournaments"}
        {filteredBy ? " match those filters" : ""}.
      </Empty>
    );
  }

  return (
    <Card className="overflow-x-auto">
      <table
        className="w-full table-fixed text-sm"
        aria-label={past ? "Past tournaments with results" : "Upcoming tournaments"}
      >
        <TournamentGridColgroup widths={widths} />
        <TournamentGridHead sort={sort} onToggleSort={onToggleSort} widths={widths} startResize={startResize} />
        <tbody>
          {sorted.map((t) => (
            <UpcomingTournamentRow
              key={t.id}
              tourn={t}
              past={past}
              hrefs={hrefs}
              Link={Link}
              circuitsLabel={circuitsOf(t)}
              onDeleted={ownedIds.has(t.tournId) ? onDeleted : undefined}
            />
          ))}
        </tbody>
      </table>
    </Card>
  );
}
