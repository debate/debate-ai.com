/**
 * Shared column helpers for the upcoming and results tournament grids:
 * location (or Online / Hybrid), teams entered, debate-then-speech formats,
 * and dates.
 *
 * Live Tabroom's `/pages/invite/upcoming` sends `schoolCount`, `events`,
 * `eventTypes`, and site counts (`online` / `hybrid` / `inPerson`). Past rows
 * from `/rest/tourns` omit those, so the grid shows an em dash rather than
 * inventing values.
 */

import { csvParts, type UpcomingCsvField, type UpcomingTournament } from "./client";

/** Columns in the upcoming / results tables (name + four data cells). */
export const TOURNAMENT_GRID_COLUMNS = 5;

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
 * Location column text: Online or Hybrid when the tournament is run that way,
 * otherwise city/state. Online and hybrid replace the city even when a venue
 * is also listed.
 */
export function tournamentLocationLabel(
  t: Pick<UpcomingTournament, "location" | "state" | "online" | "hybrid" | "inPerson" | "modes">,
): string {
  const mode = tournamentGridMode(t);
  return mode ? tournamentModeLabel(mode) : tournamentLocation(t);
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
const DEBATE_EVENT_TYPES = new Set(["debate", "congress", "wsdc", "wudc", "academic"]);

/**
 * Tokens that mark a debate / congress / WSDC abbreviation. Optional trailing
 * letters cover division suffixes (`DIB`, `ExtB`, `HIA`) and hyphenated levels
 * (`LD-N`) after splitting.
 */
const DEBATE_TOKEN =
  /^(?:ld|pf|cx|pol(?:icy)?|parl(?:i)?|bp|wsd(?:c)?|world|cong(?:ress)?|bq|ipda|ndt|ceda|pfd)[a-z]?$/i;
const SPEECH_TOKEN =
  /^(?:oo|di|hi|duo|duet|ext|imp|inf(?:o)?|poi|poe|dec|oa|opp|spr|pro(?:se)?|ix|dx|oi|oratory|extemp|humorous|dramatic|poetry)[a-z]?$/i;

/** Candidates to test an abbreviation against: whole, hyphen parts, stripped core. */
function abbrCandidates(abbr: string): string[] {
  const raw = abbr.trim();
  if (!raw) return [];
  const parts = raw.split(/[-_\s]+/).filter(Boolean);
  const glued = raw.replace(/[-_\s]+/g, "");
  const stripped = glued
    .replace(/^(?:jv|nov|var|open|op|varsity|novice|ms|hs|am|bm|bo|bn|be|ae|ao|an)(?=[a-z])/i, "")
    .replace(/^(?:v|j|n|o|m)(?=[a-z]{2,})/i, "");
  return [...new Set([raw, glued, stripped, ...parts].filter(Boolean))];
}

export type FormatKind = "debate" | "speech" | "other";

/** Whether an event abbreviation is debate-family, speech, or unclassified. */
export function formatKindOf(abbr: string): FormatKind {
  const candidates = abbrCandidates(abbr);
  if (candidates.length === 0) return "other";
  if (candidates.some((c) => DEBATE_TOKEN.test(c))) return "debate";
  if (candidates.some((c) => SPEECH_TOKEN.test(c))) return "speech";
  if (/cong|wsd|world|parl|policy|lincoln|forum/i.test(abbr)) return "debate";
  if (/orat|extemp|humor|drama|poet|prose|duo|duet|interp|declam/i.test(abbr)) return "speech";
  return "other";
}

/**
 * Event abbreviations offered at a tournament, debate-family first, then
 * unclassified, then speech — preserving relative order inside each bucket.
 */
export function formatsOffered(events: UpcomingCsvField | undefined): string[] {
  const parts = csvParts(events);
  const debate: string[] = [];
  const other: string[] = [];
  const speech: string[] = [];
  for (const abbr of parts) {
    const kind = formatKindOf(abbr);
    if (kind === "debate") debate.push(abbr);
    else if (kind === "speech") speech.push(abbr);
    else other.push(abbr);
  }
  return [...debate, ...other, ...speech];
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

/** Formats column text: event abbreviations when known, else ordered event types. */
export function tournamentFormatsLabel(t: Pick<UpcomingTournament, "events" | "eventTypes">): string {
  return formatsOfferedLabel(t.events) || eventTypesOrderedLabel(t.eventTypes);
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
