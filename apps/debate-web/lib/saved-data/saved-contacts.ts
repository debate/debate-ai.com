/**
 * @fileoverview The caller's Contacts (`/contacts`) in their account
 * downloads: accepted contacts and pending requests (`contacts`), the accounts
 * they blocked (`user_blocks`) and the contact groups they own
 * (`contact_groups` / `contact_group_members`).
 *
 * Every one of those rows is linked to the account, yet none was in any
 * download. **Download everything** carries them under the top-level
 * `contacts` key (`{ contacts, requests, blocked, groups }`), and the Contacts
 * header **Download** (`?export=contacts`, `TOOL_EXPORT_MODES` in
 * `debate-webview`) downloads them on their own.
 *
 * What of the other account goes in the file: exactly what the Contacts page
 * already shows the caller (`ContactsPanel` lists each account's name and
 * email). Account ids, profile pictures and online status are never written.
 * Blocks other people made against the caller are not theirs and are left out,
 * as are direct messages and, while an organization is active, the teammates
 * the page lists in place of contacts (organization membership, not contact
 * rows).
 *
 * Read-only: **Restore from export…** never writes contacts back (a contact
 * takes the other account's acceptance), so it reports them as staying in the
 * file. The tables ship as a D1 migration, so each read answers "nothing
 * saved" when its table doesn't exist yet rather than failing the export.
 *
 * Kept free of imports from the other `saved-data` modules so they can import
 * it without a cycle.
 */

import { and, asc, eq, inArray, ne, or } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { contactGroupMembers, contactGroups, contacts, user, userBlocks } from "@/lib/database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** The key contacts use in Export all and in their own download. */
export const CONTACTS_KEY = "contacts";

/** Group ids per member query, well under D1's bound-parameter limit. */
const GROUP_ID_CHUNK = 50;

/** Another account as the Contacts page shows it: never its id, picture or presence. */
export interface ContactPersonExport {
  name: string;
  email: string;
}

/** An accepted contact. `startedBy` says who sent the request. */
export interface ContactExport extends ContactPersonExport {
  startedBy: "you" | "them";
  /** When the request was sent. */
  requestedAt: string | null;
  /** When it was accepted (the row's last update). */
  since: string | null;
}

/** A request still waiting for an answer; `incoming` was sent to the caller. */
export interface ContactRequestExport extends ContactPersonExport {
  direction: "incoming" | "outgoing";
  sentAt: string | null;
}

/** An account the caller blocked. */
export interface BlockedAccountExport extends ContactPersonExport {
  blockedAt: string | null;
}

/** A contact group the caller owns, with its members. */
export interface ContactGroupExport {
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  members: Array<ContactPersonExport & { addedAt: string | null }>;
}

export interface ContactsExport {
  contacts: ContactExport[];
  requests: ContactRequestExport[];
  blocked: BlockedAccountExport[];
  groups: ContactGroupExport[];
}

/** Whether `error` says a contacts table hasn't been created on this database yet. */
export function isMissingContactsTable(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && /no such table:?\s*"?(contacts|user_blocks|contact_groups|contact_group_members)\b/i.test(message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function orEmpty<T>(read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isMissingContactsTable(error)) return empty;
    throw error;
  }
}

const iso = (value: unknown): string | null => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);

const person = (row: { name: string; email: string }): ContactPersonExport => ({ name: row.name, email: row.email });

/** Keeps the first `max` rows of a list read with `limit(max + 1)`, saying whether more were left out. */
function capped<T>(rows: T[], max: number): { rows: T[]; truncated: boolean } {
  return rows.length > max ? { rows: rows.slice(0, max), truncated: true } : { rows, truncated: false };
}

/** The caller's contact rows with `status` (accepted or pending), the other account joined, oldest first. */
async function readPairs(db: AccountDB, userId: string, accepted: boolean, max: number) {
  return orEmpty(
    () =>
      db
        .select({
          id: contacts.id,
          requesterId: contacts.requesterId,
          createdAt: contacts.createdAt,
          updatedAt: contacts.updatedAt,
          name: user.name,
          email: user.email,
        })
        .from(contacts)
        .innerJoin(
          user,
          or(
            and(eq(contacts.requesterId, userId), eq(user.id, contacts.addresseeId)),
            and(eq(contacts.addresseeId, userId), eq(user.id, contacts.requesterId)),
          ),
        )
        .where(
          and(
            or(eq(contacts.requesterId, userId), eq(contacts.addresseeId, userId)),
            accepted ? eq(contacts.status, "accepted") : ne(contacts.status, "accepted"),
          ),
        )
        .orderBy(asc(contacts.createdAt), asc(contacts.id))
        .limit(max + 1),
    [] as Array<{ id: number; requesterId: string; createdAt: Date; updatedAt: Date; name: string; email: string }>,
  );
}

