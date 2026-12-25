/**
 * @fileoverview Tournament-page judge signups and school need posts.
 * Volunteer signups reuse the Judge Pool listing when the tournament weekend
 * is on the circuit calendar.
 *
 * @module lib/tournament-judge-signups/store
 */

import { and, asc, eq } from "drizzle-orm";
import { isSeasonWeekend, isUpcomingWeekend } from "@debate-ai/practice-rounds/src/judge-pool/season-calendar";
import { isPracticeFormatId, isUsState } from "@debate-ai/practice-rounds/src/judge-pool/validation";
import { MAX_JUDGE_WEEKENDS, type JudgeListingInput } from "@debate-ai/practice-rounds/src/judge-pool/types";
import type { getDBFromContext } from "@/lib/database/context";
import {
  tournamentJudgeNeeds,
  tournamentJudgeSignups,
  type TournamentJudgeNeedRow,
  type TournamentJudgeSignupRow,
} from "@/lib/database/schema";
import { getListing, upsertListing } from "@/lib/judge-pool/queries";
import type { JudgeNeedInput, JudgeSignupInput } from "./validation";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

export interface PublicJudgeSignup {
  name: string;
  school: string;
  volunteer: boolean;
  paid: boolean;
  formats: string[];
  note: string;
}

export interface PublicJudgeNeed {
  school: string;
  event: string;
  judgesNeeded: number;
  kind: string;
  offer: string;
  note: string;
}

export interface OwnJudgeSignup extends PublicJudgeSignup {
  id: string;
}

export interface OwnJudgeNeed extends PublicJudgeNeed {
  id: string;
}

