/**
 * @fileoverview Signup onboarding: school/team profile save, teammate invites,
 * and +100 XP grants when invitees sign up (capped at 10).
 *
 * @module lib/onboarding/queries
 */
import { and, count, eq, sql } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { debaterXpGrants, teammateInvites, user, userSettings } from "@/lib/database/schema";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { ensureDebaterXpGrantTables } from "@/lib/debater-level/ensure-tables";
import { foldDebaterNameKey, foldSchoolKey } from "@/lib/debater-level/name-key";
import { ensureTeammateInviteTables } from "./ensure-tables";
import {
  TEAMMATE_INVITE_MAX,
  TEAMMATE_INVITE_SOURCE,
  TEAMMATE_SIGNUP_ACTIVITY_KIND,
  TEAMMATE_SIGNUP_XP,
  TEAMMATE_SIGNUP_XP_MAX,
} from "./constants";

type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidInviteEmail(email: unknown): email is string {
  return typeof email === "string" && EMAIL_PATTERN.test(email.trim());
}

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Saves the school or team name onto `user_settings.my_team_profile`
 * (school field), preserving existing emails when a profile already exists.
 */
export async function saveOnboardingSchoolOrTeam(
  db: Database,
  userId: string,
  schoolOrTeamName: string,
): Promise<{ schoolOrTeamName: string }> {
  const name = schoolOrTeamName.trim().slice(0, 200);
  if (!name) throw new Error("Provide a school or team name.");

  await ensureTableColumns(db, userSettings);
  const [row] = await db
    .select({ myTeamProfile: userSettings.myTeamProfile })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  let email1 = "";
  let email2 = "";
  if (row?.myTeamProfile) {
    try {
      const parsed = JSON.parse(row.myTeamProfile) as { email1?: unknown; email2?: unknown };
      if (typeof parsed.email1 === "string") email1 = parsed.email1.slice(0, 200);
      if (typeof parsed.email2 === "string") email2 = parsed.email2.slice(0, 200);
    } catch {
      // Replace a corrupt blob with a fresh school-only profile.
    }
  }

  // Same shape as `serializeMyTeamProfile` in `@debate-ai/round` — keep this
  // file free of that package so unit tests don't pull the rankings submodule.
  const serialized = JSON.stringify({ school: name, email1, email2 });
  const now = new Date();
  await db
    .insert(userSettings)
    .values({ userId, myTeamProfile: serialized })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { myTeamProfile: serialized, updatedAt: now },
    });

  return { schoolOrTeamName: name };
}

export interface CreateTeammateInvitesResult {
  created: string[];
  alreadyInvited: string[];
  skipped: string[];
  remainingSlots: number;
}

/**
 * Inserts pending teammate invites for distinct valid emails, capped so the
 * inviter never exceeds {@link TEAMMATE_INVITE_MAX} total rows.
 */
export async function createTeammateInvites(
  db: Database,
  input: {
    inviterUserId: string;
    inviterEmail: string;
    schoolOrTeamName: string;
    emails: readonly string[];
  },
): Promise<CreateTeammateInvitesResult> {
  await ensureTeammateInviteTables(db);

  const inviterEmail = input.inviterEmail.trim().toLowerCase();
  const schoolOrTeamName = input.schoolOrTeamName.trim().slice(0, 200);
  const wanted = [
    ...new Set(
      input.emails
        .filter(isValidInviteEmail)
        .map((email) => email.trim().toLowerCase())
        .filter((email) => email !== inviterEmail),
    ),
  ].slice(0, TEAMMATE_INVITE_MAX);

  const [totalRow] = await db
    .select({ n: count() })
    .from(teammateInvites)
    .where(eq(teammateInvites.inviterUserId, input.inviterUserId));
  const existingCount = Number(totalRow?.n ?? 0);
  let remainingSlots = Math.max(0, TEAMMATE_INVITE_MAX - existingCount);

  const created: string[] = [];
  const alreadyInvited: string[] = [];
  const skipped: string[] = [];

  for (const email of wanted) {
    if (remainingSlots <= 0) {
      skipped.push(email);
      continue;
    }
    try {
      await db.insert(teammateInvites).values({
        id: newId("ti"),
        inviterUserId: input.inviterUserId,
        inviteeEmail: email,
        schoolOrTeamName,
        status: "pending",
        createdAt: new Date(),
      });
      created.push(email);
      remainingSlots -= 1;
    } catch {
      alreadyInvited.push(email);
    }
  }

  // Emails that failed validation or were the inviter themselves are not listed.
  const accepted = new Set([...created, ...alreadyInvited, ...skipped, ...wanted]);
  for (const raw of input.emails) {
    if (typeof raw !== "string") continue;
    const email = raw.trim().toLowerCase();
    if (!email || accepted.has(email) || email === inviterEmail) continue;
    if (!isValidInviteEmail(email)) skipped.push(email);
  }

  return { created, alreadyInvited, skipped, remainingSlots };
}

