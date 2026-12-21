/**
 * @fileoverview `/api/video-playlists/[id]` against a real SQLite database:
 * private-by-default access, owner upsert, LLM name gate on publish, and
 * demotion when a public rename fails moderation.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredVideoPlaylistTables } from "@/lib/video-playlists/ensure-tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
let userId: string | null = "alice";
let moderationReply: string | null = "PASS";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => userId, getUserIdOrUnavailable: async () => userId }));
vi.mock("@/lib/video-playlists/moderate-name", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/video-playlists/moderate-name")>();
  return {
    ...real,
    playlistNameModerator: () => async () => moderationReply,
  };
});

const route = await import("@/app/api/video-playlists/[id]/route");

const BASE = "https://debate-ai.com/api/video-playlists";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, url: string, body?: unknown) =>
  new NextRequest(url, {
    method,
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

const get = (id: string) => route.GET(req("GET", `${BASE}/${id}`), ctx(id));
const put = (id: string, body: unknown) => route.PUT(req("PUT", `${BASE}/${id}`, body), ctx(id));
const del = (id: string) => route.DELETE(req("DELETE", `${BASE}/${id}`), ctx(id));

beforeEach(async () => {
  resetEnsuredVideoPlaylistTables();
  moderationReply = "PASS";
  userId = "alice";
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values([
    { id: "alice", name: "Alice", email: "alice@example.com", createdAt: now, updatedAt: now },
    { id: "bob", name: "Bob", email: "bob@example.com", createdAt: now, updatedAt: now },
  ]);
});

describe("GET /api/video-playlists/[id]", () => {
  it("answers 404 for a missing or private playlist to strangers", async () => {
    userId = null;
    expect((await get("pl_missing")).status).toBe(404);

    userId = "alice";
    await put("pl_secret", { name: "Secret", videoIds: ["v1"], isPublic: false });
    userId = "bob";
    expect((await get("pl_secret")).status).toBe(404);
    userId = null;
    expect((await get("pl_secret")).status).toBe(404);
  });

  it("shows a private playlist to its owner and a public one to anyone", async () => {
    userId = "alice";
    await put("pl_mine", { name: "Mine", videoIds: ["a"], isPublic: false });
    expect((await get("pl_mine")).status).toBe(200);

    moderationReply = "PASS";
    const published = await put("pl_mine", { name: "Mine", videoIds: ["a"], isPublic: true });
    expect(published.status).toBe(200);
    expect((await published.json()).playlist.isPublic).toBe(true);

    userId = null;
    const guest = await get("pl_mine");
    expect(guest.status).toBe(200);
    const body = await guest.json();
    expect(body.playlist).toMatchObject({ name: "Mine", videoIds: ["a"], isPublic: true, ownerName: "Alice" });
    expect(body.viewer).toEqual({ signedIn: false, isOwner: false, canEdit: false });
  });
});

describe("PUT /api/video-playlists/[id]", () => {
  it("needs a session", async () => {
    userId = null;
    expect((await put("pl_x", { name: "X", videoIds: [], isPublic: true })).status).toBe(401);
  });

  it("rejects an inappropriate name and keeps the playlist private", async () => {
    moderationReply = "FAIL: Not appropriate for a school site.";
    const res = await put("pl_bad", { name: "Bad Name", videoIds: [], isPublic: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("name_rejected");
    expect(body.error).toMatch(/Not appropriate/);

    userId = null;
    expect((await get("pl_bad")).status).toBe(404);
  });

  it("fails closed when the moderator is unavailable", async () => {
    moderationReply = null;
    const res = await put("pl_wait", { name: "Finals", videoIds: [], isPublic: true });
    expect(res.status).toBe(503);
    userId = null;
    expect((await get("pl_wait")).status).toBe(404);
  });

  it("auto-publishes when the name passes", async () => {
    moderationReply = "PASS";
    const res = await put("pl_ok", { name: "Finals PF", videoIds: ["v1", "v2"], isPublic: true });
    expect(res.status).toBe(200);
    expect((await res.json()).playlist).toMatchObject({
      id: "pl_ok",
      name: "Finals PF",
      videoIds: ["v1", "v2"],
      isPublic: true,
    });
  });

  it("unpublishes when a public playlist is renamed to a rejected name", async () => {
    moderationReply = "PASS";
    await put("pl_rename", { name: "Clean", videoIds: ["v1"], isPublic: true });
    moderationReply = "FAIL: Too crude.";
    const res = await put("pl_rename", { name: "Crude", videoIds: ["v1"], isPublic: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.playlist.isPublic).toBe(false);

    userId = null;
    expect((await get("pl_rename")).status).toBe(404);
  });

  it("lets the owner go private without moderation", async () => {
    moderationReply = "PASS";
    await put("pl_off", { name: "Public", videoIds: [], isPublic: true });
    moderationReply = null;
    const res = await put("pl_off", { name: "Public", videoIds: [], isPublic: false });
    expect(res.status).toBe(200);
    expect((await res.json()).playlist.isPublic).toBe(false);
  });
});

describe("DELETE /api/video-playlists/[id]", () => {
  it("removes the share snapshot for the owner", async () => {
    moderationReply = "PASS";
    await put("pl_del", { name: "Gone", videoIds: [], isPublic: true });
    expect((await del("pl_del")).status).toBe(200);
    userId = null;
    expect((await get("pl_del")).status).toBe(404);
  });
});
