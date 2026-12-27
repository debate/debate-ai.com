/**
 * Shared column helpers for the upcoming and results tournament grids:
 * location (or Online / Hybrid), debate schools, debate teams, speakers,
 * debate events, speech events (Congress included), and dates.
 *
 * Live Tabroom's `/pages/invite/upcoming` sends `schoolCount`, `events`,
 * `eventTypes`, and site counts (`online` / `hybrid` / `inPerson`). Past rows
 * from `/rest/tourns` omit those; recent-results rows fill them from each
 * tournament's invite. When a list row still has none of those fields, the
 * grid shows an em dash rather than inventing values.
 */

import { csvParts, type UpcomingCsvField, type UpcomingTournament } from "./client";

/** Columns in the upcoming / results tables (name + eight data cells). */
export const TOURNAMENT_GRID_COLUMNS = 9;

/** Column keys for the upcoming / results tournament grid (render order). */
export const TOURNAMENT_GRID_COLUMN_KEYS = [
  "name",
  "location",
  "circuits",
  "schools",
  "teams",
  "debate",
  "speakers",
  "speech",
  "date",
] as const;

/** The union of the grid column keys. */
export type TournamentGridColumnKey = (typeof TOURNAMENT_GRID_COLUMN_KEYS)[number];

/** Human-readable label for each column header. */
export const TOURNAMENT_GRID_COLUMN_LABELS: Record<TournamentGridColumnKey, string> = {
  name: "Name",
  location: "Location",
  circuits: "Circuits",
  schools: "Debate schools",
  teams: "Debate teams",
  speakers: "Speakers",
  debate: "Debate",
  speech: "Speech",
  date: "Date",
};

/** Default pixel widths of each column before any user resize. */
export const TOURNAMENT_GRID_DEFAULT_WIDTHS: Record<TournamentGridColumnKey, number> = {
  name: 200,
  location: 120,
  circuits: 64,
  schools: 100,
  teams: 100,
  speakers: 90,
  debate: 150,
  speech: 150,
  date: 140,
};

/** A site-count field from Tabroom: number of sites of that kind, or a boolean-ish flag. */
function siteCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Location line: city/venue plus state when both exist.
 * Past rows use `city` mapped into `location` by the client.
 */
export function tournamentLocation(t: Pick<UpcomingTournament, "location" | "state">): string {
  return [t.location, t.state].filter(Boolean).join(", ");
}

/**
 * Location column text: Online when the tournament is fully online; Hybrid
 * plus the city/state when it runs both ways; otherwise city/state.
 */
export function tournamentLocationLabel(
  t: Pick<UpcomingTournament, "location" | "state" | "online" | "hybrid" | "inPerson" | "modes">,
): string {
  const mode = tournamentGridMode(t);
  if (mode === "online") return tournamentModeLabel(mode);
  if (mode === "hybrid") {
    const city = hybridCityLabel(t);
    return city ? `${tournamentModeLabel(mode)}, ${city}` : tournamentModeLabel(mode);
  }
  return tournamentLocation(t);
}

/** City/state after Hybrid, omitting a city that is itself "Hybrid". */
function hybridCityLabel(t: Pick<UpcomingTournament, "location" | "state">): string {
  const place = (t.location ?? "").trim();
  if (!place || place.toLowerCase() === "hybrid") return (t.state ?? "").trim();
  return tournamentLocation(t);
}

/**
 * Schools registered on Tabroom's upcoming list. Only a fallback for the
 * Debate teams column: per-event entry counts (from the invite) replace it.
 */
export function teamsEnteredLabel(t: Pick<UpcomingTournament, "schoolCount">): string {
  const n = Number(t.schoolCount);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(Math.trunc(n));
}

export interface EntryCounts {
  /** Entries in debate divisions (teams, or single debaters in LD). */
  teams: number | null;
  /** Entries in speech events and Congress (individual speakers). */
  speakers: number | null;
}

/**
 * Debate-team and speaker totals from per-event invite entry counts. Debate
 * events add to teams; speech and Congress add to speakers. Null when the row
 * has no per-event counts, so the grid can show an em dash instead of zero.
 */
export function tournamentEntryCounts(t: Pick<UpcomingTournament, "listedEvents">): EntryCounts {
  let teams = 0;
  let speakers = 0;
  let counted = false;
  for (const event of t.listedEvents ?? []) {
    if (event.entryCount == null) continue;
    const n = Number(event.entryCount);
    if (!Number.isFinite(n) || n < 0) continue;
    counted = true;
    if (formatColumnOf(event.abbr, event.type) === "speech") speakers += Math.trunc(n);
    else teams += Math.trunc(n);
  }
  if (!counted) return { teams: null, speakers: null };
  return { teams, speakers };
}

/** Debate-family event types Tabroom lists on upcoming rows. */
const DEBATE_EVENT_TYPES = new Set(["debate", "congress", "wsdc", "wudc", "academic", "mock_trial"]);

