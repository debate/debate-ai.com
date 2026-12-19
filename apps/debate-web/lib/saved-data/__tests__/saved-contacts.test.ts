/**
 * @fileoverview Contacts in the account downloads (`saved-contacts.ts`): the
 * caller's contacts, requests, blocks and groups against in-memory SQLite,
 * owner scoping, what of another account is written, the cap, the
 * missing-table fallback, Export all's `contacts` part and how Restore treats
 * it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { contactGroupMembers, contactGroups, contacts, user, userBlocks } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import { CONTACTS_KEY, exportOwnContactRows, exportOwnContacts, hasContactData, isMissingContactsTable } from "../saved-contacts";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(Math.floor((NOW.getTime() - minutesAgo * 60_000) / 1000) * 1000);
const iso = (minutesAgo: number) => at(minutesAgo).toISOString();

async function freshDb(ids = ["me", "ann", "bob", "cat", "dan", "eve"]) {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  await db.insert(user).values(
    ids.map((id) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)}`, email: `${id}@example.com`, image: `https://img/${id}.png`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") })),
  );
  return db;
}

const pair = (requesterId: string, addresseeId: string, status: string, createdMinutesAgo: number, updatedMinutesAgo = createdMinutesAgo) => ({
  requesterId,
  addresseeId,
  status,
  createdAt: at(createdMinutesAgo),
  updatedAt: at(updatedMinutesAgo),
});

describe("exportOwnContactRows", () => {
  it("exports the caller's contacts, requests, blocks and groups by name and email only", async () => {
    const db = await freshDb();
    await db.insert(contacts).values([
      pair("ann", "me", "accepted", 90, 80),
      pair("me", "bob", "accepted", 60, 50),
      pair("cat", "me", "pending", 40),
      pair("me", "dan", "pending", 30),
      pair("ann", "bob", "accepted", 20),
    ]);
    await db.insert(userBlocks).values([
      { blockerId: "me", blockedId: "eve", createdAt: at(10) },
      { blockerId: "eve", blockedId: "me", createdAt: at(9) },
    ]);
    const [team] = await db.insert(contactGroups).values({ ownerId: "me", name: "Partners", createdAt: at(15), updatedAt: at(5) }).returning();
    const [theirs] = await db.insert(contactGroups).values({ ownerId: "ann", name: "Ann's secret group", createdAt: at(15), updatedAt: at(15) }).returning();
    await db.insert(contactGroupMembers).values([
      { groupId: team!.id, userId: "bob", createdAt: at(5) },
      { groupId: team!.id, userId: "ann", createdAt: at(6) },
      { groupId: theirs!.id, userId: "bob", createdAt: at(5) },
    ]);

    const { contacts: part, truncated } = await exportOwnContactRows(db, "me", 100);
    expect(truncated).toBe(false);
    expect(part).toEqual({
      contacts: [
        { name: "Ann", email: "ann@example.com", startedBy: "them", requestedAt: iso(90), since: iso(80) },
        { name: "Bob", email: "bob@example.com", startedBy: "you", requestedAt: iso(60), since: iso(50) },
      ],
      requests: [
        { name: "Cat", email: "cat@example.com", direction: "incoming", sentAt: iso(40) },
        { name: "Dan", email: "dan@example.com", direction: "outgoing", sentAt: iso(30) },
      ],
      blocked: [{ name: "Eve", email: "eve@example.com", blockedAt: iso(10) }],
      groups: [
        {
          name: "Partners",
          createdAt: iso(15),
          updatedAt: iso(5),
          members: [
            { name: "Ann", email: "ann@example.com", addedAt: iso(6) },
            { name: "Bob", email: "bob@example.com", addedAt: iso(5) },
          ],
        },
      ],
    });
    const text = JSON.stringify(part);
    expect(text).not.toContain("Ann's secret group");
    expect(text).not.toContain("https://img/");
    expect(text).not.toMatch(/"(me|ann|bob|cat|dan|eve)"/);
    expect(text).not.toContain("Id");
  });

  it("answers empty lists for someone with no contacts", async () => {
    const db = await freshDb();
    expect(await exportOwnContactRows(db, "me", 100)).toEqual({ contacts: { contacts: [], requests: [], blocked: [], groups: [] }, truncated: false });
  });

  it("caps each part and says more were left out; an exact fit isn't cut off", async () => {
    const db = await freshDb();
    await db.insert(contacts).values([pair("me", "ann", "accepted", 50), pair("me", "bob", "accepted", 40), pair("cat", "me", "accepted", 30)]);
    const cut = await exportOwnContactRows(db, "me", 2);
    expect(cut.truncated).toBe(true);
    expect(cut.contacts.contacts.map((c) => c.name)).toEqual(["Ann", "Bob"]);
    const exact = await exportOwnContactRows(db, "me", 3);
    expect(exact.truncated).toBe(false);
    expect(exact.contacts.contacts).toHaveLength(3);

    await db.insert(userBlocks).values([{ blockerId: "me", blockedId: "dan" }, { blockerId: "me", blockedId: "eve" }]);
    const blocks = await exportOwnContactRows(db, "me", 3);
    expect(blocks.truncated).toBe(false);
    expect((await exportOwnContactRows(db, "me", 1)).contacts.blocked).toHaveLength(1);
  });

  it("answers nothing saved when the tables don't exist yet, and rethrows other errors", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE contact_group_members`);
    await db.run(sql`DROP TABLE contact_groups`);
    await db.run(sql`DROP TABLE user_blocks`);
    await db.run(sql`DROP TABLE contacts`);
    expect(await exportOwnContactRows(db, "me", 10)).toEqual({ contacts: { contacts: [], requests: [], blocked: [], groups: [] }, truncated: false });
    expect(isMissingContactsTable(new Error("x", { cause: new Error("SQLITE_ERROR: no such table: user_blocks") }))).toBe(true);
    expect(isMissingContactsTable(new Error('no such table: "contact_groups"'))).toBe(true);
    expect(isMissingContactsTable(new Error("no such table: contacts_archive"))).toBe(false);
    expect(isMissingContactsTable(new Error("no such table: notifications"))).toBe(false);
    expect(isMissingContactsTable("no such table: contacts")).toBe(false);
    const broken = { select: () => { throw new Error("disk I/O error"); } } as unknown as Parameters<typeof exportOwnContactRows>[0];
    await expect(exportOwnContactRows(broken, "me", 10)).rejects.toThrow("disk I/O error");
  });
});

describe("exportOwnContacts", () => {
  it("is one file with the contacts part, a cut-off flag and the cap", async () => {
    const db = await freshDb();
    await db.insert(contacts).values([pair("me", "ann", "accepted", 2), pair("me", "bob", "accepted", 1)]);
    const file = await exportOwnContacts(db, "me", NOW, 1);
    expect(file.filename).toBe("debate-ai-contacts-2026-12-13.json");
    const body = JSON.parse(file.body);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body[CONTACTS_KEY].contacts.map((c: { name: string }) => c.name)).toEqual(["Ann"]);
    expect(body.truncated).toEqual([CONTACTS_KEY]);
    expect(body.limitPerKind).toBe(1);
  });
});

describe("Export all and Restore", () => {
  it("Download everything carries the caller's contacts and flags a cut-off part", async () => {
    const db = await freshDb();
    await db.insert(contacts).values([pair("me", "ann", "accepted", 2), pair("bob", "me", "accepted", 1), pair("cat", "dan", "accepted", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "me", NOW, 1)).body);
    expect(archive.contacts.contacts.map((c: { name: string }) => c.name)).toEqual(["Ann"]);
    expect(archive.truncated).toContain(CONTACTS_KEY);

    const roomy = JSON.parse((await exportAllOwnSavedData(db, "me", NOW)).body);
    expect(roomy.contacts.contacts.map((c: { name: string }) => c.name)).toEqual(["Ann", "Bob"]);
    expect(roomy.truncated).not.toContain(CONTACTS_KEY);
  });

  it("Restore says a contacts-only file stays in the file instead of nothing to restore", () => {
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), contacts: { contacts: [], requests: [], blocked: [{ name: "Eve" }], groups: [] } })).toEqual({
      ok: false,
      error: "Contacts can't be restored; send the requests again from Contacts. They stay in the file.",
    });
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), contacts: { contacts: [], requests: [], blocked: [], groups: [] } })).toEqual({
      ok: false,
      error: "This export file has nothing to restore.",
    });
  });

  it("hasContactData reads only a contacts object with something in it", () => {
    expect(hasContactData(undefined)).toBe(false);
    expect(hasContactData([])).toBe(false);
    expect(hasContactData({ contacts: "x" })).toBe(false);
    expect(hasContactData({ groups: [{ name: "g" }] })).toBe(true);
  });
});
