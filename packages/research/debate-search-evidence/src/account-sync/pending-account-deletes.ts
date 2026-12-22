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
 * @module account-sync/pending-account-deletes
 */

/** Most ids kept; past this the oldest are dropped, so a long-offline browser can't grow the entry without bound. */
export const MAX_PENDING_ACCOUNT_DELETES = 500

export interface PendingAccountDeletes {
  has(id: string): boolean
  add(ids: readonly string[]): void
  delete(id: string): void
  /** Every pending id, oldest first. */
  values(): string[]
}

function parseIds(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return [...new Set(value.filter((id): id is string => typeof id === "string" && id.trim() !== ""))]
  } catch {
    return []
  }
}

/** Creates the pending-delete list stored under `storageKey`. */
export function createPendingAccountDeletes(storageKey: string): PendingAccountDeletes {
  let memory: string[] = []
  // Set once a write fails: storage then holds a stale list, so memory wins for the rest of this page load.
  let memoryOnly = false

  const read = (): string[] => {
    if (memoryOnly) return memory
    try {
      memory = parseIds(window.localStorage.getItem(storageKey))
    } catch {
      // Storage is blocked: keep the memory copy.
    }
    return memory
  }

  const write = (ids: string[]): void => {
    memory = ids.slice(-MAX_PENDING_ACCOUNT_DELETES)
    try {
      if (memory.length === 0) window.localStorage.removeItem(storageKey)
      else window.localStorage.setItem(storageKey, JSON.stringify(memory))
    } catch {
      memoryOnly = true
    }
  }

  return {
    has: (id) => read().includes(id),
    add: (ids) => {
      if (ids.length > 0) write([...new Set([...read(), ...ids])])
    },
    delete: (id) => {
      const ids = read()
      if (ids.includes(id)) write(ids.filter((other) => other !== id))
    },
    values: () => [...read()],
  }
}
