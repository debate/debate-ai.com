/**
 * @fileoverview `GET /api/stripe/subscription` against in-memory SQLite: a
 * subscriber is never told they're on the free plan, or handed a checkout link
 * without their account on it, because a lookup failed. A real sign-out and a
 * database without the billing tables still get the free-tier answer.
 */
import { drizzle } from "drizzle-orm/libsql";
import type { Client } from "@libsql/client";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { stripeSubscriptions, usageCounters, user } from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { utcDay } from "../usage";

let client: Client;
let db: ReturnType<typeof drizzle<typeof schema>>;
let dbFails: Error | null = null;
const session = { userId: "alex" as string | null, lookupFails: false };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => {
    if (dbFails) throw dbFails;
    return db;
  },
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  return {
    getSessionOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return session.userId ? { user: { id: session.userId, name: "Alex", email: "alex@example.com" } } : null;
    },
  };
});

const { GET } = await import("@/app/api/stripe/subscription/route");

async function get() {
  const res = await GET();
  return { status: res.status, retryAfter: res.headers.get("Retry-After"), body: await res.json() };
}

beforeEach(async () => {
  client = await freshSchemaClient();
  db = drizzle(client, { schema });
  dbFails = null;
  session.userId = "alex";
  session.lookupFails = false;
  const now = new Date();
  await db.insert(user).values({ id: "alex", name: "Alex", email: "alex@example.com", createdAt: now, updatedAt: now });
  await db.insert(stripeSubscriptions).values({ subscriptionId: "sub_1", userId: "alex", plan: "pro-vip", status: "active" });
  await db.insert(usageCounters).values({ subject: "alex", metric: "llmRequests", day: utcDay(), count: 7 });
});

describe("GET /api/stripe/subscription", () => {
  it("answers the subscriber's plan, usage and account-tagged links", async () => {
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toMatchObject({ tier: "pro-vip", subscription: { plan: "pro-vip" }, usage: { llmRequests: 7 } });
    for (const plan of body.plans) expect(plan.checkoutUrl).toContain("client_reference_id=alex");
  });

  it("answers signed-out callers with the free tier and untagged links", async () => {
    session.userId = null;
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toMatchObject({ tier: "free", subscription: null, usage: null });
    for (const plan of body.plans) expect(plan.checkoutUrl).not.toContain("client_reference_id");
  });

  it("answers 503 busy with no checkout links when the session lookup fails", async () => {
    session.lookupFails = true;
    const { status, retryAfter, body } = await get();
    expect(status).toBe(503);
    expect(Number(retryAfter)).toBeGreaterThan(0);
    expect(body).toMatchObject({ busy: true });
    expect(body).not.toHaveProperty("plans");
  });

  it("answers 503 busy, not the free tier, when the database is overloaded", async () => {
    dbFails = new Error("D1 DB is overloaded. Too many requests queued.");
    const { status, body } = await get();
    expect(status).toBe(503);
    expect(body).not.toHaveProperty("tier");
  });

  it.each(["stripe_subscriptions", "usage_counters"])("answers an error when %s can't be read", async (table) => {
    await client.execute(`DROP TABLE ${table}`);
    await client.execute(`CREATE TABLE ${table} (unrelated text)`);
    const { status, body } = await get();
    expect(status).toBeGreaterThanOrEqual(500);
    expect(body).not.toHaveProperty("tier");
  });

  it("still answers the free tier when the billing table hasn't been migrated", async () => {
    await client.execute("DROP TABLE stripe_subscriptions");
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toMatchObject({ tier: "free", subscription: null });
  });

  it("still answers the plan, with zero usage, when the usage table hasn't been migrated", async () => {
    await client.execute("DROP TABLE usage_counters");
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body).toMatchObject({ tier: "pro-vip", usage: { llmRequests: 0 } });
  });
});
