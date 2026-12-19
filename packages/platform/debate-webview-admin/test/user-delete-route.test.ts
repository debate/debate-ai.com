/**
 * @fileoverview `DELETE /api/admin/users/[id]`: who may delete, the refusal to
 * delete admin accounts, missing users, a removal that races another delete,
 * and an unexpected database failure — against a real in-memory database.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { eq } from "drizzle-orm";
import { user } from "@/lib/database/schema";
import { ADMIN, access } from "./helpers/access";
import { freshDb, params, request, type DB } from "./helpers/db";

vi.mock("@/lib/auth/session", async () => (await import("./helpers/access")).sessionMock);
vi.mock("@/lib/database/context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("./helpers/access")).contextMock,
}));

const deletion = vi.hoisted(() => ({ override: undefined as undefined | (() => Promise<unknown>) }));
vi.mock("@/lib/admin/delete-user", async (importOriginal) => {
  const actual = await importOriginal<{ deleteUserAccount: (...args: unknown[]) => Promise<unknown> }>();
  return {
    ...actual,
    deleteUserAccount: (...args: unknown[]) => (deletion.override ? deletion.override() : actual.deleteUserAccount(...args)),
  };
});

const userById = await import("../src/api/admin/users/[id]/index");

const now = new Date("2026-09-01T00:00:00Z");
let db: DB;

const del = (id: string) => userById.DELETE(request(`/api/admin/users/${id}`, { method: "DELETE" }), params({ id }));

beforeEach(async () => {
  vi.stubEnv("ADMIN_EMAILS", ADMIN);
  db = await freshDb();
  access.db = db;
  access.email = ADMIN;
  deletion.override = undefined;
  await db.insert(user).values([
    { id: "alice", name: "Alice", email: "alice@example.com", createdAt: now, updatedAt: now },
    { id: "boss", name: "Boss", email: ADMIN, createdAt: now, updatedAt: now },
  ]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("DELETE /api/admin/users/[id]", () => {
  it("deletes an ordinary account", async () => {
    const res = await del("alice");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, user: { id: "alice", name: "Alice", email: "alice@example.com" } });
    expect(await db.select().from(user).where(eq(user.id, "alice"))).toHaveLength(0);
  });

  it("is admin-only", async () => {
    access.email = "someone@example.com";
    expect((await del("alice")).status).toBe(403);
    expect(await db.select().from(user).where(eq(user.id, "alice"))).toHaveLength(1);
  });

  it("404s for an unknown account", async () => {
    expect((await del("ghost")).status).toBe(404);
  });

  it("refuses to delete an admin account", async () => {
    const res = await del("boss");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Admin accounts");
    expect(await db.select().from(user).where(eq(user.id, "boss"))).toHaveLength(1);
  });

  it("404s when the account vanished before it could be deleted", async () => {
    deletion.override = async () => null;
    expect((await del("alice")).status).toBe(404);
  });

  it("reports a 500 with the database error", async () => {
    deletion.override = async () => {
      throw new Error("D1 exploded");
    };
    const res = await del("alice");
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ error: "Failed to delete user", details: expect.stringContaining("D1 exploded") });
  });
});
