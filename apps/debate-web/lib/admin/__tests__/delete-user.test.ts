/**
 * @fileoverview Exercises admin account deletion — the helper and the
 * `DELETE /api/admin/users/[id]` route — against a real in-memory SQLite
 * database built from the current drizzle schema, so every user-linked table
 * the helper discovers actually exists and carries its real constraints.
 */
import { createClient } from "@libsql/client";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { cardAiAnalyses, contacts, savedFlows, session, user } from "../../database/schema";
import {
  ensureUserTabroomLoginsTable,
  readUserTabroomLoginRow,
  resetUserTabroomLoginsTable,
  saveUserTabroomCredentials,
} from "@/lib/user-tabroom-login/store";
import { CREATE_USER_HANDLES_SQL } from "@/lib/users/user-handles";
import { deleteUserAccount } from "../delete-user";

const access = vi.hoisted(() => ({ email: null as string | null, db: null as unknown }));

vi.mock("@/lib/auth/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/admin")>();
  return {
    ...actual,
    getAdminAccess: async () => ({
      isAdmin: actual.isAdminEmail(access.email),
      email: access.email,
    }),
  };
});

vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/database/context")>()),
  getDBFromContext: async () => access.db,
  getCorpusDBFromContext: async () => access.db,
}));

const { DELETE } = await import("@/app/api/admin/users/[id]/route");

let ddl: string[] | undefined;

/**
 * A fresh database with the full schema. `foreignKeys` off (SQLite's default)
 * stands in for a production table created without its constraint, which is
 * the case the helper's explicit cleanup exists for; on is what D1 enforces.
 */
async function freshDb({ foreignKeys = false, skipTables = [] as string[] } = {}) {
  ddl ??= await generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson(schema),
  );
  const client = createClient({ url: ":memory:" });
  for (const statement of ddl) {
    const table = statement.match(/^CREATE TABLE `([^`]+)`/)?.[1];
    const indexOn = statement.match(/^CREATE (?:UNIQUE )?INDEX .* ON `([^`]+)`/)?.[1];
    if (skipTables.includes(table ?? indexOn ?? "")) continue;
    await client.execute(statement);
  }
  await client.execute(`PRAGMA foreign_keys = ${foreignKeys ? "ON" : "OFF"}`);
  return drizzle(client, { schema });
}

type DB = Awaited<ReturnType<typeof freshDb>>;

const now = new Date("2026-09-01");

