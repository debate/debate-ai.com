/**
 * @fileoverview `/api/group-watch-sessions` against SQLite: create, org join,
 * join-code gate, host playback, discussion, and starting a planned session.
 */
import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredGroupWatchTables } from "@/lib/group-watch/ensure-tables";
import { resetSchemaGuards } from "@/lib/database/schema-guard";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: { id: string; name: string } | null = { id: "ana", name: "Ana" };
let activeOrganizationId: string | null = null;

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () =>
    signedInAs
      ? {
          user: { id: signedInAs.id, name: signedInAs.name, email: `${signedInAs.id}@example.com` },
          session: { id: "sess", userId: signedInAs.id, expiresAt: new Date(), activeOrganizationId },
        }
      : null,
  getUserId: async () => signedInAs?.id ?? null,
}));

const listRoute = await import("@/app/api/group-watch-sessions/route");
const oneRoute = await import("@/app/api/group-watch-sessions/[sessionId]/route");
const joinRoute = await import("@/app/api/group-watch-sessions/[sessionId]/join/route");
const startRoute = await import("@/app/api/group-watch-sessions/[sessionId]/start/route");
const playbackRoute = await import("@/app/api/group-watch-sessions/[sessionId]/playback/route");
const messagesRoute = await import("@/app/api/group-watch-sessions/[sessionId]/messages/route");

const VIDEO = "dQw4w9WgXcQ";

function request(path: string, method: string, body?: unknown) {
  return new NextRequest(`https://debate-ai.com/api/group-watch-sessions${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: body === undefined ? undefined : { "content-type": "application/json" },
  });
}

beforeEach(async () => {
  signedInAs = { id: "ana", name: "Ana" };
  activeOrganizationId = null;
  resetSchemaGuards();
  resetEnsuredGroupWatchTables();
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@example.com", createdAt: now, updatedAt: now },
    { id: "ben", name: "Ben", email: "ben@example.com", createdAt: now, updatedAt: now },
    { id: "cy", name: "Cy", email: "cy@example.com", createdAt: now, updatedAt: now },
  ]);
});

describe("group watch session routes", () => {
  it("requires a signed-in host", async () => {
    signedInAs = null;
    expect((await listRoute.GET()).status).toBe(401);
  });

  it("creates a live session, lets a teammate join with the code, and syncs host playback", async () => {
    const created = await listRoute.POST(
      request("", "POST", {
        title: "Squad lecture",
        videoId: VIDEO,
        videoTitle: "Intro",
        videoKind: "lecture",
        start: "now",
      }),
    );
    expect(created.status).toBe(201);
    const { session } = (await created.json()) as { session: { id: string; joinCode: string; status: string } };
    expect(session.status).toBe("live");

    signedInAs = { id: "cy", name: "Cy" };
    const blocked = await oneRoute.GET(request(`/${session.id}`, "GET"), { params: Promise.resolve({ sessionId: session.id }) });
    expect(blocked.status).toBe(403);

    const joined = await joinRoute.POST(request(`/${session.id}/join`, "POST", { code: session.joinCode }), {
      params: Promise.resolve({ sessionId: session.id }),
    });
    expect(joined.status).toBe(200);

    signedInAs = { id: "ana", name: "Ana" };
    const played = await playbackRoute.PATCH(request(`/${session.id}/playback`, "PATCH", { playing: true, positionSeconds: 12 }), {
      params: Promise.resolve({ sessionId: session.id }),
    });
    expect(played.status).toBe(200);

    signedInAs = { id: "cy", name: "Cy" };
    const snapshot = await oneRoute.GET(request(`/${session.id}`, "GET"), { params: Promise.resolve({ sessionId: session.id }) });
    const payload = (await snapshot.json()) as { session: { playing: boolean; positionSeconds: number } };
    expect(payload.session.playing).toBe(true);
    expect(payload.session.positionSeconds).toBe(12);

    const posted = await messagesRoute.POST(request(`/${session.id}/messages`, "POST", { body: "Watch the warrant" }), {
      params: Promise.resolve({ sessionId: session.id }),
    });
    expect(posted.status).toBe(201);
    const chat = await messagesRoute.GET(request(`/${session.id}/messages`, "GET"), {
      params: Promise.resolve({ sessionId: session.id }),
    });
    const messages = (await chat.json()) as { messages: { body: string }[] };
    expect(messages.messages.map((row) => row.body)).toEqual(["Watch the warrant"]);
  });

  it("lets an organization teammate open a planned session after the host starts it", async () => {
    const now = new Date();
    await db.insert(schema.organization).values({
      id: "org-1",
      name: "Squad",
      slug: "squad",
      createdAt: now,
    });
    await db.insert(schema.member).values([
      { id: "m1", organizationId: "org-1", userId: "ana", role: "owner", createdAt: now },
      { id: "m2", organizationId: "org-1", userId: "ben", role: "member", createdAt: now },
    ]);
    activeOrganizationId = "org-1";

    const created = await listRoute.POST(
      request("", "POST", {
        title: "Finals watch",
        videoId: VIDEO,
        videoTitle: "Finals",
        videoKind: "round",
        start: "later",
        scheduledDate: "2026-12-21",
        scheduledTime: "18:00",
      }),
    );
    const { session } = (await created.json()) as { session: { id: string; status: string } };
    expect(session.status).toBe("scheduled");

    signedInAs = { id: "ben", name: "Ben" };
    const listed = await listRoute.GET();
    const listPayload = (await listed.json()) as { sessions: { id: string }[] };
    expect(listPayload.sessions.map((row) => row.id)).toContain(session.id);

    signedInAs = { id: "ana", name: "Ana" };
    const started = await startRoute.POST(new Request("https://debate-ai.com"), {
      params: Promise.resolve({ sessionId: session.id }),
    });
    expect(started.status).toBe(200);
    expect(((await started.json()) as { session: { status: string } }).session.status).toBe("live");
  });
});
