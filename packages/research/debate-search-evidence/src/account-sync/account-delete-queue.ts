/**
 * @fileoverview Sends a local-first history's deletes to the account, and
 * keeps the ones it hasn't confirmed (`pending-account-deletes.ts`) for the
 * next page load.
 *
 * A history hook reports what its once-per-page-load account fetch found:
 * `markSignedOut()`, or `applyToMerge()` with the account's records. Until
 * then a delete is only recorded, and the merge sends it. A fetch that failed
 * is reported with `markLoadFailed()`: this page's deletes count as failed, and
 * retrying them fetches the account again (`onReload`) rather than sending them
 * blind, since who is signed in isn't known.
 *
 * A history whose ids can be used again (a round id the user types) passes the
 * deletion time and `savedAtOf`, so a record saved after the delete, on another
 * device, is kept rather than deleted by the retry.
 *
 * Such an id can also name a different person's record. A history whose account
 * list says whose it is passes `lastAccountId` and `accountId`, so a delete is
 * retried only on the account it was made on, not on whoever signs in to this
 * browser next.
 *
 * `failures` is what the page reports about deletes that didn't get through:
 * `AccountDeleteFailuresNotice` shows it with a retry. Dismissing only hides
 * it; the ids stay pending.
 *
 * @module account-sync/account-delete-queue
 */

import { createFailedAccountDeletes } from "./failed-account-deletes"
import { createPendingAccountDeletes, type PendingAccountDelete } from "./pending-account-deletes"
import { lastSyncedAccountId } from "./synced-id-baseline"

export interface AccountMergeOptions<T> {
  /** When a record was last saved. One saved after its recorded deletion time is returned and its delete dropped. */
  savedAtOf?: (record: T) => number | undefined
  /**
   * Whose records these are, or `null` when the answer didn't say: another account's deletes are then
   * left out of the result but not sent. Left out by a history that doesn't track accounts, which sends every delete.
   */
  accountId?: string | null
}

/** The queue's deletes whose latest attempt failed. `subscribe` and `count` fit `useSyncExternalStore`. */
export interface AccountDeleteFailures {
  count(): number
  /** Calls `listener` after every change; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void
  /**
   * Sends the failed deletes again, fetching the account first if that is what failed. The count drops
   * meanwhile; any that fail again bring it back.
   */
  retry(): void
  /** Stops reporting them. They are still sent again on the next page load. */
  dismiss(): void
}

export interface AccountDeleteQueue {
  /** Deletes `ids` from the account now, or once the merge finds it. A failed one is sent again on the next page load. */
  request(ids: readonly string[], deletedAt?: number): void
  /** Keeps `id` in the account after all: it was saved again. */
  cancel(id: string): void
  /** Whether a delete of `id` made in this browser, on any account, is still unconfirmed. */
  has(id: string): boolean
  /** Nobody is signed in, so there is no account copy: later deletes record nothing. */
  markSignedOut(): void
  /** The account couldn't be fetched. Deletes made on this page, before or after, are reported as failed. */
  markLoadFailed(): void
  /**
   * Calls `listener` when a retry needs the account fetched and merged again, in the order added:
   * the history's module drops its finished merge first, then each mounted hook starts or joins the new one.
   * Returns the unsubscribe function.
   */
  onReload(listener: () => void): () => void
  /** Returns the account's records without the ones deleted here, and sends that account's pending deletes. */
  applyToMerge<T>(records: readonly T[], idOf: (record: T) => string, options?: AccountMergeOptions<T>): T[]
  /** The deletes to report as failed. The same object for the queue's whole life. */
  readonly failures: AccountDeleteFailures
}

/**
 * Creates the delete queue whose unconfirmed ids are stored under `storageKey`.
 *
 * @param lastAccountId The account this browser last synced with. A delete made before this page
 *   load's merge has named the account is filed under it, until that merge says otherwise.
 */
