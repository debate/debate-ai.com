/**
 * @fileoverview `/api/videos/votes`: public tally, sign-in to cast, one ballot
 * per user, reasons returned only to their author, lectures refused.
 */
import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { user, videos } from "@/lib/database/schema";
import { resetEnsuredRoundVideoVotesTable } from "@/lib/videos/ensure-round-video-votes";

let db: ReturnType<typeof drizzle<typeof schema>>;
let userId: string | null = null;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));

vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => userId,
  getUserIdOrUnavailable: async () => userId,
}));

const { GET, PUT } = await import("@/app/api/videos/votes/route");

const get = (id: string) => GET(new NextRequest(`https://debate-ai.com/api/videos/votes?id=${id}`));
const put = (body: unknown) =>
  PUT(
    new NextRequest("https://debate-ai.com/api/videos/votes", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  );

beforeEach(async () => {
  resetEnsuredRoundVideoVotesTable();
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(user).values([
    { id: "u1", name: "u1", email: "u1@example.com", createdAt: now, updatedAt: now },
    { id: "u2", name: "u2", email: "u2@example.com", createdAt: now, updatedAt: now },
  ]);
  await db.insert(videos).values([
    {
      videoId: "round1",
      source: "round",
      title: "NDT Finals",
      publishedAt: "2026-01-01",
      style: 4,
    },
    {
      videoId: "redo1",
      source: "lecture",
      title: "Practice Speech 2AR | 2016 Tournament of Champions LD Round 4",
      publishedAt: "2016-08-26",
      category: "Judge & Tournament Skills",
    },
    {
      videoId: "lecture1",
      source: "lecture",
      title: "Giving a Good 2AR",
      publishedAt: "2018-09-06",
      category: "Affirmative Strategy",
    },
  ]);
  userId = null;
});

describe("/api/videos/votes", () => {
  it("shows the tally signed out and does not include anyone's reason", async () => {
    userId = "u1";
    expect((await put({ id: "round1", side: "aff", reason: "The DA dropped." })).status).toBe(200);
    userId = null;
    const res = await get("round1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ aff: 1, neg: 0, signedIn: false, myVote: null });
  });

  it("lets a signed-in user vote on a round and a redo, and replaces a later ballot", async () => {
    userId = "u1";
    const first = await put({ id: "redo1", side: "neg", reason: "The 2AR did not cover the PIC." });
    expect(await first.json()).toMatchObject({
      aff: 0,
      neg: 1,
      signedIn: true,
      myVote: { side: "neg", reason: "The 2AR did not cover the PIC." },
    });
    const updated = await put({ id: "redo1", side: "aff", reason: "The redo answered it." });
    expect(await updated.json()).toMatchObject({
      aff: 1,
      neg: 0,
      myVote: { side: "aff", reason: "The redo answered it." },
    });
  });

  it("returns only the caller's own reason", async () => {
    userId = "u1";
    await put({ id: "round1", side: "aff", reason: "Mine." });
    userId = "u2";
    await put({ id: "round1", side: "neg", reason: "Theirs." });
    const mine = await (await get("round1")).json();
    expect(mine).toMatchObject({ aff: 1, neg: 1, myVote: { side: "neg", reason: "Theirs." } });
    expect(JSON.stringify(mine)).not.toContain("Mine.");
  });

  it("refuses signed-out writes and lecture videos", async () => {
    userId = null;
    expect((await put({ id: "round1", side: "aff", reason: "No." })).status).toBe(401);
    userId = "u1";
    expect((await put({ id: "lecture1", side: "aff", reason: "No." })).status).toBe(404);
    expect((await get("lecture1")).status).toBe(404);
  });
});