async function seedUser(db: DB, id: string, email = `${id}@example.com`) {
  await db.insert(user).values({ id, name: `User ${id}`, email, createdAt: now, updatedAt: now });
  await db.insert(session).values({
    id: `session-${id}`,
    token: `token-${id}`,
    userId: id,
    expiresAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(savedFlows).values({ userId: id, clientId: 1, data: "{}" });
}

describe("deleteUserAccount", () => {
  for (const foreignKeys of [false, true]) {
    it(`removes the account and everything it owns (foreign keys ${foreignKeys ? "on" : "off"})`, async () => {
      const db = await freshDb({ foreignKeys });
      await seedUser(db, "doomed");
      await seedUser(db, "keeper");
      await db.insert(contacts).values([
        { requesterId: "doomed", addresseeId: "keeper" },
        { requesterId: "keeper", addresseeId: "doomed" },
      ]);
      await db.insert(cardAiAnalyses).values({
        cardHash: "c",
        promptHash: "p",
        result: "{}",
        userId: "doomed",
      });

      const deleted = await deleteUserAccount(db, "doomed");
      expect(deleted).toEqual({ id: "doomed", name: "User doomed", email: "doomed@example.com" });

      expect((await db.select().from(user)).map((row) => row.id)).toEqual(["keeper"]);
      expect((await db.select().from(session)).map((row) => row.userId)).toEqual(["keeper"]);
      expect((await db.select().from(savedFlows)).map((row) => row.userId)).toEqual(["keeper"]);
      // A contact row involving the user on *either* side goes with them.
      expect(await db.select().from(contacts)).toEqual([]);
      // `set null` references keep the shared row and just drop the owner.
      const [analysis] = await db.select().from(cardAiAnalyses);
      expect(analysis.userId).toBeNull();
    });
  }

  it("removes the saved Tabroom login and username, which no foreign key links to the account", async () => {
    const db = await freshDb({ foreignKeys: true });
    resetUserTabroomLoginsTable();
    await ensureUserTabroomLoginsTable(db as never);
    await db.run(sql.raw(CREATE_USER_HANDLES_SQL));
    for (const id of ["doomed", "keeper"]) {
      await seedUser(db, id);
      await saveUserTabroomCredentials(
        db as never,
        id,
        { email: `${id}@tabroom.example`, password: "not-a-real-password" },
        "test-secret",
      );
      await db.run(sql`INSERT INTO user_handles (user_id, handle) VALUES (${id}, ${id})`);
    }

    await deleteUserAccount(db, "doomed");

    expect(await readUserTabroomLoginRow(db as never, "doomed")).toBeNull();
    expect(await readUserTabroomLoginRow(db as never, "keeper")).toMatchObject({ email: "keeper@tabroom.example" });
    expect(await db.all(sql`SELECT user_id AS id FROM user_handles`)).toEqual([{ id: "keeper" }]);
  });

  it("returns null and changes nothing for an unknown id", async () => {
    const db = await freshDb();
    await seedUser(db, "keeper");
    expect(await deleteUserAccount(db, "missing")).toBeNull();
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("skips user-linked tables the database doesn't have yet", async () => {
    const db = await freshDb({ skipTables: ["saved_learn_cards", "notifications"] });
    await seedUser(db, "doomed");
    expect(await deleteUserAccount(db, "doomed")).not.toBeNull();
    expect(await db.select().from(user)).toEqual([]);
  });
});

describe("DELETE /api/admin/users/[id]", () => {
  const request = (id: string) =>
    DELETE(new NextRequest(`http://localhost/api/admin/users/${id}`, { method: "DELETE" }), {
      params: Promise.resolve({ id }),
    });

  beforeEach(() => {
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    access.email = "admin@example.com";
  });
  afterEach(() => vi.unstubAllEnvs());

  it("deletes the user for an admin", async () => {
    const db = await freshDb({ foreignKeys: true });
    access.db = db;
    await seedUser(db, "doomed");

    const res = await request("doomed");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, user: { id: "doomed" } });
    expect(await db.select().from(user).where(eq(user.id, "doomed"))).toEqual([]);
  });

  it("forbids non-admins", async () => {
    const db = await freshDb();
    access.db = db;
    access.email = "someone@example.com";
    await seedUser(db, "doomed");

    expect((await request("doomed")).status).toBe(403);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("refuses to delete an admin account", async () => {
    const db = await freshDb();
    access.db = db;
    await seedUser(db, "boss", "Admin@Example.com");

    const res = await request("boss");
    expect(res.status).toBe(400);
    expect(await db.select().from(user)).toHaveLength(1);
  });

  it("404s for an unknown id", async () => {
    access.db = await freshDb();
    expect((await request("missing")).status).toBe(404);
  });
});

describe("anonymises feedback on deletion", () => {
  it("keeps the message and clears email, user_id, ip_hash and recording key", async () => {
    const db = await freshDb();
    const now = new Date("2026-09-01");
    await db.run(sql`CREATE TABLE IF NOT EXISTS "site_feedback" (
      "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      "email" text NOT NULL,
      "message" text NOT NULL,
      "type" text NOT NULL DEFAULT 'feedback',
      "page" text,
      "user_id" text,
      "ip_hash" text,
      "user_agent" text,
      "recording_key" text,
      "created_at" integer DEFAULT (${now}),
    )`);
    await db.run(sql`INSERT OR IGNORE INTO user (id, name, email) VALUES ('u1','User U1','u1@example.com')`);
    await db.insert(session).values({
      id: `session-u1`,
      token: `token-u1`,
      userId: "u1",
      expiresAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await db.run(sql`INSERT INTO savedFlows (userId, clientId, data) VALUES ('u1','1','{}')`);
    await db.run(sql`INSERT INTO cardAiAnalyses (cardHash, promptHash, result, userId) VALUES ('c','p','{}','u1')`);
    await db.run(sql`INSERT INTO contacts (requesterId, addresseeId) VALUES ('u1','u1')`);
    await db.run(sql`INSERT INTO site_feedback (email, message, type, page, user_id, ip_hash, user_agent, recording_key, created_at) VALUES ('u1@example.com','signed in msg','feedback','/settings','u1','ip1','ua1','rk1',${now})`);
    await db.run(sql`INSERT INTO site_feedback (email, message, type, page, user_id, ip_hash, user_agent, recording_key, created_at) VALUES ('u1@example.com','signed out msg','customer_support','/settings',NULL,NULL,NULL,NULL,${now})`);

    const deleted = await deleteUserAccount(db as never, "u1");
    expect(deleted).toEqual({ id: "u1", name: "User U1", email: "u1@example.com" });

    const rows = await db.all(
      sql`SELECT email, user_id, ip_hash, recording_key, message FROM site_feedback WHERE user_id = 'u1' OR email = 'u1@example.com' ORDER BY created_at DESC LIMIT 20`,
    );
    expect(rows).toHaveLength(2);
    const signedIn = rows.find((r) => r.user_id === "u1");
    expect(signedIn.email).toBe('');
    expect(signedIn.user_id).toBeNull();
    expect(signedIn.ip_hash).toBeNull();
    expect(signedIn.recordingKey).toBeNull();
    expect(signedIn.message).toBe("signed in msg");
    const signedOut = rows.find((r) => !r.user_id && r.email === "u1@example.com");
    expect(signedOut.email).toBe('');
    expect(signedOut.user_id).toBeNull();
    expect(signedOut.ip_hash).toBeNull();
    expect(signedOut.recordingKey).toBeNull();
    expect(signedOut.message).toBe("signed out msg");
  });

  it("does not touch other users' feedback", async () => {
    const db = await freshDb();
    await db.run(sql`INSERT INTO site_feedback (email, message, type, page, user_id, ip_hash, user_agent, recording_key, created_at) VALUES ('other@example.com','msg','feedback','/x','other','ip2','ua2','rk2',${now})`);
    const deleted = await deleteUserAccount(db as never, "u1");
    expect(deleted).toEqual({ id: "u1", name: "User U1", email: "u1@example.com" });
    const rows = await db.all(
      sql`SELECT email, user_id, ip_hash, recording_key, message FROM site_feedback WHERE user_id = 'u1' OR email = 'u1@example.com' ORDER BY created_at DESC LIMIT 20`,
    );
    expect(rows).toHaveLength(2);
    const otherRows = await db.all(sql`SELECT email, user_id, ip_hash, recording_key, message FROM site_feedback WHERE email = 'other@example.com' ORDER BY created_at DESC LIMIT 5`);
    expect(otherRows.map((r) => r.email)).toEqual(["other@example.com"]);
  });
});