/**
 * Tokens that mark a debate / congress / WSDC abbreviation. Optional trailing
 * letters cover division suffixes (`DIB`, `ExtB`, `HIA`) and hyphenated levels
 * (`LD-N`) after splitting. Single-letter A/B/C/D prefixes are stripped the
 * same way as V/JV, so `BPF` is PF and `BPOI` is POI.
 */
const DEBATE_TOKEN =
  /^(?:ld|pf|cx|pfd|pd|pol(?:icy)?|parl(?:i)?|bp|wsd(?:c)?|world|cong(?:ress)?|con|cd|cngrs|bq|ipda|ndt|ceda)[a-z]{0,3}$/i;
/** Congress codes: individual speakers, so the grid lists them under Speech. */
const CONGRESS_TOKEN = /^(?:cong(?:ress)?|con|cd|cngrs|house|senate|sen)[a-z]{0,3}$/i;
const SPEECH_TOKEN =
  /^(?:oo|di|hi|da|duo|duet|ext|imp|im|inf(?:o)?|poi|poe|po|pr|pro(?:se)?|ix|dx|fx|nx|usx|oi|oa|opp|spr|dec|ex|sto|st|oratory|extemp|humorous|dramatic|poetry)[a-z]{0,3}$/i;

/**
 * Candidates to test an abbreviation against: the whole code, separator
 * parts, and division-stripped cores. Do not glue separator parts together —
 * `B.POE` glued is `BPOE`, which matches the British Parliamentary token `bp`.
 */
function abbrCandidates(abbr: string): string[] {
  const raw = abbr.trim();
  if (!raw) return [];
  const parts = raw.split(/[-_./\s]+/).filter(Boolean);
  if (parts.length > 1) {
    return [...new Set([raw, ...parts, ...parts.map(stripDivision)].filter(Boolean))];
  }
  return [...new Set([raw, stripDivision(raw)].filter(Boolean))];
}

/** Drop grade / division prefixes and suffixes tournaments glue onto a format code. */
function stripDivision(token: string): string {
  return token
    .replace(/^\d+[a-z]?(?=[a-z]{2,})/i, "")
    .replace(/^(?:jv|nov|var|open|op|varsity|novice|ms|hs|jh|jr|ch|am|bm|bo|bn|be|ae|ao|an)(?=[a-z])/i, "")
    .replace(/^(?:v|j|n|o|m|a|b|c|d)(?=[a-z]{2,})/i, "");
}

export type FormatKind = "debate" | "speech" | "other";

/** Which grid column an event belongs to: debate, or speech (Congress included). */
export type FormatColumn = "debate" | "speech";

/** Whether an event abbreviation is debate-family, speech, or unclassified. */
export function formatKindOf(abbr: string, type?: string | null): FormatKind {
  const kind = (type ?? "").trim().toLowerCase();
  if (kind === "speech") return "speech";
  if (DEBATE_EVENT_TYPES.has(kind)) return "debate";
  const candidates = abbrCandidates(abbr);
  if (candidates.length === 0) return "other";
  // Speech first: `BPOI` matches British Parliamentary `bp` as a whole, but
  // the stripped core `POI` is Program Oral Interpretation.
  if (candidates.some((c) => SPEECH_TOKEN.test(c))) return "speech";
  if (candidates.some((c) => DEBATE_TOKEN.test(c))) return "debate";
  if (/cong|wsd|world|parl|policy|lincoln|forum/i.test(abbr)) return "debate";
  if (/orat|extemp|humor|drama|poet|prose|duo|duet|interp|declam/i.test(abbr)) return "speech";
  return "other";
}

/** Whether an event is Congress (Student Congress / House / Senate). */
export function isCongressEvent(abbr: string, type?: string | null): boolean {
  if ((type ?? "").trim().toLowerCase() === "congress") return true;
  if (abbrCandidates(abbr).some((c) => CONGRESS_TOKEN.test(c))) return true;
  return /congress/i.test(abbr);
}

/**
 * Grid column for one event: speech events and Congress go under Speech;
 * every other debate-family or unclassified code goes under Debate.
 */
export function formatColumnOf(abbr: string, type?: string | null): FormatColumn {
  if (isCongressEvent(abbr, type)) return "speech";
  return formatKindOf(abbr, type) === "speech" ? "speech" : "debate";
}

export interface FormatColumns {
  debate: string[];
  speech: string[];
}

function listedEvents(
  t: Pick<UpcomingTournament, "events" | "listedEvents">,
): Array<{ abbr: string; type?: string | null }> {
  if (t.listedEvents?.length) return t.listedEvents.filter((e) => e.abbr?.trim());
  return csvParts(t.events).map((abbr) => ({ abbr }));
}

/**
 * Event abbreviations offered at a tournament, split into Debate (LD, PF,
 * Policy, WSD and every other debate code) and Speech (speech events plus
 * Congress). Unclassified codes stay under Debate so they remain on the list.
 * Relative order inside each column is preserved.
 */
