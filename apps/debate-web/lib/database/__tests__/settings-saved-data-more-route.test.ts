/**
 * @fileoverview `GET /api/settings/saved-data/more/[key]` (Settings → More
 * saved work → Manage) against a real SQLite database: unknown keys and
 * signed-out callers rejected, bad paging and search rejected, only the
 * caller's rows listed, and one row downloaded by id — including the
 * text-id tables, topic-board notes and rebuttal drills.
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

const { GET } = await import("@/app/api/settings/saved-data/more/[key]/route");

const get = (key: string, search = "") => GET(new NextRequest(`http://localhost/api/settings/saved-data/more/${key}${search}`), { params: Promise.resolve({ key }) });

describe("GET /api/settings/saved-data/more/[key]", () => {
  let mineId = 0;
  let theirsId = 0;

  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    const rows = await db
      .insert(schema.savedLearnDecks)
      .values([
        { userId: "user-1", clientId: "d1", data: JSON.stringify({ name: "Mine" }) },
        { userId: "user-2", clientId: "d9", data: JSON.stringify({ name: "Theirs" }) },
      ])
      .returning({ id: schema.savedLearnDecks.id });
    [mineId, theirsId] = rows.map((r) => r.id);
  });

  it("404s a key that isn't a More saved work table", async () => {
    for (const key of ["docs", "pinnedDebates", "nope"]) expect((await get(key)).status).toBe(404);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("learnDecks")).status).toBe(401);
  });

  it("rejects bad paging and over-long searches", async () => {
    for (const search of ["?offset=-1", "?limit=0", "?limit=101", "?offset=x", `?q=${"a".repeat(101)}`]) expect((await get("learnDecks", search)).status).toBe(400);
  });

  it("lists only the caller's rows, read-only", async () => {
    const res = await get("learnDecks");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ hasMore: false, deletable: false, items: [{ id: mineId, title: "Mine", href: "/reason-editor?flashcardDeck=d1" }] });
    expect(JSON.stringify(body)).not.toContain("Theirs");
  });

  it("downloads one of the caller's rows by id, and 404s anyone else's", async () => {
    const res = await get("learnDecks", `?id=${mineId}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="moreSavedWork-learndecks-${mineId}.json"`);
    expect((await res.json()).moreSavedWork.learnDecks).toMatchObject([{ clientId: "d1", data: { name: "Mine" } }]);
    expect((await get("learnDecks", `?id=${theirsId}`)).status).toBe(404);
    expect((await get("learnDecks", "?id=abc")).status).toBe(400);
  });

  describe("topicNotes (topic board notes)", () => {
    beforeEach(async () => {
      const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 12, minutes));
      const base = { topicKey: "tariffs", topicText: "Tariffs", kind: "evidence", body: "" };
      await db.insert(schema.topicNotes).values([
        { ...base, id: "note-old", userId: "user-1", title: "Rail costs", createdAt: at(1) },
        { ...base, id: "note-new", userId: "user-1", title: "Heg good", createdAt: at(2) },
        { ...base, id: "note-theirs", userId: "user-2", title: "Secret", createdAt: at(3) },
      ]);
    });

    it("lists only the caller's notes, newest first, read-only, each opening its board", async () => {
      const res = await get("topicNotes");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({
        hasMore: false,
        deletable: false,
        items: [
          { id: "note-new", title: "Evidence: Heg good · Tariffs", href: "/practice/debates?section=topics&topic=Tariffs" },
          { id: "note-old", title: "Evidence: Rail costs · Tariffs" },
        ],
      });
      expect(JSON.stringify(body)).not.toContain("Secret");
      expect((await (await get("topicNotes", "?q=rail")).json()).items.map((i: { id: string }) => i.id)).toEqual(["note-old"]);
    });

    it("downloads one of the caller's notes by its text id, and 404s anyone else's", async () => {
      const res = await get("topicNotes", "?id=note-old");
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="moreSavedWork-topicnotes-note-old.json"');
      expect((await res.json()).moreSavedWork.topicNotes).toMatchObject([{ id: "note-old", title: "Rail costs" }]);
      expect((await get("topicNotes", "?id=note-theirs")).status).toBe(404);
      expect((await get("topicNotes", "?id=")).status).toBe(400);
      expect((await get("topicNotes", `?id=${"x".repeat(65)}`)).status).toBe(400);
    });

    it("rejects a signed-out caller", async () => {
      signedInAs = null;
      expect((await get("topicNotes")).status).toBe(401);
    });
  });

  describe("rebuttalDrills (rebuttal drills)", () => {
    beforeEach(async () => {
      const at = (minutes: number) => new Date(Date.UTC(2026, 11, 1, 12, minutes));
      const base = { playlistId: "pl", videoId: "v1", format: "pf", creatorSide: "aff", partnerKind: "user" };
      await db.insert(schema.rebuttalDrills).values([
        { ...base, id: "drill-started", topic: "Harvard Finals", creatorId: "user-1", partnerId: "user-2", status: "writing", creatorText: "Mine", partnerText: "Partner secret", createdAt: at(1), updatedAt: at(1) },
        { ...base, id: "drill-joined", topic: "Glenbrooks Semis", creatorId: "user-2", partnerId: "user-1", status: "complete", winnerSide: "neg", createdAt: at(2), updatedAt: at(2) },
        { ...base, id: "drill-theirs", topic: "Secret Round", creatorId: "user-2", partnerKind: "none", status: "waiting", createdAt: at(3), updatedAt: at(3) },
      ]);
    });

    it("lists the drills the caller started or joined, newest first, read-only", async () => {
      const res = await get("rebuttalDrills");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({
        hasMore: false,
        deletable: false,
        items: [
          { id: "drill-joined", title: "Public Forum: Glenbrooks Semis · Neg · Won", href: "/practice/debates?section=drills&rebuttalDrill=drill-joined" },
          { id: "drill-started", title: "Public Forum: Harvard Finals · Aff · Writing" },
        ],
      });
      expect(JSON.stringify(body)).not.toContain("Secret Round");
      expect((await (await get("rebuttalDrills", "?q=harvard")).json()).items.map((i: { id: string }) => i.id)).toEqual(["drill-started"]);
    });

    it("downloads only the caller's seat of a drill, and 404s a drill they aren't on", async () => {
      const res = await get("rebuttalDrills", "?id=drill-started");
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="moreSavedWork-rebuttaldrills-drill-started.json"');
      const text = await res.text();
      expect(JSON.parse(text).moreSavedWork.rebuttalDrills).toMatchObject([{ id: "drill-started", yourText: "Mine", yourSide: "aff" }]);
      expect(text).not.toContain("Partner secret");
      expect(text).not.toContain("user-2");
      expect((await get("rebuttalDrills", "?id=drill-theirs")).status).toBe(404);
      expect((await get("rebuttalDrills", "?id=")).status).toBe(400);
    });
  });
  describe("groupLessons (Group Lessons sessions)", () => {
    const T0 = Date.UTC(2026, 11, 1, 12);
    const base = { organizationId: "org-1", videoId: "abcdefghijk", videoTitle: "TOC Finals", videoKind: "round", positionSeconds: 0 };
    beforeEach(async () => {
      await db.insert(schema.groupWatchSessions).values([
        { ...base, id: "lesson-hosted", hostUserId: "user-1", hostName: "Me", joinCode: "HOST01", title: "Film study", status: "scheduled", scheduledDate: "2026-12-21", scheduledTime: "18:30", createdAt: T0, updatedAt: T0 + 1 },
        { ...base, id: "lesson-joined", hostUserId: "user-2", hostName: "Coach", joinCode: "THEIR1", title: "Rebuttals", status: "ended", createdAt: T0, updatedAt: T0 + 2 },
        { ...base, id: "lesson-theirs", hostUserId: "user-2", hostName: "Coach", joinCode: "THEIR2", title: "Secret lesson", status: "live", createdAt: T0, updatedAt: T0 + 3 },
      ]);
      await db.insert(schema.groupWatchSessionMembers).values({ sessionId: "lesson-joined", userId: "user-1", displayName: "Me", joinedAt: T0 + 5 });
      await db.insert(schema.groupWatchMessages).values([
        { sessionId: "lesson-joined", userId: "user-1", displayName: "Me", body: "My note", createdAt: T0 + 6 },
        { sessionId: "lesson-joined", userId: "user-2", displayName: "Coach", body: "Coach secret", createdAt: T0 + 7 },
      ]);
    });

    it("lists sessions the caller hosts or joined, newest first, linking the join code only for the host", async () => {
      const res = await get("groupLessons");
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toMatchObject({
        hasMore: false,
        deletable: false,
        items: [
          { id: "lesson-joined", title: "Rebuttals · TOC Finals · Joined · Ended", href: "/practice/watch/lesson-joined" },
          { id: "lesson-hosted", title: "Film study · TOC Finals · Hosting · Planned 2026-12-21 18:30", href: "/practice/watch/lesson-hosted?code=HOST01" },
        ],
      });
      expect(JSON.stringify(body)).not.toContain("Secret lesson");
      expect(JSON.stringify(body)).not.toContain("THEIR1");
      expect((await (await get("groupLessons", "?q=film")).json()).items.map((i: { id: string }) => i.id)).toEqual(["lesson-hosted"]);
    });

    it("downloads only the caller's part of a session, and 404s one they have no seat in", async () => {
      const res = await get("groupLessons", "?id=lesson-joined");
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="moreSavedWork-grouplessons-lesson-joined.json"');
      const text = await res.text();
      expect(JSON.parse(text).moreSavedWork.groupLessons).toMatchObject([{ id: "lesson-joined", hostedByYou: false, memberCount: 1, yourMessages: [{ body: "My note" }] }]);
      expect(text).not.toContain("Coach secret");
      expect(text).not.toContain("THEIR1");
      expect(text).not.toContain("user-2");
      expect((await get("groupLessons", "?id=lesson-theirs")).status).toBe(404);
      expect((await get("groupLessons", "?id=")).status).toBe(400);
    });
  });
});
