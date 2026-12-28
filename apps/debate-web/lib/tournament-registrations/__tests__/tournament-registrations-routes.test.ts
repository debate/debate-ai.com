/**
 * @fileoverview `/api/tournament-registrations` and `/api/admin/tournament-registrations`
 * against a real SQLite database.
 */

import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import {
  TOURNAMENT_REGISTRATIONS_DDL,
  resetEnsuredTournamentRegistrationTables,
} from "@/lib/tournament-registrations/ensure-tables";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "alice";
let sessionEmail = "alice@example.com";
let sessionName = "Alice";
let isAdmin = false;
let lookupFails = false;

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => {
  const lookup = () => {
    if (lookupFails) throw Object.assign(new Error("Could not look up the session"), { name: "SessionUnavailableError" });
    return signedInAs
      ? { session: { id: "s", userId: signedInAs, expiresAt: new Date() }, user: { id: signedInAs, name: sessionName, email: sessionEmail } }
      : null;
  };
  return {
    // The lookups that report a failure as signed out; no registration route may use them.
    getUserId: async () => (lookupFails ? null : signedInAs),
    getSession: async () => (lookupFails ? null : lookup()),
    getUserIdOrUnavailable: async () => lookup()?.user.id ?? null,
    getSessionOrUnavailable: async () => lookup(),
  };
});
vi.mock("@/lib/auth/admin", () => ({ getAdminAccess: async () => ({ isAdmin, email: null }) }));

const route = await import("@/app/api/tournament-registrations/route");
const admin = await import("@/app/api/admin/tournament-registrations/route");

