/**
 * @fileoverview `/api/docs-edit-suggestions` and
 * `/api/admin/docs-edit-suggestions` against a real in-memory SQLite database.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";

const db = drizzle(createClient({ url: ":memory:" }), { schema });
let signedInAs: string | null = null;
let staff = false;
const emailed: Array<{ to: string[]; subject: string }> = [];

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getUserId: async () => signedInAs }));
vi.mock("@/lib/auth/admin", () => ({
  getStaffAccess: async () => ({
    canEditContent: staff,
    isAdmin: staff,
    email: staff ? "admin@debate-ai.com" : null,
  }),
  getAdminEmails: () => ["admin@debate-ai.com"],
}));
vi.mock("@/lib/env", () => ({ getEnv: () => null }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (message: { to: string | string[]; subject: string }) => {
        emailed.push({
          to: Array.isArray(message.to) ? message.to : [message.to],
          subject: message.subject,
        });
        return { data: { id: "msg" }, error: null };
      },
    };
  },
}));

const route = await import("@/app/api/docs-edit-suggestions/route");
const admin = await import("@/app/api/admin/docs-edit-suggestions/route");
const { ensureDocsEditSuggestionsTable } = await import("@/lib/docs-edit-suggestions/store");

const PAGE = "/docs/features/history";
const original = "# History (/docs/features/history)\n\nThe original page body about debate history.";
const proposed = "# History (/docs/features/history)\n\nThe proposed page body about debate history with a fix.";

const suggestion = (overrides: Record<string, unknown> = {}) => ({
  page: PAGE,
  title: "History",
  original,
  proposed,
  note: "Fixed a typo",
  ...overrides,
});

const send = (body: unknown, ip = "203.0.113.1") =>
  route.POST(
    new Request("https://debate-ai.com/api/docs-edit-suggestions", {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "user-agent": "vitest", origin: "https://debate-ai.com" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const list = async (status?: string) =>
  (
    await admin.GET(
      new Request(`https://debate-ai.com/api/admin/docs-edit-suggestions${status ? `?status=${status}` : ""}`),
    )
  ).json();

const patch = (body: unknown) =>
  admin.PATCH(
    new Request("https://debate-ai.com/api/admin/docs-edit-suggestions", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );

const del = (id: string) =>
  admin.DELETE(new Request(`https://debate-ai.com/api/admin/docs-edit-suggestions?id=${id}`, { method: "DELETE" }));

describe("/api/docs-edit-suggestions", () => {
  beforeEach(async () => {
    signedInAs = null;
    staff = false;
    emailed.length = 0;
    await db.run(sql`CREATE TABLE IF NOT EXISTS "user" ("id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text)`);
    await db.run(sql`CREATE TABLE IF NOT EXISTS "notifications" (
      "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      "user_id" text NOT NULL,
      "type" text NOT NULL,
      "title" text NOT NULL,
      "body" text,
      "link" text,
      "created_at" integer,
      "read_at" integer
    )`);
    await db.run(sql`INSERT OR IGNORE INTO "user" (id, name, email) VALUES ('u1', 'Sam', 'sam@example.com')`);
    await db.run(sql`INSERT OR IGNORE INTO "user" (id, name, email) VALUES ('admin', 'Admin', 'admin@debate-ai.com')`);
    await ensureDocsEditSuggestionsTable(db as never);
    await db.run(sql`DELETE FROM docs_edit_suggestions`);
    await db.run(sql`DELETE FROM notifications`);
  });

  it("stores a suggestion from a signed-out guest and notifies admins", async () => {
    const res = await send(suggestion());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true });
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/i);

    staff = true;
    const { suggestions, counts } = await list();
    expect(counts).toEqual({ pending: 1, approved: 0, dismissed: 0 });
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      page: PAGE,
      title: "History",
      original,
      proposed,
      note: "Fixed a typo",
      status: "pending",
      userId: null,
    });
    // No Resend key in tests → email path logs; in-app notification still fires.
    const notes = await db.all(sql`SELECT type, link FROM notifications`);
    expect(notes).toEqual([{ type: "docs_edit_suggestion", link: "/admin#cards/docs-edits" }]);
  });

  it("records the account of a signed-in sender", async () => {
    signedInAs = "u1";
    expect((await send(suggestion())).status).toBe(200);
    staff = true;
    expect((await list()).suggestions[0]).toMatchObject({ userId: "u1", userName: "Sam" });
  });

  it("rejects bad input with a 400 and stores nothing", async () => {
    expect((await send("not json")).status).toBe(400);
    expect((await send(suggestion({ proposed: original }))).status).toBe(400);
    expect((await send(suggestion({ page: "/admin" }))).status).toBe(400);
    expect((await send(suggestion({ proposed: "" }))).status).toBe(400);
    staff = true;
    expect((await list()).suggestions).toEqual([]);
  });

  it("answers a filled honeypot as a success but stores nothing", async () => {
    expect((await send(suggestion({ website: "http://spam.example" }))).status).toBe(200);
    staff = true;
    expect((await list()).suggestions).toEqual([]);
  });

  it("staff can approve, dismiss, reopen and delete", async () => {
    expect((await send(suggestion())).status).toBe(200);
    staff = true;
    const id = (await list()).suggestions[0].id as string;

    expect((await patch({ id, status: "approved" })).status).toBe(200);
    expect((await list("approved")).suggestions[0]).toMatchObject({
      status: "approved",
      resolvedBy: "admin@debate-ai.com",
    });

    expect((await patch({ id, status: "dismissed" })).status).toBe(200);
    expect((await list("dismissed")).suggestions[0].status).toBe("dismissed");

    expect((await patch({ id, status: "pending" })).status).toBe(200);
    expect((await list("pending")).suggestions[0]).toMatchObject({ status: "pending", resolvedBy: null });

    expect((await del(id)).status).toBe(200);
    expect((await list()).suggestions).toEqual([]);
  });

  it("forbids non-staff from the admin API", async () => {
    staff = false;
    const res = await admin.GET(new Request("https://debate-ai.com/api/admin/docs-edit-suggestions"));
    expect(res.status).toBe(403);
  });
});
