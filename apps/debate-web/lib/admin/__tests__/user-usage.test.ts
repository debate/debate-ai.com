/**
 * @fileoverview Exercises the admin user-usage directory's search filter
 * against a real in-memory SQLite database, the same approach
 * `lib/videos/__tests__/admin-library.test.ts` uses: the LIKE-escaping
 * behavior this pins can't be seen through a mocked drizzle handle.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import {
  debateChallenges,
  practiceChallenges,
  practiceVsAiDebates,
  rebuttalDrills,
  session,
  user,
  userSettings,
} from "../../database/schema";
import {
  loadSiteUsageTotals,
  loadUserUsage,
  loadUserUsagePage,
  resetAdminMetricsIndexesGuard,
} from "../user-usage";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return { client, db: drizzle(client, { schema }) };
}

beforeEach(() => {
  resetAdminMetricsIndexesGuard();
});

type UserInsert = typeof user.$inferInsert;

function userRow(id: string, extra: Partial<UserInsert> = {}): UserInsert {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    createdAt: new Date("2024-09-01"),
    updatedAt: new Date("2024-09-01"),
    ...extra,
  };
}

describe("loadUserUsagePage", () => {
  it("treats a literal % or _ in the search text as itself, not a SQL wildcard", async () => {
    const { db } = await freshDb();
    await db.insert(user).values([
      userRow("a", { name: "50% Debate Club" }),
      userRow("b", { name: "50 Debate Club" }),
      userRow("c", { name: "Case_Neg Coach" }),
      userRow("d", { name: "CaseXNeg Coach" }),
    ]);

    const byPercent = await loadUserUsagePage(db, { page: 1, limit: 10, search: "50%" });
    expect(byPercent.users.map((r: any) => r.id)).toEqual(["a"]);

    const byUnderscore = await loadUserUsagePage(db, { page: 1, limit: 10, search: "Case_Neg" });
    expect(byUnderscore.users.map((r: any) => r.id)).toEqual(["c"]);
  });

  it("searches by name or email", async () => {
    const { db } = await freshDb();
    await db.insert(user).values([
      userRow("a", { name: "Harvard Squad" }),
      userRow("b", { name: "Someone Else", email: "harvard-coach@example.com" }),
      userRow("c", { name: "Berkeley Squad" }),
    ]);

    const byName = await loadUserUsagePage(db, { page: 1, limit: 10, search: "harvard" });
    expect(byName.users.map((r: any) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("includes synced theme settings from user_settings when present", async () => {
    const { db } = await freshDb();
    const now = new Date("2024-09-01");
    await db.insert(user).values([userRow("a"), userRow("b")]);
    await db.insert(userSettings).values({
      userId: "a",
      colorTheme: "cyberpunk",
      themeMode: "dark",
      fontFamily: "inter",
      createdAt: now,
      updatedAt: now,
    });

    const { users } = await loadUserUsagePage(db, { page: 1, limit: 10, sort: "name", dir: "asc" });
    const byId = Object.fromEntries(users.map((row: { id: string }) => [row.id, row]));
    expect(byId.a).toMatchObject({ colorTheme: "cyberpunk", themeMode: "dark", fontFamily: "inter" });
    expect(byId.b).toMatchObject({ colorTheme: null, themeMode: null, fontFamily: null });

    const detail = await loadUserUsage(db, "a");
    expect(detail).toMatchObject({ colorTheme: "cyberpunk", themeMode: "dark", fontFamily: "inter" });
  });
});

describe("loadSiteUsageTotals", () => {
  it("omits sessions and computes MAU, practice vs AI, practice vs humans, and video rebuttal redos", async () => {
    const { db } = await freshDb();
    const now = new Date("2026-12-27T12:00:00.000Z");
    const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    await db.insert(user).values([userRow("a"), userRow("b"), userRow("c")]);
    await db.insert(session).values([
      // User "a" has two recent sessions — must count once for MAU.
      { id: "s1", token: "t1", userId: "a", expiresAt: now, createdAt: daysAgo(5), updatedAt: daysAgo(2) },
      { id: "s2", token: "t2", userId: "a", expiresAt: now, createdAt: daysAgo(1), updatedAt: daysAgo(1) },
      // User "b" signed in 29 days ago — inside the 30-day window.
      { id: "s3", token: "t3", userId: "b", expiresAt: now, createdAt: daysAgo(29), updatedAt: daysAgo(29) },
      // User "c" only signed in 45 days ago — outside the 30-day window.
      { id: "s4", token: "t4", userId: "c", expiresAt: now, createdAt: daysAgo(45), updatedAt: daysAgo(45) },
    ]);

    // 2 Practice vs AI debates + 1 active AI online challenge (1 expired AI challenge excluded) = 3.
    await db.insert(practiceVsAiDebates).values([
      { userId: "a", topic: "Topic 1", data: "{}" },
      { userId: "b", topic: "Topic 2", data: "{}" },
    ]);
    await db.insert(debateChallenges).values([
      { id: "dc-ai-1", challengerId: "a", opponentKind: "ai", format: "PF", topic: "T1", challengerSide: "aff", status: "complete" },
      { id: "dc-ai-2", challengerId: "a", opponentKind: "ai", format: "PF", topic: "T2", challengerSide: "aff", status: "expired" },
      // Human online challenges: active + complete count; pending + declined excluded.
      { id: "dc-hu-1", challengerId: "a", opponentId: "b", opponentKind: "user", format: "PF", topic: "T3", challengerSide: "aff", status: "active" },
      { id: "dc-hu-2", challengerId: "b", opponentId: "c", opponentKind: "user", format: "PF", topic: "T4", challengerSide: "neg", status: "judging" },
      { id: "dc-hu-3", challengerId: "a", opponentId: "c", opponentKind: "user", format: "PF", topic: "T5", challengerSide: "aff", status: "pending" },
      { id: "dc-hu-4", challengerId: "a", opponentId: "c", opponentKind: "user", format: "PF", topic: "T6", challengerSide: "aff", status: "declined" },
    ]);

    // Human Practice Partners challenges: accepted counts; pending/declined/cancelled excluded.
    await db.insert(practiceChallenges).values([
      { id: "pc-1", challengerId: "a", opponentId: "b", status: "accepted", format: "PF", topic: "T1", roomId: "r1" },
      { id: "pc-2", challengerId: "b", opponentId: "c", status: "pending", format: "PF", topic: "T2", roomId: "r2" },
      { id: "pc-3", challengerId: "a", opponentId: "c", status: "cancelled", format: "PF", topic: "T3", roomId: "r3" },
    ]);

    // Video rebuttal redos (`rebuttal_drills`): waiting/writing/judging/complete count; cancelled excluded.
    await db.insert(rebuttalDrills).values([
      { id: "rd-1", playlistId: "pl1", videoId: "vid1", format: "Policy", topic: "Finals", creatorId: "a", creatorSide: "aff", partnerKind: "ai", status: "complete" },
      { id: "rd-2", playlistId: "pl1", videoId: "vid2", format: "Policy", topic: "Semis", creatorId: "b", creatorSide: "neg", partnerKind: "none", status: "waiting" },
      { id: "rd-3", playlistId: "pl1", videoId: "vid3", format: "LD", topic: "Quarters", creatorId: "a", creatorSide: "aff", partnerId: "b", partnerKind: "user", status: "writing" },
      { id: "rd-4", playlistId: "pl1", videoId: "vid4", format: "PF", topic: "Octos", creatorId: "c", creatorSide: "neg", partnerKind: "none", status: "cancelled" },
    ]);

    const totals = await loadSiteUsageTotals(db, now);
    expect("sessions" in totals).toBe(false);
    expect(totals).toMatchObject({
      users: 3,
      monthlyActiveUsers: 2,
      practiceRounds: 2,
      practiceRoundsVsAi: 3,
      practiceRoundsVsHumans: 3,
      videoRebuttalRedos: 3,
    });
  });

  it("returns 0 gracefully when optional on-demand tables are absent", async () => {
    const { client, db } = await freshDb();
    await client.execute(`DROP TABLE IF EXISTS debate_challenges`);
    await client.execute(`DROP TABLE IF EXISTS practice_challenges`);
    await client.execute(`DROP TABLE IF EXISTS rebuttal_drills`);

    const totals = await loadSiteUsageTotals(db, new Date("2026-12-27T12:00:00.000Z"));
    expect(totals).toMatchObject({
      monthlyActiveUsers: 0,
      practiceRoundsVsAi: 0,
      practiceRoundsVsHumans: 0,
      videoRebuttalRedos: 0,
    });
  });

  it("executes all four new metric queries via covering indexes with no full-table scans", async () => {
    const { client, db } = await freshDb();
    await loadSiteUsageTotals(db, new Date("2026-12-27T12:00:00.000Z"));

    const explain = async (statement: string) => {
      const res = await client.execute(`EXPLAIN QUERY PLAN ${statement}`);
      return res.rows.map((row) => String(row.detail ?? "")).join(" | ");
    };

    const mauPlan = await explain(`SELECT count(distinct "user_id") FROM "session" WHERE "updated_at" >= 1700000000`);
    expect(mauPlan).toContain("COVERING INDEX idx_session_updated_at_user_id");

    const challengePlan = await explain(
      `SELECT count(*) FROM "debate_challenges" WHERE "opponent_kind" = 'user' AND "status" IN ('active', 'judging', 'complete')`,
    );
    expect(challengePlan).toContain("COVERING INDEX idx_debate_challenges_opponent_kind_status");

    const partnerPlan = await explain(`SELECT count(*) FROM "practice_challenges" WHERE "status" = 'accepted'`);
    expect(partnerPlan).toContain("COVERING INDEX idx_practice_challenges_open");

    const redoPlan = await explain(
      `SELECT count(*) FROM "rebuttal_drills" WHERE "status" IN ('waiting', 'writing', 'judging', 'complete')`,
    );
    expect(redoPlan).toContain("COVERING INDEX idx_rebuttal_drills_open");
  });
});
