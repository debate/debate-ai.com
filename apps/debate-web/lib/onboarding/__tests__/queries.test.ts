/**
 * @fileoverview Onboarding school/team save, teammate invites, and XP grants.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredTeammateInviteTables } from "../ensure-tables";
import { resetEnsuredDebaterXpGrantTables } from "@/lib/debater-level/ensure-tables";
import {
  acceptTeammateInvitesForEmail,
  createTeammateInvites,
  saveOnboardingSchoolOrTeam,
} from "../queries";
import { TEAMMATE_INVITE_SOURCE, TEAMMATE_SIGNUP_ACTIVITY_KIND, TEAMMATE_SIGNUP_XP } from "../constants";

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  resetEnsuredTeammateInviteTables();
  resetEnsuredDebaterXpGrantTables();
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values([
    { id: "alex", name: "Alex Chen", email: "alex@example.com", createdAt: now, updatedAt: now },
    { id: "sam", name: "Sam Rivera", email: "sam@example.com", createdAt: now, updatedAt: now },
  ]);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("saveOnboardingSchoolOrTeam", () => {
  it("writes the school onto my_team_profile", async () => {
    const result = await saveOnboardingSchoolOrTeam(db, "alex", "Lincoln High Debate");
    expect(result.schoolOrTeamName).toBe("Lincoln High Debate");
    const [row] = await db.select().from(schema.userSettings).where(eq(schema.userSettings.userId, "alex"));
    expect(JSON.parse(row.myTeamProfile!)).toEqual({
      school: "Lincoln High Debate",
      email1: "",
      email2: "",
    });
  });

  it("rejects a blank name", async () => {
    await expect(saveOnboardingSchoolOrTeam(db, "alex", "  ")).rejects.toThrow(/school or team/i);
  });
});

describe("createTeammateInvites", () => {
  it("creates distinct pending invites and skips the inviter", async () => {
    const result = await createTeammateInvites(db, {
      inviterUserId: "alex",
      inviterEmail: "alex@example.com",
      schoolOrTeamName: "Lincoln HS",
      emails: ["Sam@example.com", "sam@example.com", "alex@example.com", "new@school.edu", "bad"],
    });
    expect(result.created.sort()).toEqual(["new@school.edu", "sam@example.com"]);
    expect(result.remainingSlots).toBe(8);
    const rows = await db.select().from(schema.teammateInvites);
    expect(rows).toHaveLength(2);
  });

  it("marks duplicates as already invited on a second call", async () => {
    await createTeammateInvites(db, {
      inviterUserId: "alex",
      inviterEmail: "alex@example.com",
      schoolOrTeamName: "Team",
      emails: ["sam@example.com"],
    });
    const again = await createTeammateInvites(db, {
      inviterUserId: "alex",
      inviterEmail: "alex@example.com",
      schoolOrTeamName: "Team",
      emails: ["sam@example.com", "other@school.edu"],
    });
    expect(again.alreadyInvited).toEqual(["sam@example.com"]);
    expect(again.created).toEqual(["other@school.edu"]);
  });
});

describe("acceptTeammateInvitesForEmail", () => {
  it("accepts pending invites and grants +100 XP to the inviter", async () => {
    await createTeammateInvites(db, {
      inviterUserId: "alex",
      inviterEmail: "alex@example.com",
      schoolOrTeamName: "Lincoln HS",
      emails: ["sam@example.com"],
    });

    const result = await acceptTeammateInvitesForEmail(db, {
      inviteeUserId: "sam",
      inviteeEmail: "sam@example.com",
      inviteeDisplayName: "Sam Rivera",
    });
    expect(result).toEqual({ accepted: 1, rewarded: 1 });

    const [invite] = await db.select().from(schema.teammateInvites);
    expect(invite.status).toBe("accepted");
    expect(invite.acceptedByUserId).toBe("sam");
    expect(invite.rewardedAt).toBeTruthy();

    const [grant] = await db.select().from(schema.debaterXpGrants);
    expect(grant).toMatchObject({
      source: TEAMMATE_INVITE_SOURCE,
      activityKind: TEAMMATE_SIGNUP_ACTIVITY_KIND,
      xp: TEAMMATE_SIGNUP_XP,
      recipientNameKey: "alexchen",
    });
  });

  it("is a no-op when there is no pending invite", async () => {
    expect(
      await acceptTeammateInvitesForEmail(db, {
        inviteeUserId: "sam",
        inviteeEmail: "sam@example.com",
        inviteeDisplayName: "Sam",
      }),
    ).toEqual({ accepted: 0, rewarded: 0 });
  });
});
