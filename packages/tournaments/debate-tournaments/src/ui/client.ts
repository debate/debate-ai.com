/**
 * Typed fetches against the tournaments API (`createTournamentsHandler`),
 * for the React UI. Shapes are upstream Tabroom's public responses, narrowed
 * to the fields the UI reads, plus this app's own `/host` endpoints.
 *
 * Two sources can sit behind one client: `apiBase`, this package's own API
 * (tournaments hosted on this site, the demo, and every `/host` write), and an
 * optional `liveApiBase`, a read-only proxy to live Tabroom. The upcoming list
 * merges both, and each tournament's pages read from whichever source holds
 * it — the hosted copy wins when both answer.
 */

import type { TournamentFormatId } from "../host/formats";
import type { DemoEdit, DemoSection } from "../host/demo-edit";

export type { DemoEdit, DemoSection };
import { htmlParagraphs, readJudgeRecord, readParadigmDetails, type JudgeProfile } from "../paradigms";
import { tournamentSlugOf, type TournamentSlug } from "../routes";
import type { TournamentSidebar } from "../sidebar";
import { computeLiveStandings, isPrelimRound, type EventStandings } from "./live-standings";

/**
 * Live Tabroom's `/pages/invite/upcoming` returns comma-list fields as string
 * arrays (`circuits`, `events`, `eventTypes`); the vendored/hosted copy still
 * emits `GROUP_CONCAT` strings. Accept both, plus null/odd values from either.
 */
export type UpcomingCsvField = string | readonly string[] | null;

export interface UpcomingTournament {
  id: string;
  tournId: number;
  webname: string | null;
  name: string;
  location: string | null;
  state: string | null;
  country: string | null;
  start: string;
  end: string;
  dates?: string;
  fullDates?: string;
  circuits?: UpcomingCsvField;
  events?: UpcomingCsvField;
  eventTypes?: UpcomingCsvField;
  /**
   * Per-event abbreviations and Tabroom types, when a row was filled from an
   * invite. Recent-results rows use this so LD/PF, debate and speech columns
   * can follow `event.type` instead of guessing from the abbreviation alone.
   * `entryCount` (when the invite publishes it) feeds the Debate teams and
   * Speakers columns. Debate schools is counted from each debate division's
   * published field, not from this list.
   */
  listedEvents?: Array<{ abbr: string; type?: string | null; entryCount?: number | null }>;
  /**
   * Unique school names in the debate divisions, from published field
   * reports. Null or missing when no debate field could be read.
   */
  debateSchoolCount?: number | null;
  /**
   * Legacy free-text mode string some hosted rows still send. Live Tabroom
   * uses the site counts below instead.
   */
  modes?: string | null;
  /** Registered schools on the upcoming list — the Debate teams fallback when per-event counts are missing. */
  schoolCount?: number;
  /**
   * Counts of online / hybrid / in-person sites from live Tabroom's upcoming
   * list. Past `/rest/tourns` rows omit these.
   */
  online?: number | boolean | null;
  hybrid?: number | boolean | null;
  inPerson?: number | boolean | null;
  /** Which source the row came from: hosted on this site, or live Tabroom. */
  source?: TournamentSource;
}

/**
 * Splits a Tabroom comma-list field into trimmed non-empty parts, whether the
 * wire value was a string (`"NSDA, TOC"`), an array (`["NSDA","TOC"]`), null,
 * or something unexpected.
 */
export function csvParts(value: unknown): string[] {
  if (value == null || value === "") return [];
  const items = Array.isArray(value) ? value : String(value).split(",");
  return items.map((part) => String(part ?? "").trim()).filter(Boolean);
}

