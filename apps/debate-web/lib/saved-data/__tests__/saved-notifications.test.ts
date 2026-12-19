/**
 * @fileoverview Account notifications in the account downloads
 * (`saved-notifications.ts`): the caller's rows against in-memory SQLite,
 * owner scoping, the cap across pages, the missing-table fallback, Export
 * all's `notifications` list and how Restore treats it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { notifications, user } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import { NOTIFICATIONS_KEY, exportOwnNotificationRows, exportOwnNotifications, isMissingNotificationsTable } from "../saved-notifications";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

const notice = (id: number, userId: string, minutesAgo: number, extra: Partial<typeof notifications.$inferInsert> = {}) => ({
  id,
  userId,
  type: "round_invite",
  title: `Invite ${id}`,
  createdAt: at(minutesAgo),
  ...extra,
});

describe("exportOwnNotificationRows", () => {
  it("exports only the caller's notifications, oldest first, without user_id", async () => {
    const db = await freshDb();
    await db.insert(notifications).values([
      notice(2, "a", 10, { type: "forum_reply", body: "Someone replied", link: "/forums/t/1", readAt: at(5) }),
      notice(1, "a", 60, { link: "/debate/abc" }),
      notice(3, "b", 30, { title: "Their secret invite" }),
    ]);

    const { rows, truncated } = await exportOwnNotificationRows(db, "a", 100);
    expect(truncated).toBe(false);
    expect(rows).toEqual([
      { id: 1, type: "round_invite", title: "Invite 1", body: null, link: "/debate/abc", createdAt: at(60).toISOString(), readAt: null },
      { id: 2, type: "forum_reply", title: "Invite 2", body: "Someone replied", link: "/forums/t/1", createdAt: at(10).toISOString(), readAt: at(5).toISOString() },
    ]);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("Their secret invite");
    expect(text).not.toContain("userId");
  });

  it("answers an empty list for someone with no notifications", async () => {
    const db = await freshDb();
    expect(await exportOwnNotificationRows(db, "a", 100)).toEqual({ rows: [], truncated: false });
  });

  it("stops at the cap and says more were left out; an exact fit isn't cut off", async () => {
    const db = await freshDb();
    await db.insert(notifications).values(Array.from({ length: 5 }, (_, i) => notice(i + 1, "a", 100 - i)));
    const capped = await exportOwnNotificationRows(db, "a", 3);
    expect(capped.truncated).toBe(true);
    expect(capped.rows.map((r) => r.id)).toEqual([1, 2, 3]);
    const exact = await exportOwnNotificationRows(db, "a", 5);
    expect(exact.truncated).toBe(false);
    expect(exact.rows).toHaveLength(5);
  });

  it("orders notifications sent in the same second by id", async () => {
    const db = await freshDb();
    await db.insert(notifications).values([notice(9, "a", 5), notice(4, "a", 5), notice(7, "a", 5)]);
    const { rows } = await exportOwnNotificationRows(db, "a", 10);
    expect(rows.map((r) => r.id)).toEqual([4, 7, 9]);
  });

  it("answers nothing saved when the table doesn't exist yet, and rethrows other errors", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE notifications`);
    expect(await exportOwnNotificationRows(db, "a", 10)).toEqual({ rows: [], truncated: false });
    expect(isMissingNotificationsTable(new Error("x", { cause: new Error("SQLITE_ERROR: no such table: notifications") }))).toBe(true);
    expect(isMissingNotificationsTable(new Error("no such table: notifications_archive"))).toBe(false);
    expect(isMissingNotificationsTable(new Error("no such table: topic_notes"))).toBe(false);
    expect(isMissingNotificationsTable("no such table: notifications")).toBe(false);
    const broken = { select: () => { throw new Error("disk I/O error"); } } as unknown as Parameters<typeof exportOwnNotificationRows>[0];
    await expect(exportOwnNotificationRows(broken, "a", 10)).rejects.toThrow("disk I/O error");
  });
});

describe("exportOwnNotifications", () => {
  it("is one file with the notifications list, a cut-off flag and the cap", async () => {
    const db = await freshDb();
    await db.insert(notifications).values([notice(1, "a", 2), notice(2, "a", 1)]);
    const file = await exportOwnNotifications(db, "a", NOW, 1);
    expect(file.filename).toBe("debate-ai-notifications-2026-12-12.json");
    const body = JSON.parse(file.body);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body[NOTIFICATIONS_KEY].map((n: { id: number }) => n.id)).toEqual([1]);
    expect(body.truncated).toEqual([NOTIFICATIONS_KEY]);
    expect(body.limitPerKind).toBe(1);
  });
});

describe("Export all and Restore", () => {
  it("Download everything carries the caller's notifications and flags a cut-off list", async () => {
    const db = await freshDb();
    await db.insert(notifications).values([notice(1, "a", 2), notice(2, "a", 1), notice(3, "b", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 1)).body);
    expect(archive.notifications.map((n: { id: number }) => n.id)).toEqual([1]);
    expect(archive.truncated).toContain(NOTIFICATIONS_KEY);

    const roomy = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(roomy.notifications.map((n: { id: number }) => n.id)).toEqual([1, 2]);
    expect(roomy.truncated).not.toContain(NOTIFICATIONS_KEY);
  });

  it("Restore says a notifications-only file stays in the file instead of nothing to restore", () => {
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), notifications: [{ id: 1, title: "x" }] })).toEqual({
      ok: false,
      error: "Notifications can't be restored; they stay in the file.",
    });
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), notifications: [] })).toEqual({ ok: false, error: "This export file has nothing to restore." });
  });
});
