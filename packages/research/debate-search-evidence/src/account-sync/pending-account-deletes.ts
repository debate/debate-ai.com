/**
 * @fileoverview Ids deleted in this browser that the account hasn't confirmed
 * removing yet, kept in `localStorage` so they outlive the tab.
 *
 * A local-first history merges its account copy back in on each page load. If a
 * delete never reached the account (offline, a 5xx, an expired login, or made
 * before the merge had said whether anyone is signed in), that merge would adopt
 * the item back and undo the delete. The merge reads this list first, leaves
 * those ids out and sends their deletes again.
 *
 * Same idea as `debate-practice-drills`' `state/pendingWordCountDeletes.ts`,
 * with the storage key as a parameter. Every call reads and writes storage, so
 * tabs share one list; when storage can't be used it falls back to memory for
 * this page load. Each key is sync bookkeeping, classified as device-local in
 * the `storage-key-coverage` guard.
 *
 * An id can carry the time it was deleted, so a merge can tell a record saved
 * again since (on another device) from the one deleted here. An id without a
 * time is stored as a bare string, one with a time as `{ id, deletedAt }`.
 *
 * An id can also carry the account it was deleted from (`accountId`). Two people
 * sharing a browser can each have a record under one id, so the same id may be
 * listed once per account.
 *
 * @module account-sync/pending-account-deletes
 */

/** Most ids kept; past this the oldest are dropped, so a long-offline browser can't grow the entry without bound. */
export const MAX_PENDING_ACCOUNT_DELETES = 500

/** One delete the account hasn't confirmed. */
export interface PendingAccountDelete {
  id: string
  /** Epoch ms it was deleted, if that was recorded. */
  deletedAt?: number
  /** The account it was deleted from, if that was known. */
  accountId?: string
}

export interface PendingAccountDeletes {
  has(id: string): boolean
  /**
   * Records `ids`, with the epoch-ms time they were deleted when the caller compares it on the next
   * merge, and the account they were deleted from when it is known.
   */
  add(ids: readonly string[], deletedAt?: number, accountId?: string): void
  /** Forgets `id`: for every account, or only as listed for `accountId` (`null`: listed without an account). */
  delete(id: string, accountId?: string | null): void
  /** Every pending id, oldest first. */
  values(): string[]
  /** Every pending delete, oldest first. */
  entries(): PendingAccountDelete[]
}

/** Pending deletes, oldest first, by {@link entryKey}. */
type PendingEntries = Map<string, PendingAccountDelete>

function entryKey({ id, accountId }: PendingAccountDelete): string {
  return JSON.stringify([accountId ?? null, id])
}

function parseEntries(raw: string | null): PendingEntries {
  const entries: PendingEntries = new Map()
  if (!raw) return entries
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return entries
    for (const item of value as unknown[]) {
      const { id, deletedAt, accountId } = (typeof item === "string" ? { id: item } : (item ?? {})) as Record<
        keyof PendingAccountDelete,
        unknown
      >
      if (typeof id !== "string" || id.trim() === "") continue
      const entry: PendingAccountDelete = { id }
      if (typeof deletedAt === "number") entry.deletedAt = deletedAt
      if (typeof accountId === "string" && accountId) entry.accountId = accountId
      entries.set(entryKey(entry), entry)
    }
  } catch {
    // Not JSON: nothing usable is pending.
  }
  return entries
}

function serializeEntries(entries: PendingEntries): string {
  return JSON.stringify(
    [...entries.values()].map((entry) =>
      entry.deletedAt === undefined && entry.accountId === undefined ? entry.id : entry,
    ),
  )
}

/** Creates the pending-delete list stored under `storageKey`. */
export function createPendingAccountDeletes(storageKey: string): PendingAccountDeletes {
  let memory: PendingEntries = new Map()
  // Set once a write fails: storage then holds a stale list, so memory wins for the rest of this page load.
  let memoryOnly = false

  const read = (): PendingEntries => {
    if (memoryOnly) return memory
    try {
      memory = parseEntries(window.localStorage.getItem(storageKey))
    } catch {
      // Storage is blocked: keep the memory copy.
    }
    return memory
  }

  const write = (entries: PendingEntries): void => {
    memory = new Map([...entries].slice(-MAX_PENDING_ACCOUNT_DELETES))
    try {
      if (memory.size === 0) window.localStorage.removeItem(storageKey)
      else window.localStorage.setItem(storageKey, serializeEntries(memory))
    } catch {
      memoryOnly = true
    }
  }

  return {
    has: (id) => [...read().values()].some((entry) => entry.id === id),
    add: (ids, deletedAt, accountId) => {
      if (ids.length === 0) return
      const entries = new Map(read())
      for (const id of ids) {
        const entry: PendingAccountDelete = { id }
        if (accountId) entry.accountId = accountId
        const time = deletedAt ?? entries.get(entryKey(entry))?.deletedAt
        if (time !== undefined) entry.deletedAt = time
        entries.set(entryKey(entry), entry)
      }
      write(entries)
    },
    delete: (id, accountId) => {
      const entries = read()
      const kept = [...entries].filter(
        ([, entry]) => entry.id !== id || (accountId !== undefined && (entry.accountId ?? null) !== accountId),
      )
      if (kept.length < entries.size) write(new Map(kept))
    },
    values: () => [...new Set([...read().values()].map((entry) => entry.id))],
    entries: () => [...read().values()],
  }
}
