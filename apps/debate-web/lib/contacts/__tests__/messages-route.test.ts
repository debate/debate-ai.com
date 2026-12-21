/**
 * @fileoverview `/api/contacts/messages` against a real SQLite database:
 * auth, contact gating, send/list/read, and notification on send.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredDirectMessageTables } from "@/lib/contacts/ensure-message-tables";
import { DIRECT_MESSAGE_PAGE_SIZE } from "@debate-ai/team-collaboration";

let db: ReturnType<typeof drizzle<typeof schema>>;
let me: string | null = "ana";
let activeOrganizationId: string | null = null;

const NAMES: Record<string, string> = { ana: "Ana", ben: "Ben", cy: "Cy" };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () =>
    me
      ? {
          user: { id: me, name: NAMES[me], email: `${me}@example.com` },
          session: { activeOrganizationId },
        }
      : null,
}));

const { GET, POST, PATCH } = await import("@/app/api/contacts/messages/route");

const base = "https://debate-ai.com/api/contacts/messages";
const list = (peerId: string, after?: number) =>
  GET(
    new NextRequest(
      `${base}?with=${encodeURIComponent(peerId)}${after != null ? `&after=${after}` : ""}`,
    ),
  );
const send = (body: unknown) =>
  POST(new NextRequest(base, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
const markRead = (body: unknown) =>
  PATCH(new NextRequest(base, { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body) }));
const as = (id: string | null) => {
  me = id;
};

beforeEach(async () => {
  me = "ana";
  activeOrganizationId = null;
  resetEnsuredDirectMessageTables();
  const client = await freshSchemaClient();
  await client.execute("PRAGMA foreign_keys = ON");
  db = drizzle(client, { schema });
  const now = new Date();
  await db.insert(schema.user).values(
    Object.entries(NAMES).map(([id, name]) => ({
      id,
      name,
      email: `${id}@example.com`,
      createdAt: now,
      updatedAt: now,
    })),
  );
  await db.insert(schema.contacts).values({
    requesterId: "ana",
    addresseeId: "ben",
    status: "accepted",
    createdAt: now,
    updatedAt: now,
  });
});

describe("signed out", () => {
  it("answers 401 on every method", async () => {
    as(null);
    expect((await list("ben")).status).toBe(401);
    expect((await send({ peerId: "ben", body: "hi" })).status).toBe(401);
    expect((await markRead({ peerId: "ben", action: "read" })).status).toBe(401);
  });
});

describe("gating", () => {
  it("refuses strangers and validates the body", async () => {
    expect((await send({ peerId: "cy", body: "hi" })).status).toBe(403);
    expect((await send({ peerId: "ben", body: "   " })).status).toBe(400);
    expect((await send({ peerId: "nobody", body: "hi" })).status).toBe(404);
    expect((await list("")).status).toBe(400);
  });
});

describe("send and list", () => {
  it("persists a thread both sides can read and notifies the peer", async () => {
    const sent = await send({ peerId: "ben", body: "  Aff plan?  " });
    expect(sent.status).toBe(200);
    const payload = await sent.json();
    expect(payload.message).toMatchObject({
      senderId: "ana",
      recipientId: "ben",
      body: "Aff plan?",
      readAt: null,
    });

    const anaView = await (await list("ben")).json();
    expect(anaView.messages).toHaveLength(1);
    expect(anaView.peer).toMatchObject({ id: "ben", name: "Ben" });

    as("ben");
    const benView = await (await list("ana")).json();
    expect(benView.messages[0].body).toBe("Aff plan?");

    const notes = await db.select().from(schema.notifications);
    expect(notes).toMatchObject([
      {
        userId: "ben",
        type: "direct_message",
        title: "Ana sent you a message",
        body: "Aff plan?",
        link: "/contacts?message=ana",
      },
    ]);
  });

  it("marks unread messages as read", async () => {
    await send({ peerId: "ben", body: "one" });
    as("ben");
    expect((await markRead({ peerId: "ana", action: "read" })).status).toBe(200);
    const rows = await db.select().from(schema.directMessages);
    expect(rows[0]?.readAt).toBeTruthy();
  });

  it("returns only messages after an id when asked", async () => {
    const first = await (await send({ peerId: "ben", body: "first" })).json();
    await send({ peerId: "ben", body: "second" });
    const page = await (await list("ben", first.message.id)).json();
    expect(page.messages.map((m: { body: string }) => m.body)).toEqual(["second"]);
  });

  it("opens a long thread on its newest page, oldest first", async () => {
    const total = DIRECT_MESSAGE_PAGE_SIZE + 5;
    const now = Date.now();
    await db.insert(schema.directMessages).values(
      Array.from({ length: total }, (_, i) => ({
        senderId: i % 2 ? "ben" : "ana",
        recipientId: i % 2 ? "ana" : "ben",
        body: `m${i + 1}`,
        createdAt: new Date(now + i),
      })),
    );

    const page = await (await list("ben")).json();
    const bodies = page.messages.map((m: { body: string }) => m.body);
    expect(bodies).toHaveLength(DIRECT_MESSAGE_PAGE_SIZE);
    expect(bodies[0]).toBe("m6");
    expect(bodies.at(-1)).toBe(`m${total}`);
    const ids = page.messages.map((m: { id: number }) => m.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it("catches up after an id oldest first, one page at a time", async () => {
    const total = DIRECT_MESSAGE_PAGE_SIZE + 5;
    const now = Date.now();
    await db.insert(schema.directMessages).values(
      Array.from({ length: total }, (_, i) => ({
        senderId: "ben",
        recipientId: "ana",
        body: `m${i + 1}`,
        createdAt: new Date(now + i),
      })),
    );
    const rows = await db.select({ id: schema.directMessages.id }).from(schema.directMessages);
    const firstId = Math.min(...rows.map((r) => r.id));

    const page = await (await list("ben", firstId)).json();
    const bodies = page.messages.map((m: { body: string }) => m.body);
    expect(bodies).toHaveLength(DIRECT_MESSAGE_PAGE_SIZE);
    expect(bodies[0]).toBe("m2");
    expect(bodies.at(-1)).toBe(`m${DIRECT_MESSAGE_PAGE_SIZE + 1}`);
  });

  it("rejects a malformed after id", async () => {
    expect((await list("ben", -1)).status).toBe(400);
    const res = await GET(new NextRequest(`${base}?with=ben&after=abc`));
    expect(res.status).toBe(400);
  });
});
