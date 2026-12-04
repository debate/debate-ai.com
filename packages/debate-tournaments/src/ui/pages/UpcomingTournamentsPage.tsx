"use client";

import { useMemo, useState } from "react";
import { CalendarDays, History, MapPin, Plus, Search, ShieldCheck, Trophy } from "lucide-react";
import { DEMO_TOURN_ID } from "../../host/demo-account";
import { FramedOverlay } from "../FramedOverlay";
import { DebateMajorsCalendar } from "../majors";
import { Badge, Card, Input, buttonVariants } from "../primitives";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "../select";
import { Empty, Loaded, useApi, useTournaments, type LinkLike } from "../shared";
import { RECENT_RESULTS_DAYS, csvParts, csvText, type ActiveCircuit, type OwnedTournament, type UpcomingTournament } from "../client";
import type { TournamentHrefs } from "../../routes";
import { RecentResultsSection } from "./RecentResults";
import { StatePicker } from "./StatePicker";
import { TournamentRegisterButton } from "../TournamentRegisterButton";
import { UNKNOWN_STATE, normalizeUsState, stateCounts, stateKeyOf } from "../us-states";

/**
 * Upcoming tournaments, as on Tournament Admin's front page (`/pages/invite/upcoming`):
 * the ones hosted on this site (the demo among them) first, then live Tabroom's.
 * The demo tournament is reachable from the Demo admin button beside
 * "Host Tournament" rather than listed here, so it does not clutter the list
 * while it is underway. Tabroom's own site has its own sidebar row, so it is not
 * framed from here.
 *
 * Above the list, in upcoming mode, sits "Recent results": the tournaments
 * whose results finished in the last week, as expandable rows (see
 * `RecentResults`). The top bar filters by circuit, a collapsible state picker
 * below it by one or more states (see `StatePicker`), and its Results button swaps
 * the list for past tournaments with published results (the last 60 days).
 * Upcoming rows carry their circuits, so that filter runs here; past rows do
 * not, so a circuit there is sent upstream by id (see `pastTournaments`).
 */
