/**
 * @fileoverview The school-claim, school-message and school-page routes when
 * the session lookup itself fails: they answer `503 busy` (with
 * `Retry-After`), not "sign in" or "only owners can", and store, change, email
 * and mark read nothing. The public page read still answers, as for a visitor.
 */

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { freshSchemaDb } from "@/lib/database/__tests__/schema-sql";
import * as schema from "@/lib/database/schema";
import { resetEnsuredSchoolMessageTables } from "@/lib/school-claims/ensure-message-tables";
import { insertSchoolMessage, listSchoolMessages } from "@/lib/school-claims/messages";
import { createClaim, getSchoolPage, reviewClaim } from "@/lib/school-claims/queries";

let db: Awaited<ReturnType<typeof freshSchemaDb>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "coach", lookupFails: false };
const env: Record<string, string | undefined> = {};
const mail = vi.hoisted(() => ({ send: vi.fn(async () => ({})) }));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("resend", () => ({ Resend: class { emails = mail; } }));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  const current = () =>
    session.userId
      ? { user: { id: session.userId, name: session.userId, email: `${session.userId}@example.test` }, session: {} }
      : null;
  return {
    // What the routes used before: a failed lookup looked like signed out.
    getSession: async () => (session.lookupFails ? null : current()),
    getSessionOrUnavailable: async () => {
      if (session.lookupFails) throw new SessionUnavailableError();
      return current();
    },
  };
});

const claims = await import("@/app/api/school-claims/route");
const claimById = await import("@/app/api/school-claims/[id]/route");
const school = await import("@/app/api/schools/[slug]/route");
const members = await import("@/app/api/schools/[slug]/members/route");
const messages = await import("@/app/api/schools/[slug]/messages/route");

const SLUG = "harker";
const harker = { schoolName: "Harker", schoolSlug: SLUG, isNewSchool: false, role: "coach" as const };
const LOGO = "data:image/png;base64,AAAA";
const ctx = { params: Promise.resolve({ slug: SLUG }) };
const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`https://debate-ai.com/api${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

let pendingId: string;

const listClaims = () => claims.GET();
const fileClaim = () =>
  claims.POST(request("/school-claims", "POST", { ...harker, schoolName: "Nueva", schoolEmail: "coach@nueva.org" }));
const resend = () =>
  claimById.PATCH(request(`/school-claims/${pendingId}`, "PATCH", { action: "resend" }), {
    params: Promise.resolve({ id: pendingId }),
  });
const withdraw = () =>
  claimById.DELETE(request(`/school-claims/${pendingId}`, "DELETE"), { params: Promise.resolve({ id: pendingId }) });
const inbox = () => messages.GET(request(`/schools/${SLUG}/messages?markRead=1`, "GET"), ctx);
const leaveMessage = () => messages.POST(request(`/schools/${SLUG}/messages`, "POST", { body: "Second note" }), ctx);
const setLogo = () => school.PATCH(request(`/schools/${SLUG}`, "PATCH", { logo: LOGO }), ctx);
const addMember = () => members.POST(request(`/schools/${SLUG}/members`, "POST", { kind: "team", name: "Harker AB" }), ctx);
const removeMember = () => members.DELETE(request(`/schools/${SLUG}/members?id=x`, "DELETE"), ctx);
const page = () => school.GET(request(`/schools/${SLUG}`, "GET"), ctx);

const calls: Array<[string, () => Promise<Response>]> = [
  ["GET school-claims", listClaims],
  ["POST school-claims", fileClaim],
  ["PATCH school-claims/[id]", resend],
  ["DELETE school-claims/[id]", withdraw],
  ["GET schools/[slug]/messages", inbox],
  ["POST schools/[slug]/messages", leaveMessage],
  ["PATCH schools/[slug]", setLogo],
  ["POST schools/[slug]/members", addMember],
  ["DELETE schools/[slug]/members", removeMember],
];

/** Everything these routes write. */
const stored = async () => ({
  claims: await db.select().from(schema.schoolClaims),
  messages: await listSchoolMessages(db as never, SLUG),
  page: await getSchoolPage(db as never, SLUG, { userId: null, canManage: false } as never),
});

beforeEach(async () => {
  session.userId = "coach";
  session.lookupFails = false;
  for (const key of Object.keys(env)) delete env[key];
  env.RESEND_API_KEY = "re_test";
  mail.send.mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetEnsuredSchoolMessageTables();
  db = await freshSchemaDb();
  const now = new Date();
  await db.insert(schema.user).values(
    ["coach", "mod"].map((id) => ({ id, name: id, email: `${id}@example.test`, createdAt: now, updatedAt: now })),
  );
  const { claim } = await createClaim(db as never, {
    userId: "coach", ...harker, schoolEmail: null, explanation: "I coach the team there.",
  });
  await reviewClaim(db as never, { id: claim.id, decision: "approve", note: null, reviewer: "admin@example.test" });
  const second = await createClaim(db as never, {
    userId: "coach", ...harker, schoolName: "Lowell", schoolSlug: "lowell", schoolEmail: "coach@lowell.org", explanation: null,
  });
  pendingId = second.claim.id;
  await insertSchoolMessage(db as never, { schoolSlug: SLUG, senderId: "mod", body: "Hello coaches" });
});

describe("school routes when the session lookup fails", () => {
  it.each(calls)("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await res.json()).busy).toBe(true);
  });

  it("stores, changes, emails and marks read nothing", async () => {
    const before = await stored();
    session.lookupFails = true;
    for (const [, call] of calls) await call();
    expect(await stored()).toEqual(before);
    expect(before.messages[0].readAt).toBeNull();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("still serves the public school page, as to a visitor", async () => {
    session.lookupFails = true;
    const res = await page();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ slug: SLUG, canManage: false });
  });
});

describe("school routes when the lookup works", () => {
  it("keeps the signed-out answers", async () => {
    session.userId = null;
    expect(await (await listClaims()).json()).toEqual({ signedIn: false, claims: [], ownedSchools: [] });
    for (const call of [fileClaim, resend, withdraw, leaveMessage]) expect((await call()).status).toBe(401);
    for (const call of [inbox, setLogo, addMember, removeMember]) expect((await call()).status).toBe(403);
  });

  it("lets the school's owner read the inbox and change the page", async () => {
    expect((await (await page()).json()).canManage).toBe(true);
    expect((await (await inbox()).json()).messages).toHaveLength(1);
    expect((await (await setLogo()).json()).logo).toBe(LOGO);
  });

  it("gives admins and moderators, and nobody else, an unowned school's inbox", async () => {
    session.userId = "mod";
    expect((await inbox()).status).toBe(403);

    env.ADMIN_EMAILS = "MOD@example.test";
    expect((await inbox()).status).toBe(200);

    delete env.ADMIN_EMAILS;
    await db.insert(schema.staffRoles).values({ email: "mod@example.test", role: "moderator" } as never);
    expect((await inbox()).status).toBe(200);

    await db.delete(schema.staffRoles).where(eq(schema.staffRoles.email, "mod@example.test"));
    expect((await inbox()).status).toBe(403);
  });
});