/** Joins {@link csvParts} with `", "`, or `null` when there are none. */
export function csvText(value: unknown): string | null {
  const parts = csvParts(value);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** `hosted`: this site's own API (`apiBase`). `tabroom`: live Tabroom (`liveApiBase`). */
export type TournamentSource = "hosted" | "tabroom";

export interface InviteEvent {
  id: number;
  abbr: string;
  name: string;
  type: string;
  fee: number | null;
  Category?: { id: number; abbr: string; name: string };
  settings?: { description?: string | null; currency?: string | null; cap?: string | null };
  metadata?: { entryCount?: number };
}

export interface TournamentInvite {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
  country: string | null;
  tz: string | null;
  webname: string | null;
  start: string | null;
  end: string | null;
  reg_start: string | null;
  reg_end: string | null;
  online?: number | boolean | null;
  hybrid?: number | boolean | null;
  inPerson?: number | boolean | null;
  Files: Array<{ id: number; label: string | null; filename: string | null; tag: string | null }>;
  /** `special: "main"` marks the invitation's front page, the rest are its sidebar pages. */
  Webpages: Array<{ id: number; title: string | null; content: string | null; slug?: string | null; special?: string | null }>;
  Events: InviteEvent[];
  Contacts: Array<{ id: number; first: string | null; last: string | null; email: string | null }>;
}

/** One entry in an event's published field (`/rest/tourns/:id/events/:abbr/field`). */
export interface FieldEntry {
  id: number;
  /** Debater names as the tournament writes them, e.g. `"Hu & Liu"`. */
  name: string;
  code: string | null;
  School?: { id: number; name: string; code: string | null } | null;
}

/** An event's published field: every entry registered in it, with its school. */
export interface EventField {
  id: number;
  name: string;
  abbr: string;
  type: string;
  Entries: FieldEntry[];
}

export interface PublishedRound {
  id: number;
  type: string;
  name: number;
  label: string | null;
  Event: { id: number; name: string; abbr: string; type: string };
}

export interface RoundSchematic {
  id: number;
  name: number;
  label: string | null;
  type: string;
  tz: string | null;
  startTime: string | null;
  Event: { id: number; name: string; abbr: string; type: string };
  Sections: Record<
    string,
    {
      id: number;
      letter: string | null;
      flight: string | null;
      /** The highest win count among the section's entries (its power-matching bracket). */
      bracket?: number;
      bye?: number;
      Room?: { id: number; name: string } | null;
      /**
       * `side` is 1 (aff) / 2 (neg) on this site's API and `"Aff"` / `"Neg"`
       * (the event's side labels) on live Tabroom's `/results` page, which
       * also carries `name`, `schoolName` and each judge's ballot, keyed by
       * the judge's id as in `Judges`.
       */
      Entries?: Record<
        string,
        {
          id: number;
          code: string;
          side?: number | string;
          speakerorder?: number;
          record?: string;
          name?: string | null;
          schoolName?: string | null;
          Ballots?: Record<string, { winloss?: string | null; point?: number | null; rank?: number | null }>;
        }
      >;
      /** `paradigm` is the judge's Tabroom person id, set when they have a paradigm on file. */
      Judges?: Record<string, { id?: number; first: string | null; last: string | null; chair?: number; code?: string; paradigm?: number }>;
    }
  >;
}

export interface ResultsIndexEvent {
  id: number;
  name: string;
  abbr: string;
  type: string;
  ResultSets: Array<{ id: number; tag: string | null; label: string | null; createdAt: string | null }>;
}

/**
 * `results` and `rounds` are both optional: upstream only populates `results`
 * for score/rank-style sets (and only when a cache produces them), while
 * `bracket` sets carry `rounds` instead and never set `results` at all. See
 * `createBracketCache` in the vendored `resultSetRepo`.
 */
export interface ResultSet {
  id: number;
  tag?: string | null;
  label: string | null;
  createdAt?: string | null;
  noPlacement?: boolean;
  Event?: { id: number; name: string; abbr: string } | null;
  /** The columns of each row's `values`, keyed like them (`"1"`, `"2"`, …). */
  headers?: Record<string, { tag?: string | null; description?: string | null }>;
  rounds?: Record<string, unknown>;
  results?: Array<{
    rank?: number | null;
    place?: string | null;
    Entry?: { id: number; code: string | null; name: string | null } | null;
    School?: { id: number; code: string | null; name: string | null } | null;
    /** Set on speaker-award rows, whose entity is a competitor, not an entry. */
    Student?: { id: number; first: string | null; last: string | null } | null;
    values?: Record<string, unknown>;
  }>;
}

/** One elimination round of a `bracket` set's `rounds`, keyed by round name. */
export interface BracketRound {
  label: string;
  type?: string;
  order: number;
  /** Keyed by bracket position; each section's entries are keyed by side. */
  Sections: Record<string, { letter?: string; bye?: number; room?: string; Entries: Record<string, { id: number; code: string }> }>;
}

export class TournamentsApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** How one format is run for a tournament this app creates. */
export interface CreateEventInput {
  format: TournamentFormatId;
  /** `event.level` — the division, e.g. Open, Novice, JV. */
  level?: "open" | "novice" | "jv";
  /** `event.code_style` — how entries are written in pairings. */
  codeStyle?: string;
  /** Entries per school, or null for no cap. */
  schoolCap?: number | null;
  /** Extra text for the public invite. */
  description?: string;
  /** Entry fee, in `currency`. */
  fee?: number | null;
  /** How many judges this event still needs filled from the judge pool. */
  judgesNeeded?: number;
}

/** The body `POST {apiBase}/host/tourns` accepts. */
export interface CreateTournamentInput {
  name: string;
  webname?: string;
  scheduledType?: "virtual" | "in-person" | "long-term-online" | "hybrid";
  venue?: string;
  city?: string;
  state?: string;
  country?: string;
  tz?: string;
  /** ISO-8601 with an offset. */
  start: string;
  /** ISO-8601 with an offset. */
  end: string;
  regStart?: string;
  regEnd?: string;
  currency?: string;
  events: CreateEventInput[];
}

export interface CreatedTournament {
  id: number;
  name: string;
  webname: string;
  start: string | null;
  end: string | null;
  tz: string | null;
  events: Array<{
    id: number;
    format: TournamentFormatId;
    abbr: string;
    name: string;
    level: string;
    codeStyle: string;
    schoolCap: number | null;
    description: string;
    judgesNeeded: number;
  }>;
  summaries: Record<string, string>;
}

/** A tournament the signed-in user owns. */
export interface OwnedTournament {
  id: number;
  name: string;
  webname: string | null;
  start: string | null;
  end: string | null;
  tz: string | null;
  hidden: boolean;
  eventCount: number;
}

/** One hosted tournament as its admins see it: `GET {apiBase}/host/tourns/:id/admin`. */
export interface TournamentAdmin {
  /** Who is looking. `mock` is the shared demo admin anyone can browse as. */
  viewer: { username: string; name: string; mock: boolean };
  tourn: {
    id: number;
    name: string;
    webname: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
    tz: string | null;
    start: string | null;
    end: string | null;
    regStart: string | null;
    regEnd: string | null;
    hidden: boolean;
  };
  events: Array<{ id: number; abbr: string; name: string; type: string; level: string | null; fee: number | null; entryCount: number; judgesNeeded?: number }>;
  schools: Array<{ id: number; name: string; code: string | null; entryCount: number }>;
  entries: Array<{ id: number; code: string | null; name: string | null; eventAbbr: string | null; schoolName: string | null; status: "active" | "dropped" | "waitlist" | "unconfirmed" }>;
  judges: Array<{ id: number; code: string | null; name: string; first: string | null; last: string | null; schoolName: string | null; active: boolean }>;
  rooms: Array<{ id: number; name: string; building: string | null }>;
  rounds: Array<{ id: number; name: number; label: string | null; type: string | null; eventAbbr: string; published: boolean; resultsPosted: boolean; sectionCount: number; start: string | null }>;
  resultSets: Array<{ id: number; label: string | null; eventAbbr: string | null; published: boolean }>;
}

/**
 * A tournament's setup as upstream Tabroom's tournament-admin ("tab") API
 * returns it: `GET {apiBase}/tab/tourns/:id/{timeslots,categories}`, for the
 * tournament's signed-in owners and admins only.
 */
export interface TabroomTimeslot {
  id: number;
  name: string;
  start: string | null;
  end: string | null;
}
export interface TabroomCategory {
  id: number;
  name: string;
  abbr: string;
}
export interface TournamentSetup {
  timeslots: TabroomTimeslot[];
  categories: TabroomCategory[];
}

export interface TournamentsClientOptions {
  /**
   * A read-only proxy to live Tabroom (e.g. `/api/tabroom-beta`). When set, the
   * upcoming list adds live tournaments, and a tournament this site does not
   * host is read from there.
   */
  liveApiBase?: string;
}

const trimBase = (base: string) => base.replace(/\/+$/, "");

const DATE_LABEL = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const DAY_ONLY = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: "UTC" });

