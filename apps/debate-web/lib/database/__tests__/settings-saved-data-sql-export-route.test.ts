/**
 * @fileoverview `GET /api/settings/saved-data?export=sql&key=<key>` (export
 * one "More saved work" table) against a real SQLite database: sign-in
 * required, unknown keys rejected, and only the caller's rows of that one
 * table in the file.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/route");

const exportSql = (key: string | null) =>
  GET(new NextRequest(`http://localhost/api/settings/saved-data?export=sql${key === null ? "" : `&key=${encodeURIComponent(key)}`}`));

describe("GET /api/settings/saved-data?export=sql", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.savedLearnDecks).values([
      { userId: "user-1", clientId: "d1", data: JSON.stringify({ name: "Mine" }) },
      { userId: "user-2", clientId: "d9", data: JSON.stringify({ name: "Theirs" }) },
    ]);
    await db.insert(schema.savedQuickCards).values({ userId: "user-1", clientId: "q1", data: "{}" });
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await exportSql("learnDecks")).status).toBe(401);
  });

  it("rejects a missing or unknown key with a message", async () => {
    for (const key of [null, "", "docs", "pinnedDebates"]) {
      const res = await exportSql(key);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain("saved work");
    }
  });

  it("downloads only the caller's rows of that table, as an attachment", async () => {
    const res = await exportSql("learnDecks");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-learndecks-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(Object.keys(file.moreSavedWork)).toEqual(["learnDecks"]);
    expect(file.moreSavedWork.learnDecks).toMatchObject([{ clientId: "d1", data: { name: "Mine" } }]);
    expect(JSON.stringify(file)).not.toContain("Theirs");
    expect(file.moreSavedWorkTruncated).toEqual([]);
  });

  it("downloads the caller's practice-board listings by key", async () => {
    await db.insert(schema.practiceProfiles).values([
      { userId: "user-1", asCompetitor: true, asJudge: false, preferences: JSON.stringify({ note: "Mine" }) },
      { userId: "user-2", asCompetitor: true, asJudge: true, preferences: JSON.stringify({ note: "Theirs" }) },
    ]);
    const res = await exportSql("practiceProfile");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-practiceprofile-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork).toEqual({ practiceProfile: [expect.objectContaining({ asCompetitor: true, preferences: { note: "Mine" } })] });
    expect(JSON.stringify(file)).not.toContain("Theirs");

    const listing = await (await exportSql("judgePoolListing")).json();
    expect(listing.moreSavedWork).toEqual({ judgePoolListing: [] });
  });

  it("downloads the Practice Partners challenges the caller is in by key", async () => {
    await db.insert(schema.user).values({ id: "user-3", name: "user-3", email: "user-3@example.com", createdAt: new Date(), updatedAt: new Date() });
    await db.insert(schema.practiceChallenges).values([
      { id: "pc1", challengerId: "user-1", opponentId: "user-2", status: "accepted", format: "pf", topic: "Mine", roomId: "room-secret" },
      { id: "pc9", challengerId: "user-2", opponentId: "user-3", status: "accepted", format: "pf", topic: "Theirs", roomId: "room-other" },
    ]);
    const res = await exportSql("practiceChallenges");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-practicechallenges-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork.practiceChallenges).toEqual([expect.objectContaining({ id: "pc1", role: "challenger", opponent: "user-2", topic: "Mine" })]);
    expect(JSON.stringify(file)).not.toContain("Theirs");
    expect(JSON.stringify(file)).not.toContain("room-secret");
  });

  it("downloads the Judge Pool hire requests the caller sent or received by key", async () => {
    await db.insert(schema.user).values({ id: "user-3", name: "user-3", email: "user-3@example.com", createdAt: new Date(), updatedAt: new Date() });
    await db.insert(schema.judgeHireRequests).values([
      { id: "jh1", organizerId: "user-1", judgeId: "user-2", tournamentName: "Mine", weekend: "2027-01-09", offer: "$100" },
      { id: "jh9", organizerId: "user-2", judgeId: "user-3", tournamentName: "Theirs", weekend: "2027-01-09" },
    ]);
    const res = await exportSql("judgeHireRequests");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-judgehirerequests-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork.judgeHireRequests).toEqual([
      expect.objectContaining({ id: "jh1", role: "organizer", judge: "user-2", tournamentName: "Mine", offer: "$100", status: "pending" }),
    ]);
    expect(JSON.stringify(file)).not.toContain("Theirs");
    expect(JSON.stringify(file)).not.toContain("@example.com");
  });

  it("downloads the Rebuttal Redos the caller judges or was sent by key", async () => {
    await db.insert(schema.user).values({ id: "user-3", name: "user-3", email: "user-3@example.com", createdAt: new Date(), updatedAt: new Date() });
    const redo = (id: string, judgeId: string, studentId: string, roundTitle: string, status: string) => ({
      id, roundKey: `${judgeId}:r1`, roundTitle, format: "pf", judgeId, studentEmail: `${studentId}@example.com`, studentId, side: "aff", speech: "Final Focus", status,
    });
    await db.insert(schema.rebuttalRedos).values([
      redo("rr1", "user-2", "user-1", "Mine", "assigned"),
      redo("rr2", "user-2", "user-1", "Unsent draft", "draft"),
      redo("rr9", "user-2", "user-3", "Theirs", "assigned"),
    ]);
    const res = await exportSql("rebuttalRedos");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-rebuttalredos-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork.rebuttalRedos).toEqual([
      expect.objectContaining({ id: "rr1", role: "student", judge: "user-2", student: "user-1", roundTitle: "Mine", status: "assigned" }),
    ]);
    const body = JSON.stringify(file);
    expect(body).not.toContain("Theirs");
    expect(body).not.toContain("Unsent draft");
    expect(body).not.toContain("@example.com");
  });

  it("downloads the Group Lessons sessions the caller hosts or joined by key, with only their own messages", async () => {
    const session = (id: string, hostUserId: string, title: string) => ({
      id, hostUserId, hostName: hostUserId, joinCode: `CODE${id}`, title, videoId: "abcdefghijk", videoTitle: "Finals", videoKind: "round", createdAt: 1_000, updatedAt: 2_000,
    });
    await db.insert(schema.groupWatchSessions).values([session("g1", "user-2", "Joined"), session("g9", "user-2", "Theirs")]);
    await db.insert(schema.groupWatchSessionMembers).values({ sessionId: "g1", userId: "user-1", displayName: "One", joinedAt: 1_500 });
    await db.insert(schema.groupWatchMessages).values([
      { sessionId: "g1", userId: "user-1", displayName: "One", body: "My note", createdAt: 1_600 },
      { sessionId: "g1", userId: "user-2", displayName: "Two", body: "Host note", createdAt: 1_700 },
    ]);
    const res = await exportSql("groupLessons");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="moreSavedWork-grouplessons-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.moreSavedWork.groupLessons).toEqual([
      expect.objectContaining({ id: "g1", title: "Joined", hostedByYou: false, memberCount: 1, yourMessages: [{ body: "My note", createdAt: new Date(1_600).toISOString() }] }),
    ]);
    const body = JSON.stringify(file);
    expect(body).not.toContain("Theirs");
    expect(body).not.toContain("Host note");
    expect(body).not.toContain("CODEg1");
  });
});
