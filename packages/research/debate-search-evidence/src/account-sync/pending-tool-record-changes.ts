/**
 * @fileoverview Which synced tool records this browser changed or deleted that
 * the account hasn't confirmed yet, kept in `localStorage` so they outlive the
 * tab.
 *
 * The auto-sync watcher's snapshots live in memory, so on their own a save that
 * failed (offline, a 5xx, an expired login) or never went out (the tab closed
 * first) is forgotten on the next page load. The account merge there takes the
 * account's copy of any record both sides hold and adopts any record only the
 * account holds, which reverts the edit and brings the deleted record back.
 * The merge reads this list first, keeps this browser's side of those records
 * and sends them again.
 *
 * Only ids are kept; the records stay in the tool's own store. The list belongs
 * to one account, like `synced-id-baseline.ts`: another account signing in on
 * the same browser never sends or deletes anything because of it. With no known
 * account, nothing is recorded.
 *
 * Never throws: unreadable or full storage reads as "nothing pending", which is
 * the plain merge.
 *
 * @module account-sync/pending-tool-record-changes
 */

/** Where the list is kept. Sync bookkeeping, so it is not itself synced. */
export const PENDING_TOOL_RECORD_CHANGES_KEY = "toolRecordPendingChanges";

/** Most saves, and most deletes, kept per collection; past this the oldest are dropped. */
export const MAX_PENDING_TOOL_RECORD_CHANGES = 1_000;

/** One collection's unconfirmed changes. An id is in at most one of the two. */
export interface PendingToolRecordChanges {
  /** Records created or edited here. */
  saves: Set<string>;
  /** Records deleted here. */
  deletes: Set<string>;
}

interface StoredCollection {
  saves?: string[];
  deletes?: string[];
}

interface StoredChanges {
  accountId: string;
  collections: Record<string, StoredCollection>;
}

let currentAccountId: string | null = null;

/**
 * Names the signed-in account whose changes are being recorded, or `null` when
 * there is none. The stored list is left alone either way, so signing back in
 * to the same account picks it up again.
 */
export function setPendingToolRecordAccount(accountId: string | null): void {
  currentAccountId = accountId || null;
}

function readStored(): StoredChanges | null {
  if (!currentAccountId || typeof localStorage === "undefined") return null;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PENDING_TOOL_RECORD_CHANGES_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const { accountId, collections } = parsed as Partial<StoredChanges>;
    if (accountId !== currentAccountId) return null;
    if (!collections || typeof collections !== "object" || Array.isArray(collections)) return null;
    return { accountId, collections };
  } catch {
    return null;
  }
}

function idSet(value: unknown): Set<string> {
  return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
}

function changesIn(stored: StoredChanges | null, collectionKey: string): PendingToolRecordChanges {
  const entry = stored?.collections[collectionKey];
  return { saves: idSet(entry?.saves), deletes: idSet(entry?.deletes) };
}

/** The current account's unconfirmed changes for one collection. */
export function readPendingToolRecordChanges(collectionKey: string): PendingToolRecordChanges {
  return changesIn(readStored(), collectionKey);
}

/** What {@link updatePendingToolRecordChanges} applies, `settled` first. */
export interface PendingToolRecordUpdate {
  /** Ids with nothing left to send. */
  settled?: Iterable<string>;
  saved?: Iterable<string>;
  deleted?: Iterable<string>;
}

/**
 * Updates one collection's list. Re-reads storage first, so the shell document
 * and its dock frames share one list, and writes only when something changed.
 */
export function updatePendingToolRecordChanges(
  collectionKey: string,
  { settled = [], saved = [], deleted = [] }: PendingToolRecordUpdate,
): void {
  if (!currentAccountId || typeof localStorage === "undefined") return;
  const stored = readStored();
  const { saves, deletes } = changesIn(stored, collectionKey);
  let changed = false;
  for (const id of settled) {
    if (saves.delete(id)) changed = true;
    if (deletes.delete(id)) changed = true;
  }
  const move = (id: string, from: Set<string>, to: Set<string>) => {
    if (from.delete(id)) changed = true;
    if (to.has(id)) return;
    to.add(id);
    changed = true;
  };
  for (const id of saved) move(id, deletes, saves);
  for (const id of deleted) move(id, saves, deletes);
  if (!changed) return;

  const collections = { ...stored?.collections };
  if (saves.size === 0 && deletes.size === 0) {
    delete collections[collectionKey];
  } else {
    collections[collectionKey] = {
      saves: [...saves].slice(-MAX_PENDING_TOOL_RECORD_CHANGES),
      deletes: [...deletes].slice(-MAX_PENDING_TOOL_RECORD_CHANGES),
    };
  }
  try {
    if (Object.keys(collections).length === 0) localStorage.removeItem(PENDING_TOOL_RECORD_CHANGES_KEY);
    else {
      localStorage.setItem(
        PENDING_TOOL_RECORD_CHANGES_KEY,
        JSON.stringify({ accountId: currentAccountId, collections } satisfies StoredChanges),
      );
    }
  } catch {
    // Quota or a locked-down browser: this tab still retries from its snapshots.
  }
}