function parseFormats(json: string): string[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function publicSignup(row: TournamentJudgeSignupRow): PublicJudgeSignup {
  return {
    name: row.name,
    school: row.school,
    volunteer: Boolean(row.volunteer),
    paid: Boolean(row.paid),
    formats: parseFormats(row.formats),
    note: row.note,
  };
}

function publicNeed(row: TournamentJudgeNeedRow): PublicJudgeNeed {
  return {
    school: row.school,
    event: row.event,
    judgesNeeded: row.judgesNeeded,
    kind: row.kind,
    offer: row.offer,
    note: row.note,
  };
}

export async function listTournamentJudgeBoard(db: Db, tournId: number, viewerId: string | null) {
  const [signupRows, needRows] = await Promise.all([
    db.select().from(tournamentJudgeSignups).where(eq(tournamentJudgeSignups.tournId, tournId)).orderBy(asc(tournamentJudgeSignups.createdAt)),
    db.select().from(tournamentJudgeNeeds).where(eq(tournamentJudgeNeeds.tournId, tournId)).orderBy(asc(tournamentJudgeNeeds.createdAt)),
  ]);
  const mineSignup = viewerId ? signupRows.find((row: TournamentJudgeSignupRow) => row.userId === viewerId) : undefined;
  const mineNeed = viewerId ? needRows.find((row: TournamentJudgeNeedRow) => row.userId === viewerId) : undefined;
  return {
    signups: signupRows.map(publicSignup),
    needs: needRows.map(publicNeed),
    mine: mineSignup ? { id: mineSignup.id, ...publicSignup(mineSignup) } : null,
    myNeed: mineNeed ? { id: mineNeed.id, ...publicNeed(mineNeed) } : null,
  };
}

async function listInJudgePool(db: Db, userId: string, input: JudgeSignupInput, today: string): Promise<void> {
  if (!input.volunteer || !input.weekend || !isSeasonWeekend(input.weekend) || !isUpcomingWeekend(input.weekend, today)) return;
  const existing = await getListing(db, userId, today);
  const formats = (input.formats.filter(isPracticeFormatId).length > 0
    ? input.formats.filter(isPracticeFormatId)
    : existing?.formats) ?? [];
  const states = existing?.states?.length
    ? existing.states
    : input.state && isUsState(input.state)
      ? [input.state]
      : [];
  if (formats.length === 0 || states.length === 0) return;
  const weekends = [...new Set([...(existing?.weekends ?? []), input.weekend])].sort();
  if (weekends.length > MAX_JUDGE_WEEKENDS && !existing?.weekends.includes(input.weekend)) return;
  const listing: JudgeListingInput = {
    active: true,
    weekends: weekends.slice(0, MAX_JUDGE_WEEKENDS),
    states,
    canTravel: existing?.canTravel ?? false,
    formats,
    philosophy: existing?.philosophy ?? "",
  };
  if (!listing.weekends.includes(input.weekend) && (existing?.weekends.length ?? 0) >= MAX_JUDGE_WEEKENDS) return;
  await upsertListing(db, userId, listing);
}

export async function upsertJudgeSignup(
  db: Db,
  input: JudgeSignupInput,
  account: { id: string; name: string },
  today: string,
): Promise<OwnJudgeSignup> {
  const now = new Date();
  const [existing] = await db
    .select()
    .from(tournamentJudgeSignups)
    .where(and(eq(tournamentJudgeSignups.tournId, input.tournId), eq(tournamentJudgeSignups.userId, account.id)))
    .limit(1);
  const values = {
    tournName: input.tournName,
    name: account.name,
    school: input.school,
    volunteer: input.volunteer,
    paid: input.paid,
    formats: JSON.stringify(input.formats),
    note: input.note,
    updatedAt: now,
  };
  if (existing) {
    await db.update(tournamentJudgeSignups).set(values).where(eq(tournamentJudgeSignups.id, existing.id));
  } else {
    await db.insert(tournamentJudgeSignups).values({
      id: crypto.randomUUID(),
      tournId: input.tournId,
      userId: account.id,
      createdAt: now,
      ...values,
    });
  }
  await listInJudgePool(db, account.id, input, today);
  const [row] = await db
    .select()
    .from(tournamentJudgeSignups)
    .where(and(eq(tournamentJudgeSignups.tournId, input.tournId), eq(tournamentJudgeSignups.userId, account.id)))
    .limit(1);
  return { id: row!.id, ...publicSignup(row!) };
}

export async function upsertJudgeNeed(db: Db, input: JudgeNeedInput, userId: string): Promise<OwnJudgeNeed> {
  const now = new Date();
  const [existing] = await db
    .select()
    .from(tournamentJudgeNeeds)
    .where(and(eq(tournamentJudgeNeeds.tournId, input.tournId), eq(tournamentJudgeNeeds.userId, userId)))
    .limit(1);
  const values = {
    tournName: input.tournName,
    school: input.school,
    event: input.event,
    judgesNeeded: input.judgesNeeded,
    kind: input.kind,
    offer: input.offer,
    note: input.note,
    updatedAt: now,
  };
  if (existing) {
    await db.update(tournamentJudgeNeeds).set(values).where(eq(tournamentJudgeNeeds.id, existing.id));
  } else {
    await db.insert(tournamentJudgeNeeds).values({
      id: crypto.randomUUID(),
      tournId: input.tournId,
      userId,
      createdAt: now,
      ...values,
    });
  }
  const [row] = await db
    .select()
    .from(tournamentJudgeNeeds)
    .where(and(eq(tournamentJudgeNeeds.tournId, input.tournId), eq(tournamentJudgeNeeds.userId, userId)))
    .limit(1);
  return { id: row!.id, ...publicNeed(row!) };
}

export async function withdrawJudgeSignup(db: Db, tournId: number, userId: string): Promise<void> {
  await db.delete(tournamentJudgeSignups).where(and(eq(tournamentJudgeSignups.tournId, tournId), eq(tournamentJudgeSignups.userId, userId)));
}

export async function withdrawJudgeNeed(db: Db, tournId: number, userId: string): Promise<void> {
  await db.delete(tournamentJudgeNeeds).where(and(eq(tournamentJudgeNeeds.tournId, tournId), eq(tournamentJudgeNeeds.userId, userId)));
}
