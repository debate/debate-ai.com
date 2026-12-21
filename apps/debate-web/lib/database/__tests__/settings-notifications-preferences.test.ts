/**
 * @fileoverview Per-category Notices / Emails switches against a real SQLite
 * database: `/api/settings/notifications` stores them per account (default on),
 * the notifications feed hides notices of a category switched off, and email
 * senders skip addresses that switched a category's Emails off or unsubscribed
 * from everything, while unrelated mail is untouched.
 */

import { NextRequest } from "next/server";
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { NOTIFICATION_CATEGORIES } from "@debate-ai/webview/lib/notifications/preferences";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";
let staff = false;

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () =>
    signedInAs ? { user: { id: signedInAs, email: `${signedInAs}@example.com`, name: signedInAs } } : null,
}));
vi.mock("@/lib/auth/admin", () => ({ getStaffAccess: async () => ({ canEditContent: staff }) }));

const settingsRoute = await import("@/app/api/settings/notifications/route");
const feedRoute = await import("@/app/api/notifications/route");
const { canEmailKind, filterEmailsForKind } = await import("@/lib/emails/notification-settings");
const { unsubscribeEmail } = await import("@/lib/emails/unsubscribe");

const put = (body: unknown) =>
  settingsRoute.PUT(new Request("http://x/api/settings/notifications", { method: "PUT", body: JSON.stringify(body) }));
const get = async () => (await settingsRoute.GET()).json();
const feed = async () =>
  (await (await feedRoute.GET(new NextRequest("https://debate-ai.com/api/notifications"))).json()) as {
    notifications: { title: string }[];
    unreadCount: number;
  };

describe("notification preferences", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    staff = false;
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(
      ["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })),
    );
  });

  it("defaults every category to notices and emails on", async () => {
    const { notifications } = await get();
    expect(Object.keys(notifications.preferences)).toEqual(NOTIFICATION_CATEGORIES.map((c) => c.id));
    for (const pref of Object.values(notifications.preferences)) expect(pref).toEqual({ notices: true, emails: true });
  });

  it("stores a partial patch per account and keeps the other switches", async () => {
    const res = await put({ preferences: { "prediction-markets": { emails: false }, rankings: { notices: false } } });
    expect(res.status).toBe(200);
    const { notifications } = await res.json();
    expect(notifications.preferences["prediction-markets"]).toEqual({ notices: true, emails: false });
    expect(notifications.preferences.rankings).toEqual({ notices: false, emails: true });
    await put({ preferences: { "prediction-markets": { notices: false } } });
    expect((await get()).notifications.preferences["prediction-markets"]).toEqual({ notices: false, emails: false });
    signedInAs = "user-2";
    expect((await get()).notifications.preferences["prediction-markets"]).toEqual({ notices: true, emails: true });
  });

  it("refuses unknown categories and non-boolean switches without saving", async () => {
    expect((await put({ preferences: { nope: { emails: false } } })).status).toBe(400);
    expect((await put({ preferences: { rankings: { emails: "no" } } })).status).toBe(400);
    expect((await put({ preferences: { rankings: { push: false } } })).status).toBe(400);
    expect((await get()).notifications.preferences.rankings).toEqual({ notices: true, emails: true });
  });

  it("keeps the switches when unsubscribing and resubscribing", async () => {
    await put({ preferences: { rankings: { emails: false } } });
    const off = await (await put({ emailUnsubscribed: true })).json();
    expect(off.notifications.emailUnsubscribed).toBe(true);
    const on = await (await put({ emailUnsubscribed: false })).json();
    expect(on.notifications.preferences.rankings.emails).toBe(false);
  });

  it("tells the page whether to show the moderator category", async () => {
    expect((await get()).staff).toBe(false);
    staff = true;
    expect((await get()).staff).toBe(true);
  });

  it("hides notices of a category switched off from the feed and the unread count", async () => {
    await db.insert(schema.notifications).values([
      { userId: "user-1", type: "prediction_market", title: "Market settled", createdAt: new Date(2_000_000) },
      { userId: "user-1", type: "round_invite", title: "Round invite", createdAt: new Date(1_000_000) },
      { userId: "user-1", type: "something_new", title: "Uncategorized", createdAt: new Date(500_000) },
    ]);
    expect((await feed()).notifications).toHaveLength(3);
    await put({ preferences: { "prediction-markets": { notices: false } } });
    const body = await feed();
    expect(body.notifications.map((n) => n.title)).toEqual(["Round invite", "Uncategorized"]);
    expect(body.unreadCount).toBe(2);
    await put({ preferences: { "prediction-markets": { notices: true } } });
    expect((await feed()).notifications).toHaveLength(3);
  });

  it("keeps notices independent of the email unsubscribe", async () => {
    await db.insert(schema.notifications).values({ userId: "user-1", type: "round_invite", title: "Invite", createdAt: new Date() });
    await put({ emailUnsubscribed: true });
    expect((await feed()).notifications).toHaveLength(1);
  });

  it("skips accounts that switched a category's emails off, only for that category", async () => {
    await put({ preferences: { "round-invites": { emails: false } } });
    const emails = ["user-1@example.com", "user-2@example.com", "stranger@example.com"];
    expect(await filterEmailsForKind(db, emails, "round-invite")).toEqual(["user-2@example.com", "stranger@example.com"]);
    expect(await filterEmailsForKind(db, emails, "file-invite")).toEqual(emails);
    expect(await filterEmailsForKind(db, emails, "campaign")).toEqual(emails);
    expect(await canEmailKind(db, "USER-1@example.com", "round-invite")).toBe(false);
    expect(await canEmailKind(db, "user-1@example.com", "file-invite")).toBe(true);
  });

  it("stops every category once the address is unsubscribed, and unknown kinds still honor it", async () => {
    await unsubscribeEmail(db, "user-2@example.com", "settings");
    expect(await canEmailKind(db, "user-2@example.com", "file-invite")).toBe(false);
    expect(await canEmailKind(db, "user-2@example.com", "unlisted-kind")).toBe(false);
    expect(await canEmailKind(db, "user-1@example.com", "unlisted-kind")).toBe(true);
  });
});
