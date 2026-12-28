/**
 * @fileoverview The account-only verbs of `/api/round-recordings` (+ `/file`),
 * `/api/video-playlists/[id]` (PUT / DELETE) and `/api/judge-paradigms/me`
 * (+ `/verify`) answer `503 busy` (with `Retry-After`), not 401, when the
 * session lookup itself fails — and upload, share, delete, save or verify
 * nothing. A real sign-out still answers 401, and the public playlist GET
 * still treats a failed lookup as a guest.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredVideoPlaylistTables } from "@/lib/video-playlists/ensure-tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "alex", lookupFails: false };

const bucket = {
  put: vi.fn(async () => undefined),
  get: vi.fn(async () => ({ body: new Blob(["mp3"]).stream(), size: 3, httpMetadata: { contentType: "audio/mpeg" } })),
  list: vi.fn(async () => ({ objects: [], truncated: false })),
  delete: vi.fn(async () => undefined),
};

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }));
vi.mock("@/lib/round-recordings/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/round-recordings/storage")>()),
  getRoundRecordingsBucket: () => bucket,
}));
vi.mock("@/lib/video-playlists/moderate-name", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/video-playlists/moderate-name")>()),
  playlistNameModerator: () => async () => "PASS",
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  const lookup = () => {
    if (session.lookupFails) throw new SessionUnavailableError();
    return session.userId;
  };
  return {
    getUserIdOrUnavailable: async () => lookup(),
    // The public playlist GET keeps the tolerant reader: a failed lookup is a guest.
    getUserId: async () => (session.lookupFails ? null : session.userId),
  };
});

const recordings = await import("@/app/api/round-recordings/route");
const recordingFile = await import("@/app/api/round-recordings/file/route");
const playlist = await import("@/app/api/video-playlists/[id]/route");
const paradigm = await import("@/app/api/judge-paradigms/me/route");
const verify = await import("@/app/api/judge-paradigms/me/verify/route");

const PLAYLIST = "pl_abc123";
const ctx = { params: Promise.resolve({ id: PLAYLIST }) };
const playlistReq = (method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/video-playlists/${PLAYLIST}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const upload = () =>
  new Request("https://debate-ai.com/api/round-recordings?roundId=r1&name=round.mp3", {
    method: "PUT",
    headers: { "content-type": "audio/mpeg" },
    body: "mp3",
  });

const calls: Array<[string, () => Promise<Response>]> = [
  ["PUT round-recordings", () => recordings.PUT(upload())],
  ["GET round-recordings", () => recordings.GET(new Request("https://debate-ai.com/api/round-recordings?roundId=r1"))],
  ["GET round-recordings (all)", () => recordings.GET(new Request("https://debate-ai.com/api/round-recordings"))],
  [
    "DELETE round-recordings",
    () => recordings.DELETE(new Request("https://debate-ai.com/api/round-recordings?roundId=r1", { method: "DELETE" })),
  ],
  [
    "GET round-recordings/file",
    () =>
      recordingFile.GET(
        new Request("https://debate-ai.com/api/round-recordings/file?key=round-recordings/alex/r1/round.mp3"),
      ),
  ],
  ["PUT video-playlists/[id]", () => playlist.PUT(playlistReq("PUT", { name: "Finals", videoIds: [], isPublic: false }), ctx)],
  ["DELETE video-playlists/[id]", () => playlist.DELETE(playlistReq("DELETE"), ctx)],
  ["GET judge-paradigms/me", () => paradigm.GET()],
  [
    "PUT judge-paradigms/me",
    () =>
      paradigm.PUT(
        new NextRequest("https://debate-ai.com/api/judge-paradigms/me", {
          method: "PUT",
          body: JSON.stringify({ tabroomPersonId: 777, markdown: "Tech over truth." }),
        }),
      ),
  ],
  ["POST judge-paradigms/me/verify", () => verify.POST()],
];

const upstream = vi.fn(async () => new Response("{}", { status: 500 }));

describe("round recordings, shared playlists and own paradigm when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "alex";
    session.lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    resetEnsuredVideoPlaylistTables();
    bucket.put.mockClear();
    bucket.get.mockClear();
    bucket.list.mockClear();
    upstream.mockClear();
    vi.stubGlobal("fetch", upstream);
    const now = new Date();
    await db.insert(schema.user).values({ id: "alex", name: "alex", email: "alex@example.com", createdAt: now, updatedAt: now });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(calls)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await res.json()).busy).toBe(true);
  });

  it.each(calls)("%s still answers 401 when signed out", async (_name, call) => {
    session.userId = null;
    expect((await call()).status).toBe(401);
  });

  it("serves the signed-in reads", async () => {
    expect((await recordings.GET(new Request("https://debate-ai.com/api/round-recordings?roundId=r1"))).status).toBe(200);
    expect((await paradigm.GET()).status).toBe(200);
  });

  it("uploads, saves, verifies and touches nothing while the lookup fails", async () => {
    session.lookupFails = true;
    for (const [, call] of calls) expect((await call()).status).toBe(503);
    expect(bucket.put).not.toHaveBeenCalled();
    expect(bucket.get).not.toHaveBeenCalled();
    expect(bucket.list).not.toHaveBeenCalled();
    expect(bucket.delete).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
    expect(await db.select().from(schema.judgeOwnParadigms)).toEqual([]);
  });

  it("keeps a shared playlist when DELETE hits a failed lookup", async () => {
    expect((await playlist.PUT(playlistReq("PUT", { name: "Finals", videoIds: [], isPublic: false }), ctx)).status).toBe(200);

    session.lookupFails = true;
    expect((await playlist.DELETE(playlistReq("DELETE"), ctx)).status).toBe(503);
    expect(await db.select().from(schema.videoPlaylists)).toHaveLength(1);

    session.lookupFails = false;
    const res = await playlist.GET(playlistReq("GET"), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).viewer.isOwner).toBe(true);
  });

  it("serves the public playlist GET to a failed lookup as a guest", async () => {
    expect((await playlist.PUT(playlistReq("PUT", { name: "Finals", videoIds: [], isPublic: true }), ctx)).status).toBe(200);
    session.lookupFails = true;
    const res = await playlist.GET(playlistReq("GET"), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).viewer).toMatchObject({ signedIn: false, isOwner: false });
  });
});
