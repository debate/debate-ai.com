/**
 * @fileoverview POST `/api/onboarding/teammate-invites`: signed-out callers
 * get 401, a bad body 400, and a signed-in invite with no Resend key records
 * the row without sending mail.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { resetEnsuredTeammateInviteTables } from "../ensure-tables";

type Db = Awaited<ReturnType<typeof freshSchemaDb>>;

let db: Db;
let session: { user: { id: string; email: string; name: string } } | null = null;
const env: Record<string, string | undefined> = {};

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/auth/session", () => ({
  getSession: async () => session,
}));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));

const route = await import("@/app/api/onboarding/teammate-invites/route");

beforeEach(async () => {
  resetEnsuredTeammateInviteTables();
  db = await freshSchemaDb();
  session = null;
  env.RESEND_API_KEY = undefined;
  env.AUTH_RESEND_KEY = undefined;
  const now = new Date();
  await db.insert(schema.user).values({
    id: "alex",
    name: "Alex Chen",
    email: "alex@example.com",
    createdAt: now,
    updatedAt: now,
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
});

const post = (body?: unknown) =>
  route.POST(
    new NextRequest("https://debate-ai.com/api/onboarding/teammate-invites", {
      method: "POST",
      body: body === undefined ? "nope" : JSON.stringify(body),
    }),
  );

describe("POST /api/onboarding/teammate-invites", () => {
  it("requires sign-in", async () => {
    const res = await post({ emails: ["sam@example.com"] });
    expect(res.status).toBe(401);
  });

  it("rejects a non-JSON body and a missing emails array", async () => {
    session = { user: { id: "alex", email: "alex@example.com", name: "Alex Chen" } };
    expect((await post()).status).toBe(400);
    expect((await post({ emails: "sam@example.com" })).status).toBe(400);
  });

  it("records an invite when mail cannot be sent", async () => {
    session = { user: { id: "alex", email: "alex@example.com", name: "Alex Chen" } };
    const res = await post({ emails: ["sam@example.com"], schoolOrTeamName: "Lincoln High" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { created: string[]; skipped: string[] };
    expect(body.created).toContain("sam@example.com");
    expect(body.skipped).toContain("sam@example.com");
  });
});