export interface AcceptTeammateInvitesResult {
  accepted: number;
  rewarded: number;
}

/**
 * Marks pending invites for `inviteeEmail` as accepted and creates pending
 * Debater Level XP grants for each inviter (up to {@link TEAMMATE_SIGNUP_XP_MAX}
 * rewarded invites per inviter).
 */
export async function acceptTeammateInvitesForEmail(
  db: Database,
  input: { inviteeUserId: string; inviteeEmail: string; inviteeDisplayName: string },
): Promise<AcceptTeammateInvitesResult> {
  await ensureTeammateInviteTables(db);
  await ensureDebaterXpGrantTables(db);

  const email = input.inviteeEmail.trim().toLowerCase();
  if (!email || !isValidInviteEmail(email)) return { accepted: 0, rewarded: 0 };

  const pending = await db
    .select({
      id: teammateInvites.id,
      inviterUserId: teammateInvites.inviterUserId,
      schoolOrTeamName: teammateInvites.schoolOrTeamName,
    })
    .from(teammateInvites)
    .where(and(eq(teammateInvites.inviteeEmail, email), eq(teammateInvites.status, "pending")));

  if (pending.length === 0) return { accepted: 0, rewarded: 0 };

  const now = new Date();
  let accepted = 0;
  let rewarded = 0;

  for (const invite of pending) {
    if (invite.inviterUserId === input.inviteeUserId) {
      // Never reward self-invites; drop the row's pending state.
      await db
        .update(teammateInvites)
        .set({
          status: "accepted",
          acceptedByUserId: input.inviteeUserId,
        })
        .where(and(eq(teammateInvites.id, invite.id), eq(teammateInvites.status, "pending")));
      accepted += 1;
      continue;
    }

    await db
      .update(teammateInvites)
      .set({
        status: "accepted",
        acceptedByUserId: input.inviteeUserId,
      })
      .where(and(eq(teammateInvites.id, invite.id), eq(teammateInvites.status, "pending")));
    accepted += 1;

    const [rewardedCountRow] = await db
      .select({ n: count() })
      .from(teammateInvites)
      .where(
        and(
          eq(teammateInvites.inviterUserId, invite.inviterUserId),
          sql`${teammateInvites.rewardedAt} is not null`,
        ),
      );
    if (Number(rewardedCountRow?.n ?? 0) >= TEAMMATE_SIGNUP_XP_MAX) continue;

    const [inviter] = await db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, invite.inviterUserId))
      .limit(1);
    const recipientNameKey = foldDebaterNameKey(inviter?.name ?? "");
    if (!recipientNameKey) continue;

    try {
      await db.insert(debaterXpGrants).values({
        id: newId("g"),
        recipientNameKey,
        schoolKey: foldSchoolKey(invite.schoolOrTeamName),
        source: TEAMMATE_INVITE_SOURCE,
        sourceId: invite.id,
        activityKind: TEAMMATE_SIGNUP_ACTIVITY_KIND,
        xp: TEAMMATE_SIGNUP_XP,
        label: `Teammate signed up · ${input.inviteeDisplayName || email}`.slice(0, 200),
        createdAt: now,
      });
      await db
        .update(teammateInvites)
        .set({ rewardedAt: now })
        .where(eq(teammateInvites.id, invite.id));
      rewarded += 1;
    } catch {
      // Unique (source, source_id, recipient) — already granted for this invite.
    }
  }

  return { accepted, rewarded };
}
