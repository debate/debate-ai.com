/**
 * @fileoverview `/api/notifications` (feed `GET`, mark-read `PATCH`),
 * `/api/referrals` (`GET`) and `/api/referrals/claim` (`POST`) answer
 * `503 busy` (with `Retry-After`), not 401, when the session lookup itself
 * fails — and mark nothing read, mint no referral code and claim no referral.
 * A real sign-out still answers 401.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { resetEnsuredReferralTables } from "@/lib/referrals/ensure-tables";
import { getOrCreateReferralCode } from "@/lib/referrals/queries";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "alice", lookupFails: false };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  return {
    getUserIdOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return session.userId;
    },
  };
});

const notificationsRoute = await import("@/app/api/notifications/route");
const referralsRoute = await import("@/app/api/referrals/route");
const claimRoute = await import("@/app/api/referrals/claim/route");

let bobCode = "";

const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api/${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const calls: Array<[string, () => Promise<Response>]> = [
  ["GET notifications", () => notificationsRoute.GET(request("notifications", "GET"))],
  ["PATCH notifications { all }", () => notificationsRoute.PATCH(request("notifications", "PATCH", { all: true }))],
  ["PATCH notifications { id }", () => notificationsRoute.PATCH(request("notifications", "PATCH", { id: 1 }))],
  ["GET referrals", () => referralsRoute.GET()],
  ["POST referrals/claim", () => claimRoute.POST(request("referrals/claim", "POST", { code: bobCode }))],
];

describe("notifications and referrals when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "alice";
    session.lookupFails = false;
    resetEnsuredReferralTables();
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db
      .insert(schema.user)
      .values(["alice", "bob"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.notifications).values([
      { id: 1, userId: "alice", type: "round-invite", title: "Join my round", createdAt: new Date(1_000_000) },
    ]);
    bobCode = await getOrCreateReferralCode(db as never, "bob");
  });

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

  it("serves the feed and the referral summary to a signed-in debater", async () => {
    const feed = await notificationsRoute.GET(request("notifications", "GET"));
    expect(feed.status).toBe(200);
    expect(await feed.json()).toMatchObject({ unreadCount: 1, notifications: [{ id: 1, title: "Join my round" }] });

    const summary = await referralsRoute.GET();
    expect(summary.status).toBe(200);
    expect(typeof (await summary.json()).code).toBe("string");
  });

  it("marks nothing read, mints no code and claims no referral while the lookup fails", async () => {
    session.lookupFails = true;
    for (const [, call] of calls) expect((await call()).status).toBe(503);

    const [note] = await db.select().from(schema.notifications);
    expect(note.readAt).toBeNull();
    const codes = await db.select().from(schema.referralCodes);
    expect(codes.map((row) => row.userId)).toEqual(["bob"]);
    expect(await db.select().from(schema.referrals)).toEqual([]);
  });
});
