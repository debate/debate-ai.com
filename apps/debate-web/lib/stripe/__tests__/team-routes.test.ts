/**
 * @fileoverview The `/api/team/*` routes when the session or the coach's plan
 * can't be read: they answer `503 busy`, never "signed out", "not on the
 * Research Team plan" or an empty roster.
 */
import { drizzle } from "drizzle-orm/libsql";
import type { Client } from "@libsql/client";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { stripeSubscriptions, teamStudents, user } from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let client: Client;
let db: ReturnType<typeof drizzle<typeof schema>>;
const session = { userId: "coach" as string | null, lookupFails: false };
/** While set, reading a plan fails the way an overloaded D1 does. */
let planReadFails = false;

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db }));
vi.mock("@/lib/stripe/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/stripe/store")>();
  return {
    ...actual,
    getActiveSubscription: async (...args: Parameters<typeof actual.getActiveSubscription>) => {
      if (planReadFails) throw new Error("D1 DB is overloaded. Too many requests queued.");
      return actual.getActiveSubscription(...args);
    },
  };
});
vi.mock("@/lib/auth/session", () => ({
  getSessionOrUnavailable: async () => {
    if (session.lookupFails) throw Object.assign(new Error("lookup failed"), { name: "SessionUnavailableError" });
    return session.userId ? { user: { id: session.userId, name: "Kim", email: `${session.userId}@example.com` } } : null;
  },
}));

const students = await import("@/app/api/team/students/route");
const assignments = await import("@/app/api/team/assignments/route");
const mine = await import("@/app/api/team/my-assignments/route");

const post = (path: string, body: unknown) =>
  new Request(`https://debate-ai.com${path}`, { method: "POST", body: JSON.stringify(body) });

const calls: [string, () => Promise<Response>][] = [
  ["GET students", () => students.GET()],
  ["POST students", () => students.POST(post("/api/team/students", { email: "new@example.com" }))],
  ["GET assignments", () => assignments.GET()],
  ["POST assignments", () => assignments.POST(post("/api/team/assignments", { kind: "lesson-plan", title: "T" }))],
];

beforeEach(async () => {
  client = await freshSchemaClient();
  db = drizzle(client, { schema });
  session.userId = "coach";
  session.lookupFails = false;
  planReadFails = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const now = new Date();
  for (const id of ["coach", "kid"]) {
    await db.insert(user).values({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now });
  }
  await db.insert(stripeSubscriptions).values({ subscriptionId: "sub_1", userId: "coach", plan: "research-team", status: "active" });
  await db.insert(teamStudents).values({ ownerUserId: "coach", studentEmail: "kid@example.com" });
});

describe("/api/team/*", () => {
  it("answers a coach's roster", async () => {
    expect(await (await students.GET()).json()).toEqual({ students: ["kid@example.com"], max: 10 });
  });

  it.each(calls)("%s answers busy when the plan can't be read", async (_name, call) => {
    planReadFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ busy: true });
    expect(await db.select().from(teamStudents)).toHaveLength(1);
  });

  it("answers a student busy, not an empty list, when their coach's plan can't be read", async () => {
    session.userId = "kid";
    expect((await mine.GET()).status).toBe(200);
    planReadFails = true;
    expect((await mine.GET()).status).toBe(503);
  });

  it("answers busy, not signed out, when the session can't be read", async () => {
    session.lookupFails = true;
    expect((await students.GET()).status).toBe(503);
    session.lookupFails = false;
    session.userId = null;
    expect((await students.GET()).status).toBe(401);
  });

  it("still refuses an account that isn't on the Research Team plan", async () => {
    session.userId = "kid";
    expect((await assignments.GET()).status).toBe(403);
    expect(await (await students.GET()).json()).toEqual({ students: [], max: 0 });
  });
});
