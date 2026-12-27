/**
 * @fileoverview Every verb of `/api/contacts`, `/api/contacts/groups`,
 * `/api/contacts/block`, `/api/contacts/messages` and `/api/card-shares`
 * answers `503 busy` (with `Retry-After`), not 401, when the session lookup
 * itself fails — and changes, sends and notifies nothing. An overloaded
 * database answers the same instead of a 500. A real sign-out is still a 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let dbOverloaded = false;
const session: { userId: string | null; lookupFails: boolean } = { userId: "ana", lookupFails: false };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => {
    if (dbOverloaded) throw new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long.");
    return db;
  },
}));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  getEnv: () => undefined,
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  const lookup = () =>
    session.userId
      ? {
          user: { id: session.userId, name: session.userId, email: `${session.userId}@example.com` },
          session: { activeOrganizationId: null },
        }
      : null;
  return {
    // What the routes used before: a failed lookup looks like a sign-out.
    getSession: async () => (session.lookupFails ? null : lookup()),
    getSessionOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return lookup();
    },
  };
});

const contacts = await import("@/app/api/contacts/route");
const groups = await import("@/app/api/contacts/groups/route");
const block = await import("@/app/api/contacts/block/route");
const messages = await import("@/app/api/contacts/messages/route");
const shares = await import("@/app/api/card-shares/route");

const SHARE_CODE = `cmshare1.${"0123456789abcdef".repeat(2)}.${"A".repeat(43)}`;
const request = (path: string, method = "GET", body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** Each call is valid for the seeded rows, so only the lookup or the database can stop it. */
const calls: Array<[string, () => Promise<Response>]> = [
  ["GET contacts", () => contacts.GET()],
  ["POST contacts", () => contacts.POST(request("contacts", "POST", { userId: "cy" }))],
  ["PATCH contacts", () => contacts.PATCH(request("contacts", "PATCH", { id: 2, action: "accept" }))],
  ["DELETE contacts", () => contacts.DELETE(request("contacts?id=1", "DELETE"))],
  ["GET contacts/groups", () => groups.GET()],
  ["POST contacts/groups", () => groups.POST(request("contacts/groups", "POST", { name: "Novice" }))],
  ["PATCH contacts/groups", () => groups.PATCH(request("contacts/groups", "PATCH", { id: 1, memberIds: [] }))],
  ["DELETE contacts/groups", () => groups.DELETE(request("contacts/groups?id=1", "DELETE"))],
  ["POST contacts/block", () => block.POST(request("contacts/block", "POST", { userId: "ben" }))],
  ["DELETE contacts/block", () => block.DELETE(request("contacts/block", "DELETE", { userId: "eve" }))],
  ["GET contacts/messages", () => messages.GET(request("contacts/messages?with=ben"))],
  ["POST contacts/messages", () => messages.POST(request("contacts/messages", "POST", { peerId: "ben", body: "hi" }))],
  [
    "PATCH contacts/messages",
    () => messages.PATCH(request("contacts/messages", "PATCH", { peerId: "ben", action: "read" })),
  ],
  ["GET card-shares", () => shares.GET()],
  [
    "POST card-shares",
    () => shares.POST(request("card-shares", "POST", { shareCode: SHARE_CODE, recipientIds: ["ben"] })),
  ],
  ["PATCH card-shares", () => shares.PATCH(request("card-shares", "PATCH", { id: 1, action: "opened" }))],
  ["DELETE card-shares", () => shares.DELETE(request("card-shares?id=1", "DELETE"))],
];

const snapshot = async () => ({
  contacts: await db.select().from(schema.contacts),
  blocks: await db.select().from(schema.userBlocks),
  groups: await db.select().from(schema.contactGroups),
  members: await db.select().from(schema.contactGroupMembers),
  messages: await db.select().from(schema.directMessages),
  shares: await db.select().from(schema.cardShares),
  notifications: await db.select().from(schema.notifications),
});

async function expectBusy(res: Response) {
  expect(res.status).toBe(503);
  expect(res.headers.get("Retry-After")).toBeTruthy();
  expect((await res.json()).busy).toBe(true);
}

describe("contacts and card shares when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "ana";
    session.lookupFails = false;
    dbOverloaded = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    const stamps = { createdAt: now, updatedAt: now };
    await db
      .insert(schema.user)
      .values(["ana", "ben", "cy", "dee", "eve"].map((id) => ({ id, name: id, email: `${id}@example.com`, ...stamps })));
    await db.insert(schema.contacts).values([
      { id: 1, requesterId: "ana", addresseeId: "ben", status: "accepted", ...stamps },
      { id: 2, requesterId: "dee", addresseeId: "ana", status: "pending", ...stamps },
    ]);
    await db.insert(schema.userBlocks).values({ blockerId: "ana", blockedId: "eve", createdAt: now });
    await db.insert(schema.contactGroups).values({ id: 1, ownerId: "ana", name: "Varsity", ...stamps });
    await db.insert(schema.contactGroupMembers).values({ groupId: 1, userId: "ben", createdAt: now });
    await db
      .insert(schema.directMessages)
      .values({ senderId: "ben", recipientId: "ana", body: "hello", createdAt: now });
    await db.insert(schema.cardShares).values({
      id: 1,
      ownerId: "ben",
      recipientId: "ana",
      roomId: "f".repeat(32),
      shareCode: SHARE_CODE,
      title: "Card",
      ...stamps,
    });
  });

  it.each(calls)("%s works for a signed-in user", async (_name, call) => {
    expect((await call()).status).toBe(200);
  });

  it.each(calls)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    await expectBusy(await call());
  });

  it.each(calls)("%s answers 503 busy when the database is overloaded", async (_name, call) => {
    dbOverloaded = true;
    await expectBusy(await call());
  });

  it.each(calls)("%s still answers 401 when signed out", async (_name, call) => {
    session.userId = null;
    expect((await call()).status).toBe(401);
  });

  it("changes, sends and notifies nothing while the lookup fails", async () => {
    const before = await snapshot();
    session.lookupFails = true;
    for (const [, call] of calls) await call();
    expect(await snapshot()).toEqual(before);
  });
});
