/**
 * @fileoverview Read/write for site-side tournament registrations over the
 * `tournament_registrations` table. Distinct from Tabroom entry registration:
 * this stores interest sign-ups on Debate AI for any listed tournament.
 *
 * @module lib/tournament-registrations/store
 */

import { and, desc, eq } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { tournamentRegistrations, user, type TournamentRegistrationRow } from "@/lib/database/schema";
import type { RegisterTournamentInput } from "./validation";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

/** Newest rows the admin list returns. */
export const MAX_ADMIN_REGISTRATION_ROWS = 500;

export class TournamentRegistrationError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface TournamentRegistrationView {
  id: string;
  tournId: number;
  tournName: string;
  tournSource: string;
  userId: string;
  email: string;
  name: string;
  school: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTournamentRegistration extends TournamentRegistrationView {
  userName: string | null;
}

const toIso = (value: Date | null | undefined): string =>
  value ? new Date(value.getTime()).toISOString() : new Date(0).toISOString();

function toView(row: TournamentRegistrationRow): TournamentRegistrationView {
  return {
    id: row.id,
    tournId: row.tournId,
    tournName: row.tournName,
    tournSource: row.tournSource,
    userId: row.userId,
    email: row.email,
    name: row.name,
    school: row.school,
    note: row.note,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

/** The viewer's registration for one tournament, if any. */
export async function getMyRegistration(
  db: Db,
  tournId: number,
  userId: string,
): Promise<TournamentRegistrationView | null> {
  const [row] = await db
    .select()
    .from(tournamentRegistrations)
    .where(and(eq(tournamentRegistrations.tournId, tournId), eq(tournamentRegistrations.userId, userId)))
    .limit(1);
  return row ? toView(row) : null;
}

export interface RegistrationActor {
  id: string;
  email: string;
  name: string;
}

/**
 * Creates or updates the viewer's registration for a tournament. Re-registering
 * updates contact fields rather than duplicating the row.
 */
export async function upsertRegistration(
  db: Db,
  input: RegisterTournamentInput,
  actor: RegistrationActor,
): Promise<TournamentRegistrationView> {
  const now = new Date();
  const existing = await getMyRegistration(db, input.tournId, actor.id);
  if (existing) {
    await db
      .update(tournamentRegistrations)
      .set({
        tournName: input.tournName,
        tournSource: input.tournSource,
        email: actor.email,
        name: actor.name,
        school: input.school,
        note: input.note,
        updatedAt: now,
      })
      .where(eq(tournamentRegistrations.id, existing.id));
    const updated = await getMyRegistration(db, input.tournId, actor.id);
    if (!updated) throw new TournamentRegistrationError("Could not update registration.", 500);
    return updated;
  }

  const id = crypto.randomUUID();
  await db.insert(tournamentRegistrations).values({
    id,
    tournId: input.tournId,
    tournName: input.tournName,
    tournSource: input.tournSource,
    userId: actor.id,
    email: actor.email,
    name: actor.name,
    school: input.school,
    note: input.note,
    createdAt: now,
    updatedAt: now,
  });
  const created = await getMyRegistration(db, input.tournId, actor.id);
  if (!created) throw new TournamentRegistrationError("Could not create registration.", 500);
  return created;
}

/** Removes the viewer's registration for a tournament. */
export async function withdrawRegistration(db: Db, tournId: number, userId: string): Promise<boolean> {
  const existing = await getMyRegistration(db, tournId, userId);
  if (!existing) return false;
  await db.delete(tournamentRegistrations).where(eq(tournamentRegistrations.id, existing.id));
  return true;
}

/** Newest registrations first, optionally filtered to one tournament. */
export async function listRegistrations(db: Db, tournId?: number): Promise<AdminTournamentRegistration[]> {
  const rows = tournId
    ? await db
        .select({
          registration: tournamentRegistrations,
          userName: user.name,
        })
        .from(tournamentRegistrations)
        .leftJoin(user, eq(user.id, tournamentRegistrations.userId))
        .where(eq(tournamentRegistrations.tournId, tournId))
        .orderBy(desc(tournamentRegistrations.createdAt))
        .limit(MAX_ADMIN_REGISTRATION_ROWS)
    : await db
        .select({
          registration: tournamentRegistrations,
          userName: user.name,
        })
        .from(tournamentRegistrations)
        .leftJoin(user, eq(user.id, tournamentRegistrations.userId))
        .orderBy(desc(tournamentRegistrations.createdAt))
        .limit(MAX_ADMIN_REGISTRATION_ROWS);

  return rows.map(({ registration, userName }) => ({
    ...toView(registration),
    userName: userName ?? null,
  }));
}

/** Deletes one registration by id (admin). */
export async function deleteRegistration(db: Db, id: string): Promise<boolean> {
  const [row] = await db.select({ id: tournamentRegistrations.id }).from(tournamentRegistrations).where(eq(tournamentRegistrations.id, id)).limit(1);
  if (!row) return false;
  await db.delete(tournamentRegistrations).where(eq(tournamentRegistrations.id, id));
  return true;
}
