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
 * @module account-sync/pending-account-deletes
 */

/** Most ids kept; past this the oldest are dropped, so a long-offline browser can't grow the entry without bound. */
export const MAX_PENDING_ACCOUNT_DELETES = 500

export interface PendingAccountDeletes {
  has(id: string): boolean
  /** Records `ids`, with the epoch-ms time they were deleted when the caller compares it on the next merge. */
  add(ids: readonly string[], deletedAt?: number): void
  delete(id: string): void
  /** Every pending id, oldest first. */
  values(): string[]
  /** When `id` was deleted, if that was recorded. */
  deletedAt(id: string): number | undefined
}

/** Pending ids, oldest first, with their deletion time when known. */
type PendingEntries = Map<string, number | undefined>

function parseEntries(raw: string | null): PendingEntries {
  const entries: PendingEntries = new Map()
  if (!raw) return entries
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return entries
    for (const item of value as unknown[]) {
      const { id, deletedAt } =
        typeof item === "string"
          ? { id: item, deletedAt: undefined }
          : ((item ?? {}) as { id?: unknown; deletedAt?: unknown })
      if (typeof id !== "string" || id.trim() === "") continue
      entries.set(id, typeof deletedAt === "number" ? deletedAt : undefined)
    }
  } catch {
    // Not JSON: nothing usable is pending.
  }
  return entries
}

function serializeEntries(entries: PendingEntries): string {
  return JSON.stringify([...entries].map(([id, deletedAt]) => (deletedAt === undefined ? id : { id, deletedAt })))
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
    has: (id) => read().has(id),
    add: (ids, deletedAt) => {
      if (ids.length === 0) return
      const entries = new Map(read())
      for (const id of ids) entries.set(id, deletedAt ?? entries.get(id))
      write(entries)
    },
    delete: (id) => {
      const entries = new Map(read())
      if (entries.delete(id)) write(entries)
    },
    values: () => [...read().keys()],
    deletedAt: (id) => read().get(id),
  }
}
