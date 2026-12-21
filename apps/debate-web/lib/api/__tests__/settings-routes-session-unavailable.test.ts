/**
 * @fileoverview Every account-settings route outside `saved-data` —
 * `/api/settings/notifications`, `/privacy`, `/privacy/deletion-requests`,
 * `/tabroom` and `/welcome` — answers `503 busy` (with `Retry-After`), not
 * 401, when the session lookup itself fails, and its writing verbs save,
 * file, sign in with or forget nothing. A real sign-out still answers 401.
 */

import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
const session: { userId: string | null; lookupFails: boolean } = { userId: "alex", lookupFails: false };
const env: Record<string, string | undefined> = { SERVICE_LOGINS_SECRET: "test-secret" };

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));
vi.mock("@/lib/auth/admin", () => ({
  getStaffAccess: async () => ({ canEditContent: false }),
  getAdminEmails: () => ["admin@example.com"],
}));
vi.mock("@/lib/auth/session", () => {
  class SessionUnavailableError extends Error {
    constructor() {
      super("Could not look up the session; try again shortly.");
      this.name = "SessionUnavailableError";
    }
  }
  const lookup = () => {
    if (session.lookupFails) throw new SessionUnavailableError();
    return session.userId;
  };
  return {
    getUserIdOrUnavailable: async () => lookup(),
    getSessionOrUnavailable: async () => {
      const id = lookup();
      return id ? { user: { id, name: "Alex", email: `${id}@example.com` } } : null;
    },
  };
});

const notifications = await import("@/app/api/settings/notifications/route");
const privacy = await import("@/app/api/settings/privacy/route");
const deletionRequests = await import("@/app/api/settings/privacy/deletion-requests/route");
const tabroom = await import("@/app/api/settings/tabroom/route");
const welcome = await import("@/app/api/settings/welcome/route");
const { resetUserTabroomLoginsTable } = await import("@/lib/user-tabroom-login/store");

const base = "http://localhost/api/settings";
const json = (method: string, path: string, body: unknown) =>
  new Request(`${base}${path}`, { method, body: JSON.stringify(body) });

const reads: Array<[string, () => Promise<Response>]> = [
  ["GET notifications", () => notifications.GET()],
  ["GET privacy", () => privacy.GET()],
  ["GET privacy/deletion-requests", () => deletionRequests.GET()],
  ["GET tabroom", () => tabroom.GET()],
  ["GET welcome", () => welcome.GET()],
];

const writes: Array<[string, () => Promise<Response>]> = [
  ["PUT notifications", () => notifications.PUT(json("PUT", "/notifications", { pushEnabled: false, emailUnsubscribed: true }))],
  ["PUT privacy", () => privacy.PUT(json("PUT", "/privacy", { release: "released", credit: "username", username: "alex_1" }))],
  ["POST privacy/deletion-requests", () => deletionRequests.POST(json("POST", "/privacy/deletion-requests", { scope: "all" }))],
  ["POST tabroom", () => tabroom.POST(json("POST", "/tabroom", { email: "alex@example.com", password: "pw" }))],
  ["POST tabroom (signin)", () => tabroom.POST(json("POST", "/tabroom", { action: "signin" }))],
  ["DELETE tabroom", () => tabroom.DELETE()],
  ["POST welcome", () => welcome.POST()],
];

const upstream = vi.fn(async () => new Response("{}", { status: 500 }));

describe("/api/settings/{notifications,privacy,tabroom,welcome} when the session lookup fails", () => {
  beforeEach(async () => {
    session.userId = "alex";
    session.lookupFails = false;
    db = drizzle(await freshSchemaClient(), { schema });
    resetUserTabroomLoginsTable();
    upstream.mockClear();
    vi.stubGlobal("fetch", upstream);
    const now = new Date();
    await db.insert(schema.user).values({ id: "alex", name: "alex", email: "alex@example.com", createdAt: now, updatedAt: now });
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([...reads, ...writes])("%s answers 503 busy with Retry-After", async (_name, call) => {
    session.lookupFails = true;
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await res.json()).busy).toBe(true);
  });

  it.each([...reads, ...writes])("%s still answers 401 when signed out", async (_name, call) => {
    session.userId = null;
    expect((await call()).status).toBe(401);
  });

  it.each(reads)("%s answers 200 when signed in", async (_name, call) => {
    expect((await call()).status).toBe(200);
  });

  it("writes nothing on any verb while the lookup fails", async () => {
    session.lookupFails = true;
    for (const [, call] of writes) expect((await call()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();

    expect(await db.select().from(schema.userSettings)).toEqual([]);
    expect(await db.select().from(schema.dataDeletionRequests)).toEqual([]);

    session.lookupFails = false;
    const { notifications: stored } = await (await notifications.GET()).json();
    expect(stored).toMatchObject({ emailUnsubscribed: false, pushEnabled: null });
    expect((await (await tabroom.GET()).json()).status).toMatchObject({ configured: false });
    expect((await (await welcome.GET()).json()).dismissed).toBe(false);
  });
});
