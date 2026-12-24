/**
 * @fileoverview Pairing tournament judge openings with judges who listed
 * themselves as available.
 *
 * A host names how many judges each event needs. A listed judge matches an
 * opening when their listing is active, they judge that event's format (an
 * empty format list means any format), and one of their weekends overlaps the
 * tournament dates. A judge who did not list a weekend covering those dates
 * is left out. Pairing fills each event up to the count the host asked for,
 * most recently updated listings first.
 *
 * @module debate-practice-rounds/judge-pool/pair-openings
 */

import type { PracticeFormat } from "../practice-partners/types";
import { addDays } from "./season-calendar";
import type { JudgeListingInput, JudgePoolEntry, JudgeTournamentOpening } from "./types";

/** One event on a hosted tournament that asked for judges. */
export interface JudgeOpening {
  tournId: number;
  tournamentName: string;
  eventId: number;
  eventAbbr: string;
  eventName: string;
  /** ISO day, or a datetime whose first ten characters are the day. */
  start: string;
  end: string;
  judgesNeeded: number;
  /** Hosted tournament page, when the reader should be able to open it. */
  href?: string;
}

/** A judge the host can see on a paired opening. */
export interface PairedJudge {
  id: string;
  name: string;
  imageUrl: string | null;
}

/** One opening after judges were assigned, up to `judgesNeeded`. */
export interface PairedOpening extends JudgeOpening {
  judges: PairedJudge[];
  remaining: number;
}

const FORMAT_BY_ABBR: Record<string, PracticeFormat> = {
  policy: "policy",
  cx: "policy",
  "policy debate": "policy",
  ld: "ld",
  "lincoln douglas": "ld",
  "lincoln-douglas": "ld",
  pf: "pf",
  "public forum": "pf",
  parli: "parli",
  parliamentary: "parli",
  bp: "parli",
  "british parliamentary": "parli",
  ap: "parli",
  "asian parliamentary": "parli",
  ipda: "parli",
  bq: "pf",
  "big questions": "pf",
  wsdc: "worlds",
  "world schools": "worlds",
  congress: "congress",
  "congressional debate": "congress",
};

/** The practice format a hosted event maps to, or `null` when it is unknown. */
export function practiceFormatForEvent(abbr: string, name = ""): PracticeFormat | null {
  return FORMAT_BY_ABBR[abbr.trim().toLowerCase()] ?? FORMAT_BY_ABBR[name.trim().toLowerCase()] ?? null;
}

/** The calendar day of an ISO datetime or day string. */
export function isoDayOf(value: string): string | null {
  const day = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * Whether a listed Saturday weekend covers the tournament dates. Availability
 * is stored as Saturday keys; a weekend covers Friday through Sunday.
 */
export function weekendOverlapsTournament(saturday: string, start: string, end: string): boolean {
  const startDay = isoDayOf(start);
  const endDay = isoDayOf(end);
  if (!startDay || !endDay || !/^\d{4}-\d{2}-\d{2}$/.test(saturday)) return false;
  const friday = addDays(saturday, -1);
  const sunday = addDays(saturday, 1);
  return friday <= endDay && sunday >= startDay;
}

/** Whether this listing is free on the tournament dates and judges the event. */
export function judgeMatchesOpening(listing: JudgeListingInput, opening: JudgeOpening): boolean {
  if (!listing.active || listing.weekends.length === 0) return false;
  if (!listing.weekends.some((weekend) => weekendOverlapsTournament(weekend, opening.start, opening.end))) {
    return false;
  }
  const format = practiceFormatForEvent(opening.eventAbbr, opening.eventName);
  if (!format) return listing.formats.length === 0;
  return listing.formats.length === 0 || listing.formats.includes(format);
}

const byRecent = (a: JudgePoolEntry, b: JudgePoolEntry) => b.updatedAt - a.updatedAt || a.judge.id.localeCompare(b.judge.id);

/**
 * Fill each opening with matching judges, up to the count the host asked for.
 * Judges who are unavailable on those dates never appear.
 */
export function pairOpenings(openings: readonly JudgeOpening[], judges: readonly JudgePoolEntry[]): PairedOpening[] {
  const ranked = [...judges].sort(byRecent);
  return openings
    .filter((opening) => opening.judgesNeeded > 0)
    .map((opening) => {
      const matched = ranked.filter((entry) => judgeMatchesOpening(entry, opening)).slice(0, opening.judgesNeeded);
      return {
        ...opening,
        judges: matched.map((entry) => ({
          id: entry.judge.id,
          name: entry.judge.name,
          imageUrl: entry.judge.imageUrl,
        })),
        remaining: Math.max(0, opening.judgesNeeded - matched.length),
      };
    });
}

/**
 * Tournaments this listed judge should see: ones they match where they were
 * paired, or where openings remain after pairing.
 */
export function openingsForJudge(
  paired: readonly PairedOpening[],
  judgeId: string,
  listing: JudgeListingInput | null,
): JudgeTournamentOpening[] {
  if (!listing) return [];
  return paired
    .filter((opening) => judgeMatchesOpening(listing, opening))
    .filter((opening) => opening.judges.some((judge) => judge.id === judgeId) || opening.remaining > 0)
    .map((opening) => ({
      tournId: opening.tournId,
      tournamentName: opening.tournamentName,
      eventId: opening.eventId,
      eventAbbr: opening.eventAbbr,
      eventName: opening.eventName,
      start: opening.start,
      end: opening.end,
      judgesNeeded: opening.judgesNeeded,
      remaining: opening.remaining,
      paired: opening.judges.some((judge) => judge.id === judgeId),
      href: opening.href ?? `/tournament/${opening.tournId}`,
    }));
}