export function UpcomingTournamentsPage() {
  const { client, hrefs, Link } = useTournaments();
  const upcoming = useApi("upcoming", (signal) => client.upcoming(signal));
  // The tournaments the signed-in user hosts, for the button beside
  // "Host Tournament". A signed-out user's 401 reads as hosting none,
  // so the button simply stays off rather than erroring the page.
  const hosted = useApi("hosted", (signal) => client.myTournaments(signal));
  const [query, setQuery] = useState("");
  const [majorsOpen, setMajorsOpen] = useState(false);
  const [states, setStates] = useState<string[]>([]);
  const [circuit, setCircuit] = useState("");
  const [showResults, setShowResults] = useState(false);
  const circuits = useApi("circuits", (signal) => client.activeCircuits(signal).catch(() => [] as ActiveCircuit[]));
  const activeCircuit =
    circuit && circuits.status === "ready"
      ? circuits.data.find((c) => c.abbr.toUpperCase() === circuit.toUpperCase()) ?? null
      : null;
  const past = useApi(showResults ? `past:${circuit}:${circuits.status}` : "past:off", (signal) =>
    showResults && !(circuit && circuits.status === "loading")
      ? circuit && !activeCircuit
        ? Promise.resolve([] as UpcomingTournament[])
        : client.pastTournaments({ circuit: activeCircuit, signal })
      : Promise.resolve([] as UpcomingTournament[]),
  );
  // Tournaments whose results finished in the last RECENT_RESULTS_DAYS days, listed first. The
  // window is in the key so a changed window is never served stale rows.
  // Like the Results list, a circuit is sent upstream by id.
  const recent = useApi(`recent:${RECENT_RESULTS_DAYS}:${circuit}:${circuits.status}`, (signal) =>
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
  const rows = showResults ? past : upcoming;
  const circuitOptions = useMemo(
    () => circuitChoices(circuits.status === "ready" ? circuits.data : [], upcoming.status === "ready" ? upcoming.data : []),
    [circuits, upcoming],
  );
  // The picker offers the states of the list being shown, as narrowed by the
  // search and circuit, so each count says how many rows picking that state adds.
  const stateOptions = useMemo(() => {
    const listed = rows.status === "ready" ? rows.data.filter((t) => t.tournId !== DEMO_TOURN_ID) : [];
    return stateCounts(filterTournaments(listed, { query, circuit: showResults ? "" : circuit }), states);
  }, [rows, query, circuit, showResults, states]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Tournaments</h1>
          <p className="text-sm text-muted-foreground">
            Invitations, pairings and results from Tabroom, plus the tournaments hosted here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMajorsOpen(true)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Trophy aria-hidden />
            Debate Majors
          </button>
          <Link href={hrefs.admin(DEMO_TOURN_ID)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ShieldCheck aria-hidden />
            Demo admin
          </Link>
          {hosted.status === "ready" && hosted.data.tournaments.length > 0 && (
            <HostedTournamentButton tournaments={hosted.data.tournaments} hrefs={hrefs} Link={Link} />
          )}
          <Link href={hrefs.host()} className={buttonVariants({ size: "sm" })}>
            <Plus className="mr-1.5 h-4 w-4" />
            Host Tournament
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <div className="flex min-w-0 items-center gap-2">
          <Select value={circuit || ALL} onValueChange={(v) => setCircuit(v === ALL ? "" : v)}>
            <SelectTrigger aria-label="Filter by circuit" className="w-[11rem] min-w-0 sm:w-[14rem]">
              <SelectValue>{circuitLabel(circuit, circuitOptions)}</SelectValue>
            </SelectTrigger>
            <SelectContent className="max-w-[22rem]">
              <SelectItem value={ALL}>All circuits</SelectItem>
              {circuitOptions.length > 0 && <SelectSeparator />}
              {circuitOptions.map((c) => (
                <SelectItem key={c.abbr} value={c.abbr} title={c.name}>
                  {c.name && c.name !== c.abbr ? `${c.abbr} — ${c.name}` : c.abbr}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <button
          type="button"
          onClick={() => setShowResults((on) => !on)}
          aria-pressed={showResults}
          title={showResults ? "Back to upcoming tournaments" : "Past tournaments with published results"}
          className={buttonVariants({ variant: showResults ? "default" : "outline", className: "h-9 shrink-0" })}
        >
          <History aria-hidden />
          Results
        </button>
        <label className="relative w-full min-w-0 sm:flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tournaments, states, circuits…"
            aria-label="Search tournaments"
            className="pl-8"
          />
        </label>
      </div>
      <StatePicker options={stateOptions} selected={states} onChange={setStates} />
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
      className={buttonVariants({ variant: "outline", size: "sm" })}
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
      {newest.name}
      {hosting ? <Badge variant="outline">{tournaments.length}</Badge> : null}
    </Link>
  );
}

/** Radix Select items need a non-empty value, so "no filter" is this sentinel. */
const ALL = "__all__";

/** The circuit trigger's text: the chosen abbreviation, or "All circuits". */
function circuitLabel(circuit: string, options: { abbr: string }[]): string {
  if (!circuit) return "All circuits";
  return options.find((c) => c.abbr.toUpperCase() === circuit.toUpperCase())?.abbr ?? circuit;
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
 * abbreviation an upcoming row names that the circuits list missed,
 * busiest first and then alphabetical.
 */
export function circuitChoices(
  active: ActiveCircuit[],
  upcoming: Pick<UpcomingTournament, "circuits">[],
): Array<{ abbr: string; name: string }> {
  const counts = new Map<string, { abbr: string; name: string; count: number }>();
  for (const c of active) counts.set(c.abbr.toUpperCase(), { abbr: c.abbr, name: c.name, count: c.tournCount });
  for (const t of upcoming) {
    for (const abbr of circuitsOf(t)) {
      const key = abbr.toUpperCase();
      const known = counts.get(key);
      if (known) known.count += 1;
      else counts.set(key, { abbr, name: abbr, count: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.abbr.localeCompare(b.abbr))
    .map(({ abbr, name }) => ({ abbr, name }));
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
}: {
  tourns: UpcomingTournament[];
  query: string;
  states: string[];
  circuit: string;
  past: boolean;
  hrefs: ReturnType<typeof useTournaments>["hrefs"];
  Link: ReturnType<typeof useTournaments>["Link"];
}) {
  const filtered = useMemo(() => filterTournaments(tourns, { query, states, circuit }), [tourns, query, states, circuit]);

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
    <Card className="overflow-hidden">
      <ul className="divide-y">
        {filtered.map((t) => {
          const circuitAbbrs = circuitsOf(t);
          const eventsLabel = csvText(t.events);
          return (
            <li key={t.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 p-4 transition-colors hover:bg-accent/60">
              <Link href={past ? hrefs.results(t.tournId) : hrefs.tournament(t.tournId)} className="flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-1">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {t.name}
                    {t.source === "hosted" ? <Badge variant="outline">Hosted here</Badge> : null}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                      {t.fullDates || t.dates}
                    </span>
                    {(t.location || t.state) && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" aria-hidden />
                        {[t.location, t.state].filter(Boolean).join(", ")}
                      </span>
                    )}
                    {t.modes && <Badge variant="outline">{t.modes.trim()}</Badge>}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 text-right text-xs text-muted-foreground">
                  {circuitAbbrs.length > 0 && (
                    <span className="flex flex-wrap justify-end gap-1">
                      {circuitAbbrs.map((c) => (
                        <Badge key={c}>{c}</Badge>
                      ))}
                    </span>
                  )}
                  {eventsLabel && <p className="max-w-[16rem] truncate">{eventsLabel}</p>}
                  {t.schoolCount ? <p>{t.schoolCount} schools</p> : null}
                </div>
              </Link>
              {!past && (
                <TournamentRegisterButton
                  target={{ tournId: t.tournId, tournName: t.name, tournSource: t.source }}
                  stopRowNavigate
                  className="shrink-0 self-center"
                />
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