export function tournamentFormatColumns(
  t: Pick<UpcomingTournament, "events" | "eventTypes" | "listedEvents">,
): FormatColumns {
  const debate: string[] = [];
  const speech: string[] = [];
  const events = listedEvents(t);
  if (events.length > 0) {
    for (const event of events) {
      if (formatColumnOf(event.abbr, event.type) === "speech") speech.push(event.abbr);
      else debate.push(event.abbr);
    }
    return { debate, speech };
  }
  for (const type of csvParts(t.eventTypes)) {
    const kind = type.toLowerCase();
    if (kind === "speech" || kind === "congress") speech.push(type);
    else debate.push(type);
  }
  return { debate, speech };
}

/**
 * Debate-division abbreviations for the school count: the same Debate column
 * the grid already uses. Speech events and Congress stay out.
 */
export function debateDivisionAbbrs(
  t: Pick<UpcomingTournament, "events" | "eventTypes" | "listedEvents">,
): string[] {
  return tournamentFormatColumns(t).debate;
}

/**
 * Unique trimmed school names from published event fields. Entries with no
 * school name are skipped. Null when none of the fields carried an Entries
 * list, so the grid can show an em dash instead of inventing zero.
 */
export function uniqueDebateSchoolCount(
  fields: ReadonlyArray<{ Entries?: ReadonlyArray<{ School?: { name?: string | null } | null }> | null } | null | undefined>,
): number | null {
  const names = new Set<string>();
  let sawField = false;
  for (const field of fields) {
    if (!field || !Array.isArray(field.Entries)) continue;
    sawField = true;
    for (const entry of field.Entries) {
      const name = entry?.School?.name?.trim();
      if (name) names.add(name);
    }
  }
  return sawField ? names.size : null;
}

/** Comma-joined codes for one format column, or empty when that bucket is empty. */
export function formatColumnLabel(codes: readonly string[]): string {
  return codes.join(", ");
}

/**
 * Event abbreviations offered at a tournament, debate (and unclassified)
 * first, then speech and Congress — preserving relative order inside each.
 */
export function formatsOffered(events: UpcomingCsvField | undefined): string[] {
  const cols = tournamentFormatColumns({ events });
  return [...cols.debate, ...cols.speech];
}

/** Comma-joined {@link formatsOffered}, or empty when the row has no events. */
export function formatsOfferedLabel(events: UpcomingCsvField | undefined): string {
  return formatsOffered(events).join(", ");
}

/**
 * When events are missing but `eventTypes` is present (unusual on live
 * Tabroom, possible on thin past rows), list debate-family types first, then
 * speech and Congress.
 */
export function eventTypesOrderedLabel(eventTypes: UpcomingCsvField | undefined): string {
  const parts = csvParts(eventTypes);
  if (parts.length === 0) return "";
  const isSpeech = (t: string) => t.toLowerCase() === "speech" || t.toLowerCase() === "congress";
  const debate = parts.filter((t) => DEBATE_EVENT_TYPES.has(t.toLowerCase()) && !isSpeech(t));
  const speech = parts.filter(isSpeech);
  const rest = parts.filter((t) => !DEBATE_EVENT_TYPES.has(t.toLowerCase()) && !isSpeech(t));
  return [...debate, ...rest, ...speech].join(", ");
}

/** Combined formats text: event abbreviations when known, else ordered event types. */
export function tournamentFormatsLabel(t: Pick<UpcomingTournament, "events" | "eventTypes" | "listedEvents">): string {
  const cols = tournamentFormatColumns(t);
  return formatColumnLabel([...cols.debate, ...cols.speech]) || eventTypesOrderedLabel(t.eventTypes);
}

export type TournamentMode = "online" | "hybrid";

/**
 * Online / hybrid mode for the location column. Uses Tabroom site counts when
 * present (`online` / `hybrid` / `inPerson`), then a legacy `modes` string.
 * Pure in-person tournaments return null so the cell keeps the city/state.
 */
export function tournamentModeOf(
  t: Pick<UpcomingTournament, "online" | "hybrid" | "inPerson" | "modes">,
): TournamentMode | null {
  const online = siteCount(t.online);
  const hybrid = siteCount(t.hybrid);
  const inPerson = siteCount(t.inPerson);
  if (hybrid > 0 || (online > 0 && inPerson > 0)) return "hybrid";
  if (online > 0) return "online";
  const modes = (t.modes ?? "").toLowerCase();
  if (/\bhybrid\b/.test(modes)) return "hybrid";
  if (/\b(?:online|virtual)\b/.test(modes)) return "online";
  return null;
}

export function tournamentModeLabel(mode: TournamentMode): string {
  return mode === "online" ? "Online" : "Hybrid";
}

/**
 * Mode shown in the location column. Past `/rest/tourns` rows omit site
 * counts, and some Tabroom rows put the city as "Online" or "Hybrid" even
 * when the counts say in-person, so those location values count too.
 */
export function tournamentGridMode(
  t: Pick<UpcomingTournament, "location" | "online" | "hybrid" | "inPerson" | "modes">,
): TournamentMode | null {
  const counted = tournamentModeOf(t);
  if (counted) return counted;
  const place = (t.location ?? "").trim().toLowerCase();
  if (place === "hybrid") return "hybrid";
  if (place === "online" || place === "virtual") return "online";
  return null;
}
