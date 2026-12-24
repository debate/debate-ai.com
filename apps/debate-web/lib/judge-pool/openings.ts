/**
 * @fileoverview Hosted-tournament judge openings, paired with listed judges.
 *
 * Judge needs live on each hosted event as `event_setting` `judges_needed`.
 * Pairing reads those rows from the same D1 as Tabroom's tables, then matches
 * them against `judge_pool_listings`. Missing Tabroom tables (a test database
 * that only built the app schema) yield no openings rather than a 500.
 *
 * @module lib/judge-pool/openings
 */

import { and, desc, eq } from "drizzle-orm";
import type { PracticePerson } from "@debate-ai/practice-rounds/src/practice-partners/types";
import { getTabroomD1 } from "@/lib/tournaments/handler";
import {
  openingsForJudge,
  pairOpenings,
  type JudgeOpening,
  type PairedOpening,
} from "@debate-ai/practice-rounds/src/judge-pool/pair-openings";
import type { JudgeListingInput, JudgePoolEntry, JudgeTournamentOpening } from "@debate-ai/practice-rounds/src/judge-pool/types";
import { isSeasonWeekend, isUpcomingWeekend } from "@debate-ai/practice-rounds/src/judge-pool/season-calendar";
import { isPracticeFormatId, isUsState, readStoredList } from "@debate-ai/practice-rounds/src/judge-pool/validation";
import { US_STATES, type UsState } from "@debate-ai/practice-rounds/src/judge-pool/types";

import type { getDBFromContext } from "@/lib/database/context";
import { judgePoolListings, user } from "@/lib/database/schema";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

const POOL_LIMIT = 200;

type OpeningRow = {
  tournId: number;
  tournamentName: string;
  eventId: number;
  eventAbbr: string;
  eventName: string;
  start: unknown;
  end: unknown;
  judgesNeeded: string | number;
  hidden: unknown;
};

const toWireTime = (value: Date) => Math.floor(value.getTime() / 1000);

function asRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && Array.isArray((result as { results?: unknown }).results)) {
    return (result as { results: T[] }).results;
  }
  return [];
}