export function createAccountDeleteQueue(
  storageKey: string,
  deleteFromAccount: (id: string) => Promise<unknown>,
  lastAccountId: () => string | null = () => null,
): AccountDeleteQueue {
  const pending = createPendingAccountDeletes(storageKey)
  let session: "unknown" | "load-failed" | "signed-in" | "signed-out" = "unknown"
  /** The account the merge named, or null while it hasn't. */
  let account: string | null = null
  /** Deletes made on this page before its merge, by id, with the account each was filed under. */
  const beforeMerge = new Map<string, string | null>()
  const failed = createFailedAccountDeletes()
  /** The account each failed id was being deleted from, for the retry. */
  const failedAccounts = new Map<string, string | undefined>()
  /** Reported ids that were never sent, because the account couldn't be fetched. */
  const unsent = new Set<string>()
  const reloadListeners = new Set<() => void>()

  const reportUnsent = (ids: Iterable<string>): void => {
    // A browser that never synced probably has no account to speak of. The ids are still pending.
    if (lastSyncedAccountId() === null) return
    for (const id of ids) {
      unsent.add(id)
      failed.add(id)
    }
  }

  const isPending = (id: string, accountId: string | undefined): boolean =>
    pending.entries().some((entry) => entry.id === id && entry.accountId === accountId)

  const send = (entries: readonly PendingAccountDelete[]): void => {
    for (const { id, accountId } of entries) {
      deleteFromAccount(id)
        .then(() => {
          pending.delete(id, accountId ?? null)
          failed.delete(id)
        })
        .catch(() => {
          // Still pending, unless it was saved again meanwhile. The record is already gone locally either way.
          if (!isPending(id, accountId)) return
          failedAccounts.set(id, accountId)
          failed.add(id)
        })
    }
  }

  return {
    request: (ids, deletedAt) => {
      if (session === "signed-out") return
      const accountId = account ?? lastAccountId() ?? undefined
      pending.add(ids, deletedAt, accountId)
      if (session === "signed-in") send(ids.map((id) => ({ id, accountId })))
      else if (session === "load-failed") reportUnsent(ids)
      else for (const id of ids) beforeMerge.set(id, accountId ?? null)
    },
    cancel: (id) => {
      beforeMerge.delete(id)
      unsent.delete(id)
      failed.delete(id)
      // While the account isn't known, forget every copy: undoing a delete is safer than deleting a saved record.
      pending.delete(id, account ?? undefined)
    },
    has: (id) => pending.has(id),
    markSignedOut: () => {
      session = "signed-out"
      // A login that expired before a retry: those deletes still haven't happened.
      reportUnsent([...unsent])
    },
    markLoadFailed: () => {
      // The fetch worked and the merge broke after it: the deletes were sent.
      if (session === "signed-in") return
      session = "load-failed"
      reportUnsent([...unsent, ...beforeMerge.keys()])
      // A retry may come much later, when someone else has signed in from another tab: from here on
      // these belong only to the account they were filed under.
      beforeMerge.clear()
    },
    onReload: (listener) => {
      reloadListeners.add(listener)
      return () => {
        reloadListeners.delete(listener)
      }
    },
    applyToMerge: (records, idOf, { savedAtOf, accountId } = {}) => {
      session = "signed-in"
      account = accountId ?? null
      for (const id of unsent) failed.delete(id)
      unsent.clear()

      const isOurs = (entry: PendingAccountDelete): boolean =>
        accountId === undefined ||
        entry.accountId === undefined ||
        entry.accountId === accountId ||
        // Made on this page, so by whoever this merge found signed in.
        beforeMerge.get(entry.id) === entry.accountId

      if (account) {
        for (const entry of pending.entries()) {
          if (entry.accountId === account || !isOurs(entry)) continue
          pending.delete(entry.id, entry.accountId ?? null)
          pending.add([entry.id], entry.deletedAt, account)
        }
        beforeMerge.clear()
      }

      if (savedAtOf) {
        const savedAt = new Map(records.map((record) => [idOf(record), savedAtOf(record)]))
        for (const entry of pending.entries().filter(isOurs)) {
          const saved = savedAt.get(entry.id)
          if (entry.deletedAt !== undefined && saved !== undefined && saved > entry.deletedAt) {
            pending.delete(entry.id, entry.accountId ?? null)
          }
        }
      }

      const ours = pending.entries().filter(isOurs)
      send(ours)
      // With no account named, any listed id might be this account's: leave it out, but don't delete it.
      const deleting = new Set((account ? ours : pending.entries()).map((entry) => entry.id))
      return records.filter((record) => !deleting.has(idOf(record)))
    },
    failures: {
      count: failed.count,
      subscribe: failed.subscribe,
      retry: () => {
        if (unsent.size > 0) {
          failed.clear()
          session = "unknown"
          for (const listener of reloadListeners) listener()
          return
        }
        const entries = failed.clear().map((id) => ({ id, accountId: failedAccounts.get(id) }))
        // Another tab may have got one through since.
        send(entries.filter(({ id, accountId }) => isPending(id, accountId)))
      },
      dismiss: () => {
        unsent.clear()
        failed.clear()
      },
    },
  }
}