async function as(userId: string | null, call: () => Promise<Response>): Promise<{ status: number; body: Record<string, any> }> {
  signedInAs = userId;
  if (userId === "alice") {
    sessionEmail = "alice@example.com";
    sessionName = "Alice";
  } else if (userId === "bob") {
    sessionEmail = "bob@example.com";
    sessionName = "Bob";
  } else if (userId === "guest") {
    sessionEmail = "guest@example.com";
    sessionName = "Guest";
  }
  const res = await call();
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const statusOf = (userId: string | null, tournId = 42) =>
  as(userId, () => route.GET(new Request(`https://d.ebate.app/api/tournament-registrations?tournId=${tournId}`) as never));

const register = (userId: string, body: Record<string, unknown>) =>
  as(userId, () =>
    route.POST(
      new Request("https://d.ebate.app/api/tournament-registrations", {
        method: "POST",
        body: JSON.stringify(body),
      }) as never,
    ),
  );

const withdraw = (userId: string, tournId = 42) =>
  as(userId, () =>
    route.DELETE(new Request(`https://d.ebate.app/api/tournament-registrations?tournId=${tournId}`, { method: "DELETE" }) as never),
  );

describe("tournament_registrations DDL", () => {
  it("matches schema.ts columns", async () => {
    const client = await freshSchemaClient();
    const local = drizzle(client, { schema });
    for (const statement of TOURNAMENT_REGISTRATIONS_DDL) await local.run(statement as never);
    const info = (await local.all(`PRAGMA table_info("tournament_registrations")` as never)) as { name: string }[];
    const names = info.map((c) => c.name).sort();
    expect(names).toEqual(
      ["created_at", "email", "id", "name", "note", "school", "tourn_id", "tourn_name", "tourn_source", "updated_at", "user_id"].sort(),
    );
  });
});

describe("/api/tournament-registrations", () => {
  beforeEach(async () => {
    resetEnsuredTournamentRegistrationTables();
    isAdmin = false;
    lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["alice", "bob", "guest"].map((id) => ({
        id,
        name: id.charAt(0).toUpperCase() + id.slice(1),
        email: `${id}@example.com`,
        isAnonymous: id === "guest",
        createdAt: now,
        updatedAt: now,
      })),
    );
  });

  it("requires sign-in to check or register", async () => {
    expect((await statusOf(null)).status).toBe(401);
    expect((await register("alice", {})).status).toBe(400);
    signedInAs = null;
    const res = await route.POST(
      new Request("https://d.ebate.app/api/tournament-registrations", {
        method: "POST",
        body: JSON.stringify({ tournId: 42 }),
      }) as never,
    );
    expect(res.status).toBe(401);
  });

  it("registers, updates, and withdraws for a tournament", async () => {
    const created = await register("alice", {
      tournId: 42,
      tournName: "Yale Invitational",
      tournSource: "tabroom",
      school: "Debate High",
      note: "LD varsity",
    });
    expect(created.status).toBe(200);
    expect(created.body.registered).toBe(true);
    expect(created.body.registration).toMatchObject({
      tournId: 42,
      tournName: "Yale Invitational",
      tournSource: "tabroom",
      email: "alice@example.com",
      name: "Alice",
      school: "Debate High",
      note: "LD varsity",
      userId: "alice",
    });

    expect((await statusOf("alice")).body).toMatchObject({ registered: true });
    expect((await statusOf("bob")).body).toMatchObject({ registered: false, registration: null });

    const updated = await register("alice", { tournId: 42, tournName: "Yale", school: "New School", note: "" });
    expect(updated.status).toBe(200);
    expect(updated.body.registration.school).toBe("New School");
    expect(updated.body.registration.id).toBe(created.body.registration.id);

    expect((await withdraw("alice")).body).toEqual({ ok: true, removed: true });
    expect((await statusOf("alice")).body.registered).toBe(false);
  });

  it("answers 503 busy, not signed out, when the session lookup fails, and changes nothing", async () => {
    await register("alice", { tournId: 42, tournName: "Yale", school: "Debate High", note: "LD varsity" });
    lookupFails = true;
    for (const res of [
      await statusOf("alice"),
      await register("alice", { tournId: 42, tournName: "Yale", school: "", note: "" }),
      await withdraw("alice"),
    ]) {
      expect(res.status).toBe(503);
      expect(res.body.busy).toBe(true);
    }
    lookupFails = false;
    expect((await statusOf("alice")).body.registration).toMatchObject({ school: "Debate High", note: "LD varsity" });
  });

  it("refuses anonymous accounts", async () => {
    const res = await register("guest", { tournId: 7, tournName: "Demo" });
    expect(res.status).toBe(403);
  });
});

describe("/api/admin/tournament-registrations", () => {
  beforeEach(async () => {
    resetEnsuredTournamentRegistrationTables();
    isAdmin = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values({
      id: "alice",
      name: "Alice",
      email: "alice@example.com",
      isAnonymous: false,
      createdAt: now,
      updatedAt: now,
    });
    await register("alice", { tournId: 42, tournName: "Yale", tournSource: "hosted", school: "HS" });
  });

  it("forbids non-admins and lists for admins", async () => {
    expect((await admin.GET(new Request("https://d.ebate.app/api/admin/tournament-registrations"))).status).toBe(403);
    isAdmin = true;
    const list = await (await admin.GET(new Request("https://d.ebate.app/api/admin/tournament-registrations"))).json();
    expect(list.registrations).toHaveLength(1);
    expect(list.registrations[0]).toMatchObject({ tournId: 42, email: "alice@example.com", userName: "Alice" });

    const filtered = await (
      await admin.GET(new Request("https://d.ebate.app/api/admin/tournament-registrations?tournId=99"))
    ).json();
    expect(filtered.registrations).toEqual([]);

    const id = list.registrations[0].id as string;
    expect((await admin.DELETE(new Request(`https://d.ebate.app/api/admin/tournament-registrations?id=${id}`))).status).toBe(200);
    const after = await (await admin.GET(new Request("https://d.ebate.app/api/admin/tournament-registrations"))).json();
    expect(after.registrations).toEqual([]);
  });
});
