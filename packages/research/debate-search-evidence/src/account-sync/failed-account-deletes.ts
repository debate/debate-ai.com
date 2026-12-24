/**
 * @fileoverview Ids whose latest account `DELETE` failed, for a "couldn't be
 * deleted from your account" notice with a retry.
 *
 * The companion of `pending-account-deletes.ts`: that list is persisted and
 * decides what the next account merge sends again; this one is only what the
 * page currently reports. Create it at module level, so leaving the page and
 * coming back in one page load still shows the failure (the merge that would
 * send the delete again runs once per page load). `subscribe` and `count` fit
 * `useSyncExternalStore`.
 *
 * @module account-sync/failed-account-deletes
 */

export interface FailedAccountDeletes {
  /** Reports `id`; reporting it twice counts once. */
  add(id: string): void
  /** Stops reporting `id`. */
  delete(id: string): void
  /** Stops reporting everything and returns the ids that were reported, oldest first. */
  clear(): string[]
  count(): number
  /** Calls `listener` after every change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void
}

/** Creates an empty failed-delete list. */
export function createFailedAccountDeletes(): FailedAccountDeletes {
  const ids = new Set<string>()
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of listeners) listener()
  }

  return {
    add: (id) => {
      if (ids.has(id)) return
      ids.add(id)
      notify()
    },
    delete: (id) => {
      if (ids.delete(id)) notify()
    },
    clear: () => {
      const cleared = [...ids]
      ids.clear()
      if (cleared.length > 0) notify()
      return cleared
    },
    count: () => ids.size,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
