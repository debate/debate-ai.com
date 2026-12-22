/**
 * @fileoverview Sends a local-first history's deletes to the account, and
 * keeps the ones it hasn't confirmed (`pending-account-deletes.ts`) for the
 * next page load.
 *
 * A history hook reports what its once-per-page-load account fetch found:
 * `markSignedOut()`, or `applyToMerge()` with the account's records. Until
 * then a delete is only recorded, and the merge sends it. A fetch that failed
 * reports nothing, so deletes stay recorded for the next page load.
 *
 * @module account-sync/account-delete-queue
 */

import { createPendingAccountDeletes } from "./pending-account-deletes"

export interface AccountDeleteQueue {
  /** Deletes `ids` from the account now, or once the merge finds it. A failed one is sent again on the next page load. */
  request(ids: readonly string[]): void
  /** Keeps `id` in the account after all: it was saved again. */
  cancel(id: string): void
  /** Nobody is signed in, so there is no account copy: later deletes record nothing. */
  markSignedOut(): void
  /** Returns the account's records without the ones deleted here, and sends every pending delete. */
  applyToMerge<T>(records: readonly T[], idOf: (record: T) => string): T[]
}

/** Creates the delete queue whose unconfirmed ids are stored under `storageKey`. */
export function createAccountDeleteQueue(
  storageKey: string,
  deleteFromAccount: (id: string) => Promise<unknown>,
): AccountDeleteQueue {
  const pending = createPendingAccountDeletes(storageKey)
  let session: "unknown" | "signed-in" | "signed-out" = "unknown"

  const send = (ids: readonly string[]): void => {
    for (const id of ids) {
      deleteFromAccount(id)
        .then(() => pending.delete(id))
        .catch(() => {
          // Still pending. The record is already gone locally either way.
        })
    }
  }

  return {
    request: (ids) => {
      if (session === "signed-out") return
      pending.add(ids)
      if (session === "signed-in") send(ids)
    },
    cancel: (id) => pending.delete(id),
    markSignedOut: () => {
      session = "signed-out"
    },
    applyToMerge: (records, idOf) => {
      session = "signed-in"
      const deleting = new Set(pending.values())
      send([...deleting])
      return records.filter((record) => !deleting.has(idOf(record)))
    },
  }
}