function isoStamp(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value === "string" && value) {
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.length === 10 ? `${value}T00:00:00.000Z` : value;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function tournamentHref(tournId: number): string {
  return `/tournament/${tournId}`;
}

async function tabroomAll<T>(query: string, binds: unknown[] = []): Promise<T[]> {
  const d1 = await getTabroomD1();
  const statement = d1.prepare(query);
  const bound = binds.length > 0 ? statement.bind(...binds) : statement;
  return asRows<T>(await bound.all());
}

/** Hosted events that asked for judges and have not ended. */
export async function listJudgeOpenings(_db: Db, today: string, tournId?: number): Promise<JudgeOpening[]> {
  try {
    const result = await tabroomAll<OpeningRow>(
      `SELECT
        t.id AS tournId,
        t.name AS tournamentName,
        e.id AS eventId,
        e.abbr AS eventAbbr,
        e.name AS eventName,
        t.start AS start,
        t.end AS end,
        es.value AS judgesNeeded,
        t.hidden AS hidden
      FROM tourn t
      INNER JOIN event e ON e.tourn = t.id
      INNER JOIN event_setting es ON es.event = e.id AND es.tag = 'judges_needed'
      WHERE CAST(es.value AS INTEGER) > 0
        ${tournId != null ? "AND t.id = ?" : ""}`,
      tournId != null ? [tournId] : [],
    );
    const openings: JudgeOpening[] = [];
    for (const row of result) {
      if (Number(row.hidden ?? 0) === 1) continue;
      const start = isoStamp(row.start);
      const end = isoStamp(row.end);
      const judgesNeeded = Number(row.judgesNeeded);
      if (!start || !end || !Number.isFinite(judgesNeeded) || judgesNeeded <= 0) continue;
      if (end.slice(0, 10) < today) continue;
      openings.push({
        tournId: Number(row.tournId),
        tournamentName: String(row.tournamentName ?? ""),
        eventId: Number(row.eventId),
        eventAbbr: String(row.eventAbbr ?? ""),
        eventName: String(row.eventName ?? ""),
        start,
        end,
        judgesNeeded,
        href: tournamentHref(Number(row.tournId)),
      });
    }
    return openings;
  } catch {
    return [];
  }
}

/** Whether `email` owns or administers `tournId`. */
export async function canSeeTournamentPairings(_db: Db, email: string, tournId: number): Promise<boolean> {
  try {
    const result = await tabroomAll<{ tag: string | null; siteAdmin: unknown }>(
      `SELECT perm.tag AS tag, person.site_admin AS siteAdmin
      FROM person
      LEFT JOIN permission perm ON perm.person = person.id AND perm.tourn = ? AND perm.tag IN ('owner', 'admin')
      WHERE lower(person.email) = ?`,
      [tournId, email.trim().toLowerCase()],
    );
    return result.some(
      (row) => row.tag === "owner" || row.tag === "admin" || Number(row.siteAdmin) === 1,
    );
  } catch {
    return false;
  }
}

type ListingRow = {
  active: boolean;
  weekends: string;
  states: string;
  canTravel: boolean;
  formats: string;
  philosophy: string;
  updatedAt: Date;
  id: string;
  name: string;
  image: string | null;
};

function toListing(row: ListingRow, today: string): JudgeListingInput {
  const stateOrder = new Map<string, number>(US_STATES.map((state, index) => [state.id, index]));
  return {
    active: Boolean(row.active),
    weekends: readStoredList(row.weekends, isSeasonWeekend)
      .filter((key) => isUpcomingWeekend(key, today))
      .sort(),
    states: readStoredList<UsState>(row.states, isUsState).sort((a, b) => stateOrder.get(a)! - stateOrder.get(b)!),
    canTravel: Boolean(row.canTravel),
    formats: readStoredList(row.formats, isPracticeFormatId),
    philosophy: row.philosophy ?? "",
  };
}

/** Every active listing with a weekend still ahead, for pairing. */
export async function listPairableJudges(db: Db, blocked: Set<string>, today: string): Promise<JudgePoolEntry[]> {
  const rows: ListingRow[] = await db
    .select({
      active: judgePoolListings.active,
      weekends: judgePoolListings.weekends,
      states: judgePoolListings.states,
      canTravel: judgePoolListings.canTravel,
      formats: judgePoolListings.formats,
      philosophy: judgePoolListings.philosophy,
      updatedAt: judgePoolListings.updatedAt,
      id: user.id,
      name: user.name,
      image: user.image,
    })
    .from(judgePoolListings)
    .innerJoin(user, eq(judgePoolListings.userId, user.id))
    .where(and(eq(judgePoolListings.active, true), eq(user.isAnonymous, false)))
    .orderBy(desc(judgePoolListings.updatedAt))
    .limit(POOL_LIMIT);

  return rows
    .filter((row) => !blocked.has(row.id))
    .map((row) => ({
      ...toListing(row, today),
      judge: { id: row.id, name: row.name, imageUrl: row.image ?? null } satisfies PracticePerson,
      updatedAt: toWireTime(row.updatedAt),
    }))
    .filter((entry) => entry.weekends.length > 0);
}

export async function pairHostedOpenings(db: Db, today: string, tournId?: number): Promise<PairedOpening[]> {
  const [openings, judges] = await Promise.all([
    listJudgeOpenings(db, today, tournId),
    // Pairing is the same list for the host and for every listed judge, so it
    // does not drop people the current viewer has blocked.
    listPairableJudges(db, new Set(), today),
  ]);
  return pairOpenings(openings, judges);
}

export async function openingsMatchingJudge(
  db: Db,
  judgeId: string,
  listing: JudgeListingInput | null,
  today: string,
): Promise<JudgeTournamentOpening[]> {
  if (!listing?.active) return [];
  const paired = await pairHostedOpenings(db, today);
  return openingsForJudge(paired, judgeId, listing);
}
