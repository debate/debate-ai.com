/**
 * Shared column helpers for the upcoming and results tournament grids:
 * location (or Online / Hybrid), teams entered, LD/PF, other debate, speech,
 * and dates.
 *
 * Live Tabroom's `/pages/invite/upcoming` sends `schoolCount`, `events`,
 * `eventTypes`, and site counts (`online` / `hybrid` / `inPerson`). Past rows
 * from `/rest/tourns` omit those; recent-results rows fill them from each
 * tournament's invite. When a list row still has none of those fields, the
 * grid shows an em dash rather than inventing values.
 */

import { csvParts, type UpcomingCsvField, type UpcomingTournament } from "./client";

/** Columns in the upcoming / results tables (name + six data cells). */
export const TOURNAMENT_GRID_COLUMNS = 7;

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
 * Teams entered for the grid. Tabroom's upcoming list exposes registered
 * schools as `schoolCount` (the heatmap already treats that as "teams");
 * there is no separate entry-count on the list endpoints.
 */
export function teamsEnteredLabel(t: Pick<UpcomingTournament, "schoolCount">): string {
  const n = Number(t.schoolCount);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(Math.trunc(n));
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
const LD_PF_TOKEN = /^(?:ld|pf|pfd)[a-z]{0,3}$/i;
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

export type DebateColumn = "ldpf" | "other";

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

/** LD / PF versus every other debate-family code, used to split the two debate columns. */
export function debateColumnOf(abbr: string): DebateColumn {
  const candidates = abbrCandidates(abbr);
  if (candidates.some((c) => LD_PF_TOKEN.test(c))) return "ldpf";
  if (/lincoln|forum/i.test(abbr)) return "ldpf";
  return "other";
}

export interface FormatColumns {
  ldpf: string[];
  debate: string[];
  speech: string[];
}

function listedEvents(t: Pick<UpcomingTournament, "events" | "listedEvents">): Array<{ abbr: string; type?: string | null }> {
  if (t.listedEvents?.length) return t.listedEvents.filter((e) => e.abbr?.trim());
  return csvParts(t.events).map((abbr) => ({ abbr }));
}

/**
 * Event abbreviations offered at a tournament, split into LD/PF, other debate,
 * and speech. Unclassified codes stay with other debate so they remain on the
 * list. Relative order inside each bucket is preserved.
 */
export function tournamentFormatColumns(
  t: Pick<UpcomingTournament, "events" | "eventTypes" | "listedEvents">,
): FormatColumns {
  const ldpf: string[] = [];
  const debate: string[] = [];
  const speech: string[] = [];
  const events = listedEvents(t);
  if (events.length > 0) {
    for (const event of events) {
      const kind = formatKindOf(event.abbr, event.type);
      if (kind === "speech") speech.push(event.abbr);
      else if (kind === "debate" && debateColumnOf(event.abbr) === "ldpf") ldpf.push(event.abbr);
      else debate.push(event.abbr);
    }
    return { ldpf, debate, speech };
  }
  for (const type of csvParts(t.eventTypes)) {
    const kind = type.toLowerCase();
    if (kind === "speech") speech.push(type);
    else if (kind === "debate") ldpf.push(type);
    else debate.push(type);
  }
  return { ldpf, debate, speech };
}

/** Comma-joined codes for one format column, or empty when that bucket is empty. */
export function formatColumnLabel(codes: readonly string[]): string {
  return codes.join(", ");
}

/**
 * Event abbreviations offered at a tournament, debate-family first, then
 * unclassified, then speech — preserving relative order inside each bucket.
 */
export function formatsOffered(events: UpcomingCsvField | undefined): string[] {
  const cols = tournamentFormatColumns({ events });
  return [...cols.ldpf, ...cols.debate, ...cols.speech];
}

/** Comma-joined {@link formatsOffered}, or empty when the row has no events. */
export function formatsOfferedLabel(events: UpcomingCsvField | undefined): string {
  return formatsOffered(events).join(", ");
}

/**
 * When events are missing but `eventTypes` is present (unusual on live
 * Tabroom, possible on thin past rows), list debate-family types first, then
 * speech.
 */
export function eventTypesOrderedLabel(eventTypes: UpcomingCsvField | undefined): string {
  const parts = csvParts(eventTypes);
  if (parts.length === 0) return "";
  const debate = parts.filter((t) => DEBATE_EVENT_TYPES.has(t.toLowerCase()));
  const speech = parts.filter((t) => t.toLowerCase() === "speech");
  const rest = parts.filter((t) => !DEBATE_EVENT_TYPES.has(t.toLowerCase()) && t.toLowerCase() !== "speech");
  return [...debate, ...rest, ...speech].join(", ");
}

/** Combined formats text: event abbreviations when known, else ordered event types. */
export function tournamentFormatsLabel(t: Pick<UpcomingTournament, "events" | "eventTypes" | "listedEvents">): string {
  const cols = tournamentFormatColumns(t);
  return formatColumnLabel([...cols.ldpf, ...cols.debate, ...cols.speech]) || eventTypesOrderedLabel(t.eventTypes);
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