/**
 * The caller's contacts, requests, blocks and groups, each oldest first (then
 * by id) and holding at most `max` entries; `truncated` says whether any part
 * left entries out. Only rows the caller is in (or owns) are read.
 */
export async function exportOwnContactRows(db: AccountDB, userId: string, max: number): Promise<{ contacts: ContactsExport; truncated: boolean }> {
  const accepted = capped(await readPairs(db, userId, true, max), max);
  const pending = capped(await readPairs(db, userId, false, max), max);

  const blockedRows = capped(
    await orEmpty(
      () =>
        db
          .select({ createdAt: userBlocks.createdAt, name: user.name, email: user.email })
          .from(userBlocks)
          .innerJoin(user, eq(user.id, userBlocks.blockedId))
          .where(eq(userBlocks.blockerId, userId))
          .orderBy(asc(userBlocks.createdAt), asc(userBlocks.id))
          .limit(max + 1),
      [] as Array<{ createdAt: Date; name: string; email: string }>,
    ),
    max,
  );

  const groupRows = capped(
    await orEmpty(
      () =>
        db
          .select({ id: contactGroups.id, name: contactGroups.name, createdAt: contactGroups.createdAt, updatedAt: contactGroups.updatedAt })
          .from(contactGroups)
          .where(eq(contactGroups.ownerId, userId))
          .orderBy(asc(contactGroups.createdAt), asc(contactGroups.id))
          .limit(max + 1),
      [] as Array<{ id: number; name: string; createdAt: Date; updatedAt: Date }>,
    ),
    max,
  );

  const membersByGroup = new Map<number, ContactGroupExport["members"]>();
  const groupIds = groupRows.rows.map((g) => g.id);
  for (let i = 0; i < groupIds.length; i += GROUP_ID_CHUNK) {
    const chunk = groupIds.slice(i, i + GROUP_ID_CHUNK);
    const memberRows = await orEmpty(
      () =>
        db
          .select({ groupId: contactGroupMembers.groupId, createdAt: contactGroupMembers.createdAt, name: user.name, email: user.email })
          .from(contactGroupMembers)
          .innerJoin(user, eq(user.id, contactGroupMembers.userId))
          .where(inArray(contactGroupMembers.groupId, chunk))
          .orderBy(asc(contactGroupMembers.createdAt), asc(user.name)),
      [] as Array<{ groupId: number; createdAt: Date; name: string; email: string }>,
    );
    for (const row of memberRows) {
      const list = membersByGroup.get(row.groupId) ?? [];
      list.push({ ...person(row), addedAt: iso(row.createdAt) });
      membersByGroup.set(row.groupId, list);
    }
  }

  return {
    contacts: {
      contacts: accepted.rows.map((r) => ({
        ...person(r),
        startedBy: r.requesterId === userId ? "you" : "them",
        requestedAt: iso(r.createdAt),
        since: iso(r.updatedAt) ?? iso(r.createdAt),
      })),
      requests: pending.rows.map((r) => ({ ...person(r), direction: r.requesterId === userId ? "outgoing" : "incoming", sentAt: iso(r.createdAt) })),
      blocked: blockedRows.rows.map((r) => ({ ...person(r), blockedAt: iso(r.createdAt) })),
      groups: groupRows.rows.map((g) => ({
        name: g.name,
        createdAt: iso(g.createdAt),
        updatedAt: iso(g.updatedAt),
        members: membersByGroup.get(g.id) ?? [],
      })),
    },
    truncated: accepted.truncated || pending.truncated || blockedRows.truncated || groupRows.truncated,
  };
}

/** Whether an exported `contacts` value holds anything (used by Restore to explain a contacts-only file). */
export function hasContactData(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return ["contacts", "requests", "blocked", "groups"].some((part) => {
    const list = (value as Record<string, unknown>)[part];
    return Array.isArray(list) && list.length > 0;
  });
}

/**
 * The caller's contacts as one download for the Contacts header
 * (`?export=contacts`): `{ exportedAt, contacts: { contacts, requests,
 * blocked, groups }, truncated, limitPerKind }`, the same `contacts` part
 * **Download everything** writes. Someone with no contacts still gets a file
 * (empty lists).
 */
export async function exportOwnContacts(db: AccountDB, userId: string, now: Date, max: number): Promise<{ filename: string; body: string }> {
  const { contacts: part, truncated } = await exportOwnContactRows(db, userId, max);
  const file = { exportedAt: now.toISOString(), [CONTACTS_KEY]: part, truncated: truncated ? [CONTACTS_KEY] : [], limitPerKind: max };
  return { filename: `debate-ai-contacts-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}