/** "Oct 3, 2026" or "Oct 3, 2026 – Oct 5, 2026" from a past tournament's start and end. */
export function pastDates(start?: string | null, end?: string | null): string {
  const fmt = (v?: string | null) => {
    const time = tournamentTime(v);
    return Number.isNaN(time) ? "" : DATE_LABEL.format(time);
  };
  const a = fmt(start);
  const b = fmt(end);
  return a && b && a !== b ? `${a} – ${b}` : a || b;
}

/**
 * Compact range for Recent results: "Dec 2", "Dec 2-4", "Dec 28 – Jan 2",
 * or "Dec 28, 2025 – Jan 2, 2026" when the year changes.
 */
export function shortRangeDates(start?: string | null, end?: string | null): string {
  const startMs = tournamentTime(start);
  const endMs = tournamentTime(end);
  if (Number.isNaN(startMs) && Number.isNaN(endMs)) return "";
  if (Number.isNaN(endMs) || startMs === endMs || Number.isNaN(startMs)) {
    const only = Number.isNaN(startMs) ? endMs : startMs;
    return MONTH_DAY.format(only);
  }
  const a = new Date(startMs);
  const b = new Date(endMs);
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${DATE_LABEL.format(a)} – ${DATE_LABEL.format(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${MONTH_DAY.format(a)} – ${MONTH_DAY.format(b)}`;
  if (a.getUTCDate() === b.getUTCDate()) return MONTH_DAY.format(a);
  return `${MONTH_DAY.format(a)}-${DAY_ONLY.format(b)}`;
}

/** The homepage "Recent results" window, in days, measured back from today by a tournament's end date (its start when it has none). */
export const RECENT_RESULTS_DAYS = 14;
/** How much earlier than the window a tournament may have started and still have ended inside it. */
const RECENT_RESULTS_START_PAD_DAYS = 7;

/** A stored tournament timestamp (`2026-10-20 14:00:00`, treated as UTC, or ISO) as epoch ms, or `NaN`. */
export function tournamentTime(value?: string | null): number {
  if (!value) return Number.NaN;
  return new Date(value.includes("T") || value.includes("Z") ? value : `${value.replace(" ", "T")}Z`).getTime();
}

/**
 * When a listed tournament's results were completed: its end, falling back to
 * its start for a row without one. `NaN` when neither parses.
 */
export function resultsCompletedAt(t: Pick<UpcomingTournament, "start" | "end">): number {
  const end = tournamentTime(t.end);
  return Number.isNaN(end) ? tournamentTime(t.start) : end;
}

/** Rows per page when listing a year's tournaments to resolve a slug (upstream's maximum). */
const YEAR_PAGE_SIZE = 500;
/** Pages read per source before a slug is given up on (Tabroom lists ~3,000 tournaments a year). */
const YEAR_PAGE_LIMIT = 12;

/** A row of `GET /rest/tourns`, narrowed to what resolving a slug reads. */
interface ListedTourn {
  id: number;
  name: string;
  start: string | null;
}

/** A row of `GET /rest/tourns` as the Results list reads it (upstream returns the whole `tourn` row). */
interface PastTournRow extends ListedTourn {
  webname?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  end?: string | null;
}

/**
 * A circuit from `GET /rest/circuits/active`, merged across sources by
 * abbreviation. `ids` holds its id on each source, since the hosted API and
 * live Tabroom number circuits independently.
 */
export interface ActiveCircuit {
  abbr: string;
  name: string;
  state: string | null;
  country: string | null;
  tournCount: number;
  ids: Partial<Record<TournamentSource, number>>;
}

interface ActiveCircuitRow {
  id: number;
  abbr: string;
  name: string;
  state?: string | null;
  country?: string | null;
  tournCount?: number;
}

export interface PastTournamentsOptions {
  /**
   * How far back to list, in days (default 60). `null` lists the entire
   * history of tournaments with published results.
   */
  days?: number | null;
  /** Only tournaments approved in this circuit; sources without an id for it are skipped. */
  circuit?: ActiveCircuit | null;
  /** "Now", for tests. */
  now?: Date;
  signal?: AbortSignal;
}

/** How many invite reads recent results runs at once while filling grid columns. */
const RECENT_INVITE_CONCURRENCY = 6;

/**
 * Copy invite events, entry counts and site modes onto a past-results row.
 * `schoolCount` is the sum of event entry counts: the invite has no school
 * total, and that sum is the public size the invite does expose.
 */
export function recentRowFromInvite(row: UpcomingTournament, invite: TournamentInvite | null | undefined): UpcomingTournament {
  const events = Array.isArray(invite?.Events) ? invite.Events.filter((event) => event?.abbr?.trim()) : [];
  if (events.length === 0) return row;
  const listedEvents = events.map((event) => {
    const count = Number(event.metadata?.entryCount);
    return {
      abbr: event.abbr.trim(),
      type: event.type ?? null,
      entryCount: event.metadata?.entryCount != null && Number.isFinite(count) && count >= 0 ? count : null,
    };
  });
  const types = [...new Set(listedEvents.map((event) => event.type).filter((type): type is string => Boolean(type)))];
  const entries = events.reduce((sum, event) => {
    const n = Number(event.metadata?.entryCount);
    return sum + (Number.isFinite(n) && n > 0 ? n : 0);
  }, 0);
  return {
    ...row,
    events: listedEvents.map((event) => event.abbr).join(", "),
    eventTypes: types.join(", ") || row.eventTypes,
    listedEvents,
    schoolCount: entries > 0 ? entries : row.schoolCount,
    online: invite?.online ?? row.online,
    hybrid: invite?.hybrid ?? row.hybrid,
    inPerson: invite?.inPerson ?? row.inPerson,
    location: row.location || invite?.city || row.location,
    state: row.state || invite?.state || row.state,
  };
}

/** How many round results the live standings read at once. */
const LIVE_ROUND_CONCURRENCY = 4;

/** Rows per page when listing past tournaments (upstream's maximum). */
const PAST_PAGE_SIZE = 500;
/** Pages read per source for the Results list. */
const PAST_PAGE_LIMIT = 4;
/** Circuits per page from `/rest/circuits/active` (upstream's maximum), and pages read. */
const CIRCUIT_PAGE_SIZE = 100;
const CIRCUIT_PAGE_LIMIT = 5;

export function createTournamentsClient(
  apiBase = "/api/tournaments",
  fetchImpl: typeof fetch = (...a) => fetch(...a),
  { liveApiBase }: TournamentsClientOptions = {},
) {
  const base = trimBase(apiBase);
  const live = liveApiBase ? trimBase(liveApiBase) : null;
  /** Where each tournament id was found, once known. */
  const sources = new Map<number, TournamentSource>();
  const baseOf = (source: TournamentSource) => (source === "tabroom" && live ? live : base);
  /** Each known tournament's year and name slug, and the reverse, for `/<year>/<slug>` URLs. */
  const slugs = new Map<number, TournamentSlug>();
  const ids = new Map<string, number>();
  /** Each live tournament's scraped sidebar, fetched once per client. */
  const sidebars = new Map<number, Promise<TournamentSidebar | null>>();
  const slugKey = (year: number, slug: string) => `${year}/${slug.toLowerCase()}`;
  /** Records a tournament's name and start, so links to it use its year and slug. */
  function remember(tournId: number, tourn: { name?: string | null; start?: string | null }) {
    const named = tournamentSlugOf(tourn);
    if (!named) return;
    slugs.set(tournId, named);
    // The first tournament seen under a name keeps it; the hosted source is read first.
    const key = slugKey(named.year, named.slug);
    if (!ids.has(key)) ids.set(key, tournId);
  }

  async function request<T>(root: string, path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetchImpl(`${root}${path}`, { signal: init.signal, ...init });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const body = (await res.json()) as { detail?: string; message?: string };
        detail = body.detail || body.message || detail;
      } catch {
        // not JSON
      }
      throw new TournamentsApiError(res.status, detail);
    }
    return (await res.json()) as T;
  }
  async function get<T>(root: string, path: string, signal?: AbortSignal): Promise<T> {
    return request<T>(root, path, { signal, headers: { accept: "application/json" } });
  }

  /** Reads the invite from the hosted API first, then live Tabroom, and remembers which answered. */
  async function invite(tournId: number, signal?: AbortSignal): Promise<TournamentInvite> {
    const known = sources.get(tournId);
    let found: TournamentInvite;
    if (known || !live) {
      found = await get<TournamentInvite>(baseOf(known ?? "hosted"), `/rest/tourns/${tournId}/invite`, signal);
    } else {
      try {
        found = await get<TournamentInvite>(base, `/rest/tourns/${tournId}/invite`, signal);
        sources.set(tournId, "hosted");
      } catch (error) {
        if (!(error instanceof TournamentsApiError)) throw error;
        found = await get<TournamentInvite>(live, `/rest/tourns/${tournId}/invite`, signal);
        sources.set(tournId, "tabroom");
      }
    }
    remember(tournId, found);
    return found;
  }

  /** The API root holding `tournId`, resolving it through the invite when not yet known. */
  async function rootFor(tournId: number, signal?: AbortSignal): Promise<string> {
    if (!live) return base;
    if (!sources.has(tournId)) await invite(tournId, signal);
    return baseOf(sources.get(tournId) ?? "hosted");
  }

  /** Makes sure the demo tournament is loaded on this site's API. */
  const ensureDemo = (signal?: AbortSignal) =>
    request<{ tournId: number; username: string }>(base, "/host/demo", {
      method: "POST",
      signal,
      headers: { accept: "application/json" },
    });

  /** Hosted tournaments (the demo first loaded if missing), then live Tabroom's, each tagged with its source. */
  async function upcoming(signal?: AbortSignal): Promise<UpcomingTournament[]> {
    const hosted = (async () => {
      await ensureDemo(signal).catch(() => undefined);
      return get<UpcomingTournament[]>(base, "/pages/invite/upcoming", signal);
    })();
    const tabroom = live ? get<UpcomingTournament[]>(live, "/pages/invite/upcoming", signal) : Promise.resolve([]);
    const [mine, theirs] = await Promise.allSettled([hosted, tabroom]);
    if (mine.status === "rejected" && (theirs.status === "rejected" || !live)) throw mine.reason;
    const rows: UpcomingTournament[] = [];
    const seen = new Set<number>();
    for (const [result, source] of [[mine, "hosted"], [theirs, "tabroom"]] as const) {
      if (result.status !== "fulfilled" || !Array.isArray(result.value)) continue;
      for (const row of result.value) {
        if (seen.has(row.tournId)) continue;
        seen.add(row.tournId);
        if (live) sources.set(row.tournId, source);
        // Live Tabroom sends circuits/events/eventTypes as arrays; hosted still
        // sends GROUP_CONCAT strings. Normalize so list UI never calls .split/.toLowerCase on an array.
        const normalized: UpcomingTournament = {
          ...row,
          circuits: csvText(row.circuits),
          events: csvText(row.events),
          eventTypes: csvText(row.eventTypes),
          source,
        };
        remember(row.tournId, normalized);
        rows.push(normalized);
      }
    }
    return rows;
  }

  /**
   * Tournaments that started in the last `days` days and have published
   * results, from every source (hosted first), newest first. Shaped like
   * upcoming rows so the same list renders them; circuits are not on these
   * rows, so a circuit filter is applied upstream by id.
   */
  async function pastTournaments({ days = 60, circuit = null, now = new Date(), signal }: PastTournamentsOptions = {}): Promise<UpcomingTournament[]> {
    const startBefore = now.toISOString();
    const startAfter = days == null ? undefined : new Date(now.getTime() - days * 86_400_000).toISOString();
    const list = async (source: TournamentSource): Promise<PastTournRow[]> => {
      const circuitId = circuit ? circuit.ids[source] : undefined;
      if (circuit && circuitId === undefined) return [];
      const rows: PastTournRow[] = [];
      for (let page = 0; page < PAST_PAGE_LIMIT; page++) {
        const query = new URLSearchParams({
          startBefore,
          publishedResults: "true",
          limit: String(PAST_PAGE_SIZE),
          offset: String(page * PAST_PAGE_SIZE),
        });
        if (startAfter !== undefined) query.set("startAfter", startAfter);
        if (circuitId !== undefined) query.set("circuit", String(circuitId));
        const got = await get<PastTournRow[]>(baseOf(source), `/rest/tourns?${query}`, signal);
        if (!Array.isArray(got)) break;
        rows.push(...got);
        if (got.length < PAST_PAGE_SIZE) break;
      }
      return rows;
    };
    const order: TournamentSource[] = live ? ["hosted", "tabroom"] : ["hosted"];
    const settled = await Promise.allSettled(order.map(list));
    if (settled.every((r) => r.status === "rejected")) throw (settled[0] as PromiseRejectedResult).reason;
    const rows: UpcomingTournament[] = [];
    const seen = new Set<number>();
    settled.forEach((result, i) => {
      if (result.status !== "fulfilled") return;
      const source = order[i];
      for (const t of result.value) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        if (live && !sources.has(t.id)) sources.set(t.id, source);
        remember(t.id, t);
        rows.push({
          id: `${t.id}-past`,
          tournId: t.id,
          webname: t.webname ?? null,
          name: t.name,
          location: t.city ?? null,
          state: t.state ?? null,
          country: t.country ?? null,
          start: t.start ?? "",
          end: t.end ?? "",
          fullDates: pastDates(t.start, t.end),
          source,
        });
      }
    });
    return rows.sort((a, b) => (b.start || "").localeCompare(a.start || ""));
  }

  /**
   * Tournaments whose results were completed in the last `days` days (default
   * {@link RECENT_RESULTS_DAYS}, 14), newest first. Upstream's `publishedResults` filter says a tournament
   * has published results; its end date (see {@link resultsCompletedAt}) says
   * they are done and recent. A tournament still under way is left out.
   */
  async function recentResults({ days = RECENT_RESULTS_DAYS, now = new Date(), ...rest }: PastTournamentsOptions = {}): Promise<UpcomingTournament[]> {
    const window = days ?? RECENT_RESULTS_DAYS;
    const rows = await pastTournaments({ ...rest, now, days: window + RECENT_RESULTS_START_PAD_DAYS });
    const cutoff = now.getTime() - window * 86_400_000;
    const recent = rows
      .filter((t) => {
        const done = resultsCompletedAt(t);
        return !Number.isNaN(done) && done >= cutoff && done <= now.getTime();
      })
      .sort((a, b) => resultsCompletedAt(b) - resultsCompletedAt(a));
    return fillRecentResultRows(recent, rest.signal);
  }

  /**
   * Past `/rest/tourns` rows omit events, school counts and site modes. Recent
   * results fills those from each tournament's invite so the grid can show
   * teams entered and the LD/PF, debate and speech columns.
   */
  async function fillRecentResultRows(rows: UpcomingTournament[], signal?: AbortSignal): Promise<UpcomingTournament[]> {
    const filled = rows.slice();
    let next = 0;
    const workers = Array.from({ length: Math.min(RECENT_INVITE_CONCURRENCY, filled.length) }, async () => {
      while (next < filled.length) {
        const index = next++;
        filled[index] = await fillRecentResultRow(filled[index], signal);
      }
    });
    await Promise.all(workers);
    return filled;
  }

  async function fillRecentResultRow(row: UpcomingTournament, signal?: AbortSignal): Promise<UpcomingTournament> {
    try {
      const found = await invite(row.tournId, signal);
      return recentRowFromInvite(row, found);
    } catch (error) {
      if (signal?.aborted) throw error;
      return row;
    }
  }

  /** This school year's active circuits from every source, merged by abbreviation, busiest first. */
  async function activeCircuits(signal?: AbortSignal): Promise<ActiveCircuit[]> {
    const list = async (source: TournamentSource): Promise<ActiveCircuitRow[]> => {
      const rows: ActiveCircuitRow[] = [];
      for (let page = 0; page < CIRCUIT_PAGE_LIMIT; page++) {
        const query = new URLSearchParams({ limit: String(CIRCUIT_PAGE_SIZE), offset: String(page * CIRCUIT_PAGE_SIZE) });
        const got = await get<ActiveCircuitRow[]>(baseOf(source), `/rest/circuits/active?${query}`, signal);
        if (!Array.isArray(got)) break;
        rows.push(...got);
        if (got.length < CIRCUIT_PAGE_SIZE) break;
      }
      return rows;
    };
    const order: TournamentSource[] = live ? ["hosted", "tabroom"] : ["hosted"];
    const settled = await Promise.allSettled(order.map(list));
    const byAbbr = new Map<string, ActiveCircuit>();
    settled.forEach((result, i) => {
      if (result.status !== "fulfilled") return;
      for (const c of result.value) {
        const abbr = c.abbr?.trim();
        if (!abbr) continue;
        const key = abbr.toUpperCase();
        const known = byAbbr.get(key) ?? {
          abbr,
          name: c.name || abbr,
          state: c.state ?? null,
          country: c.country ?? null,
          tournCount: 0,
          ids: {},
        };
        known.ids[order[i]] ??= c.id;
        known.tournCount += c.tournCount ?? 0;
        byAbbr.set(key, known);
      }
    });
    return [...byAbbr.values()].sort((a, b) => b.tournCount - a.tournCount || a.abbr.localeCompare(b.abbr));
  }

  /** Lists `source`'s tournaments starting in `year`, a page at a time, until `key` is known. */
  async function scanYear(source: TournamentSource, year: number, key: string, signal?: AbortSignal): Promise<number | null> {
    const startAfter = new Date(Date.UTC(year, 0, 1) - 1).toISOString();
    const startBefore = new Date(Date.UTC(year + 1, 0, 1)).toISOString();
    for (let page = 0; page < YEAR_PAGE_LIMIT; page++) {
      const query = new URLSearchParams({ startAfter, startBefore, limit: String(YEAR_PAGE_SIZE), offset: String(page * YEAR_PAGE_SIZE) });
      const rows = await get<ListedTourn[]>(baseOf(source), `/rest/tourns?${query}`, signal);
      if (!Array.isArray(rows)) return null;
      for (const row of rows) {
        if (live && !sources.has(row.id)) sources.set(row.id, source);
        remember(row.id, row);
      }
      const found = ids.get(key);
      if (found !== undefined) return found;
      if (rows.length < YEAR_PAGE_SIZE) return null;
    }
    return null;
  }

  /**
   * The Tabroom tourn id a `/<year>/<slug>` URL names: from tournaments already
   * seen, then the upcoming list, then each source's tournaments for that year
   * (hosted first). Rejects with a 404 when nothing by that name started then.
   */
  async function resolve(year: number, slug: string, signal?: AbortSignal): Promise<number> {
    const key = slugKey(year, slug);
    const known = ids.get(key);
    if (known !== undefined) return known;
    await upcoming(signal).catch((error) => {
      if (signal?.aborted) throw error;
    });
    const listed = ids.get(key);
    if (listed !== undefined) return listed;
    for (const source of live ? (["hosted", "tabroom"] as const) : (["hosted"] as const)) {
      try {
        const found = await scanYear(source, year, key, signal);
        if (found !== null) return found;
      } catch (error) {
        if (signal?.aborted || !(error instanceof TournamentsApiError)) throw error;
      }
    }
    throw new TournamentsApiError(404, `No tournament named “${slug}” started in ${year}.`);
  }

  return {
    upcoming,
    pastTournaments,
    recentResults,
    activeCircuits,
    invite,
    resolve,
    /**
     * A tournament's year and name slug, once its invite, a list or a lookup
     * has named it. Undefined for a tournament that shares its name and year
     * with one seen first, so its links keep its id rather than resolve to the other.
     */
    slugOf: (tournId: number): TournamentSlug | undefined => {
      const named = slugs.get(tournId);
      return named && ids.get(slugKey(named.year, named.slug)) === tournId ? named : undefined;
    },
    /** Records a tournament's name and start date for its links (`remember` is called for every row the client reads). */
    remember,
    /** Which source a tournament was read from, once its invite or the upcoming list has loaded. */
    sourceOf: (tournId: number): TournamentSource | undefined => (live ? sources.get(tournId) : "hosted"),
    /**
     * A judge of a tournament hosted here: their paradigm and judging record
     * from this site's own Tabroom API (`/rest/paradigms/:id` and `/record`,
     * which need the viewer signed in). The paradigm comes back as plain
     * text, since the browser has no sanitizer for Tabroom's HTML. `null`
     * when neither answers.
     */
    hostedJudgeProfile: async (personId: number, signal?: AbortSignal): Promise<JudgeProfile | null> => {
      const [details, record] = await Promise.all([
        get<unknown>(base, `/rest/paradigms/${personId}`, signal).catch(() => null),
        get<unknown>(base, `/rest/paradigms/${personId}/record`, signal).catch(() => null),
      ]);
      const paradigm = readParadigmDetails(details);
      const rows = readJudgeRecord(record);
      if (!paradigm && !Array.isArray(record)) return null;
      return {
        personId,
        name: paradigm?.name ?? "",
        paradigmHtml: null,
        paradigmText: paradigm?.paradigm ? htmlParagraphs(paradigm.paradigm) : null,
        lastReviewed: paradigm?.lastReviewed ?? null,
        record: rows,
        certifications: paradigm?.certifications ?? [],
        source: "hosted",
        syncedAt: null,
      };
    },
    /** The entries registered in one event, when the tournament publishes its field. */
    field: async (tournId: number, eventAbbr: string, signal?: AbortSignal) =>
      get<EventField>(await rootFor(tournId, signal), `/rest/tourns/${tournId}/events/${encodeURIComponent(eventAbbr)}/field`, signal),
    rounds: async (tournId: number, signal?: AbortSignal) =>
      get<PublishedRound[]>(await rootFor(tournId, signal), `/rest/tourns/${tournId}/rounds`, signal),
    /**
     * One round's pairings. Live Tabroom serves a round only under its
     * `/results` path (which carries the same sections), so a 404 on the
     * schematic falls back to it.
     */
    round: async (tournId: number, eventAbbr: string, roundName: string, signal?: AbortSignal) => {
      const root = await rootFor(tournId, signal);
      const path = `/pages/invite/${tournId}/${encodeURIComponent(eventAbbr)}/${encodeURIComponent(roundName)}`;
      try {
        return await get<RoundSchematic>(root, path, signal);
      } catch (error) {
        if (!(error instanceof TournamentsApiError) || error.status !== 404) throw error;
        return get<RoundSchematic>(root, `${path}/results`, signal).catch(() => {
          throw error;
        });
      }
    },
    /**
     * One round's posted results (`/pages/invite/:id/:event/:round/results`):
     * the round's sections with each judge's ballot, or null when the round
     * has no public results yet.
     */
    roundResults: async (tournId: number, eventAbbr: string, roundName: string | number, signal?: AbortSignal): Promise<RoundSchematic | null> => {
      const root = await rootFor(tournId, signal);
      const path = `/pages/invite/${tournId}/${encodeURIComponent(eventAbbr)}/${encodeURIComponent(String(roundName))}/results`;
      try {
        return await get<RoundSchematic>(root, path, signal);
      } catch (error) {
        if (error instanceof TournamentsApiError && error.status === 404) return null;
        throw error;
      }
    },
    /**
     * Live seeds and top speakers for every event, from the prelim ballots
     * posted so far (see `./live-standings`). Rounds are read a few at a time;
     * a round that fails to load is left out of this pass rather than failing
     * the whole table, so a slow Tabroom answer never blanks the standings.
     */
    liveStandings: async (tournId: number, signal?: AbortSignal): Promise<EventStandings[]> => {
      const root = await rootFor(tournId, signal);
      const rounds = (await get<PublishedRound[]>(root, `/rest/tourns/${tournId}/rounds`, signal)).filter((r) => r?.Event && isPrelimRound(r));
      const found: RoundSchematic[] = [];
      let next = 0;
      const worker = async () => {
        while (next < rounds.length) {
          const round = rounds[next++];
          const path = `/pages/invite/${tournId}/${encodeURIComponent(round.Event.abbr)}/${encodeURIComponent(String(round.name))}/results`;
          const res = await get<RoundSchematic>(root, path, signal).catch(() => null);
          if (res?.Sections) found.push({ ...res, type: res.type ?? round.type, Event: res.Event ?? round.Event, name: res.name ?? round.name });
        }
      };
      await Promise.all(Array.from({ length: Math.min(LIVE_ROUND_CONCURRENCY, rounds.length) }, worker));
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      return computeLiveStandings(found);
    },
    results: async (tournId: number, signal?: AbortSignal) =>
      get<Record<string, ResultsIndexEvent>>(await rootFor(tournId, signal), `/rest/tourns/${tournId}/results`, signal),
    resultSet: async (tournId: number, resultSetId: number, signal?: AbortSignal) =>
      get<ResultSet[]>(await rootFor(tournId, signal), `/rest/tourns/${tournId}/results/${resultSetId}`, signal),
    /**
     * A live Tabroom tournament's sidebar (pages, circuits, past editions,
     * deadlines), scraped by the host's proxy at `{liveApiBase}/sidebar/:id`.
     * Null for a hosted tournament, without a live proxy, or when the proxy
     * cannot read it — callers fall back to the invite. Fetched once per tournament.
     */
    sidebar: async (tournId: number, signal?: AbortSignal): Promise<TournamentSidebar | null> => {
      if (!live || (await rootFor(tournId, signal)) !== live) return null;
      let pending = sidebars.get(tournId);
      if (!pending) {
        pending = get<TournamentSidebar>(live, `/sidebar/${tournId}`).catch(() => null);
        sidebars.set(tournId, pending);
        // A failed read is retried on the next visit rather than remembered.
        void pending.then((found) => found || sidebars.delete(tournId));
      }
      return pending;
    },
    /** Where a posted document can be downloaded; Tabroom keeps them on S3. */
    fileUrl: (tournId: number, file: { id: number; filename: string | null }): string | null =>
      file.filename ? `https://s3.amazonaws.com/tabroom-files/tourns/${tournId}/postings/${file.id}/${encodeURIComponent(file.filename)}` : null,
    /** Creates a tournament owned by the signed-in user, on this site's API. */
    createTournament: (input: CreateTournamentInput, signal?: AbortSignal) =>
      request<{ tournament: CreatedTournament }>(base, "/host/tourns", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(input),
      }).then((body) => {
        sources.set(body.tournament.id, "hosted");
        remember(body.tournament.id, body.tournament);
        return body.tournament;
      }),
    /** The tournaments the signed-in user owns, newest first. */
    myTournaments: (signal?: AbortSignal) => get<{ tournaments: OwnedTournament[] }>(base, "/host/tourns", signal),
    /** Deletes a tournament the signed-in user created, or that admin rules let them run. */
    deleteTournament: (tournId: number, signal?: AbortSignal) =>
      request<{ ok: true; id: number }>(base, `/host/tourns/${tournId}`, {
        method: "DELETE",
        signal,
        headers: { accept: "application/json" },
      }),
    /** A hosted tournament's admin view: its owner's, or the demo's as the mock admin. */
    admin: (tournId: number, signal?: AbortSignal) => get<TournamentAdmin>(base, `/host/tourns/${tournId}/admin`, signal),
    /** A hosted tournament's timeslots and judge categories, from upstream's tab API (owners and admins only). */
    setup: (tournId: number, signal?: AbortSignal): Promise<TournamentSetup> =>
      Promise.all([
        get<TabroomTimeslot[]>(base, `/tab/tourns/${tournId}/timeslots`, signal),
        get<TabroomCategory[]>(base, `/tab/tourns/${tournId}/categories`, signal),
      ]).then(([timeslots, categories]) => ({ timeslots, categories })),
    ensureDemo,
    /** Saves one edit to the demo tournament's mock data. */
    editDemo: (edit: DemoEdit, signal?: AbortSignal) =>
      request<{ ok: true }>(base, "/host/demo/edit", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(edit),
      }),
    /** A demo round's sections, for editing its pairings. */
    demoSections: (roundId: number, signal?: AbortSignal) =>
      get<{ sections: DemoSection[] }>(base, `/host/demo/rounds/${roundId}/sections`, signal).then((body) => body.sections),
    /** Reloads the demo tournament's seed, undoing every edit. */
    resetDemo: (signal?: AbortSignal) =>
      request<{ tournId: number; seeded: boolean }>(base, "/host/demo/reset", {
        method: "POST",
        signal,
        headers: { accept: "application/json" },
      }),
  };
}

export type TournamentsClient = ReturnType<typeof createTournamentsClient>;
